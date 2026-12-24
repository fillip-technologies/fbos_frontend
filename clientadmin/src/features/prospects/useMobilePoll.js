import { useEffect, useRef, useState } from 'react'
import { prospectsApi } from '@/features/prospects/api.js'
import { POLL_MAX_ATTEMPTS, pollDelayMs, pollPlan } from '@/features/prospects/rules.js'
import { isAbortError } from '@/shared/api/http.js'

// Collects a mobile number Apollo is still looking for. Checking is free, so it asks again after the time the
// server suggested, at most POLL_MAX_ATTEMPTS times, and stops the moment the person leaves the page. After that
// (or after a failed check) the person can press "Check again": a fresh set of attempts, never an automatic one.
//
// `onResult(answer)` gets every answer; `retryHint` is the server's suggested wait from the reveal that started it.
// Shared by prospects and leads: pass `recordId` and `poll` for a lead (defaults to `prospectId` and `pollMobile`).
export default function useMobilePoll({
  orgId,
  prospectId,
  recordId = prospectId,
  poll = prospectsApi.pollMobile,
  pending,
  allowed,
  retryHint,
  onResult,
}) {
  const [state, setState] = useState({ checking: false, attempt: 0, gaveUp: false, error: null })
  const [round, setRound] = useState(0)
  const latest = useRef({ onResult, retryHint, poll })
  latest.current = { onResult, retryHint, poll }

  useEffect(() => {
    if (!pending || !allowed || !orgId || !recordId) return undefined
    let cancelled = false
    let timer = null
    const controller = new AbortController()
    let attempts = 0

    async function check() {
      if (cancelled) return
      attempts += 1
      setState({ checking: true, attempt: attempts, gaveUp: false, error: null })
      try {
        const answer = await latest.current.poll(orgId, recordId, { signal: controller.signal })
        if (cancelled) return
        latest.current.onResult(answer)
        const plan = pollPlan(answer.phone_status, answer.retry_after_seconds, attempts)
        setState({ checking: false, attempt: attempts, gaveUp: plan.gaveUp, error: null })
        if (plan.wait) timer = setTimeout(check, plan.delayMs)
      } catch (err) {
        if (cancelled || isAbortError(err)) return
        // Stop and say so: the person decides when to ask again.
        setState({ checking: false, attempt: attempts, gaveUp: false, error: err })
      }
    }

    timer = setTimeout(check, pollDelayMs(latest.current.retryHint ?? 3))
    return () => {
      cancelled = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [orgId, recordId, pending, allowed, round])

  return {
    ...state,
    maxAttempts: POLL_MAX_ATTEMPTS,
    // Waiting for the next check (not running one, not stopped).
    waiting: pending && allowed && !state.checking && !state.gaveUp && !state.error,
    checkAgain: () => {
      setState({ checking: false, attempt: 0, gaveUp: false, error: null })
      setRound((n) => n + 1)
    },
  }
}
