// Sequential bulk lead enrichment runner — plain JS, no React, no `@/` imports.
// Designed to be tested with a fake API, fake clock, and stop/company-switch signals.
import { errorMeta, paidErrorMessage, paidOutcomeUnknown } from './rules.js'

export const MAX_RATE_LIMIT_RETRIES = 3
const DEFAULT_RATE_LIMIT_SECONDS = 60

// Fatal errors stop the entire run immediately (no further leads are sent).
export function classifyEnrichError(err) {
  if (!err) return null
  const code = err.code
  const status = Number(err.status) || 0
  if (code === 'CREDIT_LIMIT_REACHED') return 'credit_limit'
  if (code === 'APOLLO_OUT_OF_CREDITS') return 'apollo_credits'
  if (code === 'APOLLO_AUTH_FAILED') return 'auth_failed'
  if (code === 'APOLLO_NOT_CONFIGURED') return 'not_configured'
  if (status === 401 || code === 'UNAUTHORIZED' || code === 'SESSION_EXPIRED') return 'signed_out'
  if (code === 'FORBIDDEN' || code === 'PERMISSION_DENIED' || (status === 403 && !code)) return 'forbidden'
  return null
}

export function isRateLimitError(err) {
  return Boolean(err && (err.code === 'APOLLO_RATE_LIMITED' || Number(err.status) === 429))
}

export function rateLimitWaitSeconds(err) {
  const raw = Number(errorMeta(err).retry_after_seconds)
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_RATE_LIMIT_SECONDS
  return Math.max(1, Math.ceil(raw))
}

function defaultSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false)
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

// Runs `enrich(orgId, leadId, { mobile })` one lead at a time.
// - Never sends a lead whose charge is unknown again (checks `skipIds`, records into `unknownChargeIds`).
// - On 429 / APOLLO_RATE_LIMITED: waits server's retry_after_seconds and retries the same lead, at most
//   `maxRateLimitRetries` (3) times in a row.
// - Stops immediately on fatal errors (monthly limit, Apollo credits, key refused/missing, 403, 401).
// - Finishes the current in-flight lead when stopped, starting no more.
// - Checks `getOrgId() === orgId` before every request so switching company never sends a request for the other org.
export async function runBulkEnrich({
  orgId,
  leads, // [{ id, name }]
  mobile = false,
  enrich, // (orgId, leadId, { mobile }) => Promise<EnrichResult>
  sleep = defaultSleep,
  getOrgId = () => orgId,
  isStopped = () => false,
  getStopReason = () => 'user',
  signal = null,
  skipIds = new Set(),
  maxRateLimitRetries = MAX_RATE_LIMIT_RETRIES,
  onProgress = () => {},
}) {
  const unknownChargeIds = new Set(skipIds)
  const queue = (Array.isArray(leads) ? leads : []).filter((l) => l && l.id && !unknownChargeIds.has(l.id))
  const found = []
  const notFound = []
  const notStored = []
  const alreadyEnriched = []
  const failed = []
  let creditsSpent = 0
  let pendingMobileCount = 0
  let attempted = 0
  let stopReason = null
  let consecutiveRateLimits = 0

  const remaining = () => Math.max(0, queue.length - attempted)
  const snapshot = (extra = {}) => ({
    status: stopReason ? (stopReason === 'user' || stopReason === 'closed' || stopReason === 'org_changed' ? 'stopped' : 'failed') : 'running',
    total: queue.length,
    attempted,
    currentIndex: extra.currentIndex ?? attempted,
    currentLead: extra.currentLead ?? null,
    creditsSpent,
    pendingMobileCount,
    found: [...found],
    notFound: [...notFound],
    notStored: [...notStored],
    alreadyEnriched: [...alreadyEnriched],
    failed: [...failed],
    remaining: remaining(),
    stopReason,
    waiting: extra.waiting ?? null,
    unknownChargeIds: new Set(unknownChargeIds),
  })

  function checkShouldStop() {
    if (getOrgId() !== orgId) return 'org_changed'
    if (isStopped() || signal?.aborted) return getStopReason() || 'user'
    return null
  }

  for (let i = 0; i < queue.length; i += 1) {
    const why = checkShouldStop()
    if (why) {
      stopReason = why
      break
    }

    const lead = queue[i]
    const entry = { leadId: lead.id, name: lead.name || 'Lead' }
    let done = false

    while (!done) {
      const preWaitStop = checkShouldStop()
      if (preWaitStop) {
        stopReason = preWaitStop
        break
      }

      onProgress(snapshot({ currentIndex: i + 1, currentLead: entry }))
      try {
        // orgId is captured at run start so an in-flight call never picks up a different company's header.
        const result = await enrich(orgId, lead.id, { mobile })
        consecutiveRateLimits = 0
        attempted += 1
        creditsSpent += Number(result?.credits_spent) || 0
        const phoneStatus = result?.phone_status ?? result?.enrichment?.phone_status ?? null
        if (phoneStatus === 'pending') pendingMobileCount += 1

        if (result?.already_enriched && phoneStatus !== 'pending' && !(Number(result?.credits_spent) > 0) && !(result?.not_stored?.length > 0)) {
          alreadyEnriched.push({ ...entry, phoneStatus })
        } else if (Array.isArray(result?.not_stored) && result.not_stored.length > 0) {
          notStored.push({ ...entry, reasons: result.not_stored, filled: result.filled || [], phoneStatus })
        } else if (result?.found === false) {
          notFound.push({ ...entry, phoneStatus })
        } else {
          found.push({ ...entry, filled: result?.filled || [], phoneStatus })
        }
        done = true
      } catch (err) {
        if (isRateLimitError(err)) {
          consecutiveRateLimits += 1
          if (consecutiveRateLimits > maxRateLimitRetries) {
            attempted += 1
            failed.push({
              ...entry,
              message: paidErrorMessage(err) || err.message || 'Apollo kept limiting requests.',
              unknownCharge: false,
            })
            stopReason = 'rate_limited'
            done = true
            break
          }
          const seconds = rateLimitWaitSeconds(err)
          onProgress(
            snapshot({
              currentIndex: i + 1,
              currentLead: entry,
              waiting: { seconds, attempt: consecutiveRateLimits, maxAttempts: maxRateLimitRetries },
            }),
          )
          const waited = await sleep(seconds * 1000, signal)
          const afterWaitStop = checkShouldStop()
          if (!waited || afterWaitStop) {
            stopReason = afterWaitStop || getStopReason() || 'user'
            done = true
            break
          }
          // Retry the same lead.
          continue
        }

        consecutiveRateLimits = 0
        attempted += 1
        const unknown = paidOutcomeUnknown(err)
        if (unknown) unknownChargeIds.add(lead.id)
        const fatal = classifyEnrichError(err)
        failed.push({
          ...entry,
          message: paidErrorMessage(err) || err.message || 'Enrichment failed.',
          unknownCharge: unknown,
          code: err?.code || null,
        })
        if (fatal) {
          stopReason = fatal
        }
        done = true
      }
    }

    onProgress(snapshot({ currentIndex: attempted, currentLead: null }))
    if (stopReason) break
  }

  const finalStatus = stopReason
    ? stopReason === 'user' || stopReason === 'closed' || stopReason === 'org_changed'
      ? 'stopped'
      : 'failed'
    : 'done'

  const result = {
    ...snapshot({ currentIndex: attempted, currentLead: null }),
    status: finalStatus,
  }
  onProgress(result)
  return result
}
