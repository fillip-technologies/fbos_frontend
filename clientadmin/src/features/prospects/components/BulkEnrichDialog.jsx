import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { leadEnrichApi } from '@/features/prospects/api.js'
import {
  ENRICH_MAX_BATCH,
  ENRICH_MOBILE_CREDITS,
  STOP_REASON_LABELS,
  notStoredLine,
  previewSummary,
} from '@/features/prospects/enrich.js'
import { runBulkEnrich } from '@/features/prospects/enrichRun.js'
import { count, prospectErrorMessage } from '@/features/prospects/rules.js'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import { isAbortError } from '@/shared/api/http.js'
import { invalidate } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// Bulk lead enrichment dialog: preview (eligible, skipped grouped by reason, max credits vs remaining),
// sequential run through POST /leads/{id}/enrich with Stop and rate-limit waits, and final summary.
export default function BulkEnrichDialog({
  orgId,
  leads, // [{ id, contact_name, code }]
  canRevealMobile,
  apolloConfigured,
  onFinished,
  onClose,
}) {
  const [mobile, setMobile] = useState(false)
  const [preview, setPreview] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(true)
  const [previewError, setPreviewError] = useState(null)
  // 'preview' | 'running' | 'done'
  const [phase, setPhase] = useState('preview')
  const [progress, setProgress] = useState(null)
  const [stopping, setStopping] = useState(false)

  // Live org ref + stop refs so closing, leaving the page, or switching company stops immediately.
  const orgIdRef = useRef(orgId)
  orgIdRef.current = orgId
  const startedOrgRef = useRef(null)
  const stopRef = useRef(false)
  const stopReasonRef = useRef('user')
  const abortRef = useRef(null)
  const startedRef = useRef(false)
  const unknownIdsRef = useRef(new Set())
  const mountedRef = useRef(true)
  const leadById = new Map(leads.map((l) => [l.id, l]))

  // Switching company while the dialog is open: stop any run immediately so nothing goes out for the other company.
  useEffect(() => {
    if (startedOrgRef.current && orgId !== startedOrgRef.current) {
      stopReasonRef.current = 'org_changed'
      stopRef.current = true
      abortRef.current?.abort()
    }
  }, [orgId])

  // Leaving the page (unmount) stops the run and cancels any wait.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (!stopRef.current) {
        stopReasonRef.current = 'closed'
        stopRef.current = true
      }
      abortRef.current?.abort()
    }
  }, [])

  // Load preview whenever opened or mobile toggle changes (preview never calls Apollo).
  const leadIdsKey = leads.map((l) => l.id).join(',')
  useEffect(() => {
    if (phase !== 'preview') return undefined
    const leadIds = leads.map((l) => l.id)
    if (!orgId || leadIds.length === 0 || leadIds.length > ENRICH_MAX_BATCH) {
      setPreview(null)
      setPreviewLoading(false)
      return undefined
    }
    const controller = new AbortController()
    setPreviewLoading(true)
    setPreviewError(null)
    leadEnrichApi
      .preview(orgId, { lead_ids: leadIds, mobile: Boolean(canRevealMobile && mobile) }, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setPreview(data)
          setPreviewLoading(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setPreviewError(err)
          setPreview(null)
          setPreviewLoading(false)
        }
      })
    return () => controller.abort()
  }, [orgId, leadIdsKey, mobile, canRevealMobile, phase])

  const askMobile = Boolean(canRevealMobile && mobile)
  const summary = preview ? previewSummary(preview, { mobile: askMobile }) : null
  const overMaxBatch = leads.length > ENRICH_MAX_BATCH

  async function start() {
    if (startedRef.current || !summary?.canStart || !apolloConfigured) return
    startedRef.current = true
    const runOrgId = orgId
    startedOrgRef.current = runOrgId
    stopRef.current = false
    stopReasonRef.current = 'user'
    const controller = new AbortController()
    abortRef.current = controller
    setStopping(false)
    setPhase('running')

    const queue = summary.eligible
      .filter((id) => !unknownIdsRef.current.has(id))
      .map((id) => {
        const l = leadById.get(id)
        return { id, name: l?.contact_name || l?.code || 'Lead' }
      })

    const result = await runBulkEnrich({
      orgId: runOrgId,
      leads: queue,
      mobile: askMobile,
      enrich: leadEnrichApi.enrich,
      getOrgId: () => orgIdRef.current,
      isStopped: () => stopRef.current,
      getStopReason: () => stopReasonRef.current,
      signal: controller.signal,
      skipIds: unknownIdsRef.current,
      onProgress: (snap) => {
        if (mountedRef.current) setProgress(snap)
      },
    })

    for (const id of result.unknownChargeIds) unknownIdsRef.current.add(id)
    invalidate(['prospect-credits', runOrgId])
    invalidate(['leads', runOrgId])
    invalidate(['lead', runOrgId])
    invalidate(['lead-enrichment', runOrgId])
    if (mountedRef.current) {
      setProgress(result)
      setStopping(false)
      setPhase('done')
      onFinished?.(result)
    }
  }

  function requestStop() {
    if (stopRef.current) return
    stopReasonRef.current = 'user'
    stopRef.current = true
    setStopping(true)
    abortRef.current?.abort()
  }

  function close() {
    if (phase === 'running') {
      stopReasonRef.current = 'closed'
      stopRef.current = true
      abortRef.current?.abort()
    }
    onClose(phase === 'done' ? progress : null)
  }

  return (
    <Dialog title={phase === 'running' ? 'Enriching leads' : phase === 'done' ? 'Enrichment finished' : 'Enrich leads'} onClose={close}>
      {phase === 'preview' && (
        <div>
          <p style={{ marginTop: 0 }}>
            Each eligible lead’s name, company and email are sent to Apollo to find the person. Only blank fields are filled in; nothing already typed is changed.
          </p>

          {!apolloConfigured && (
            <div className="alert warning">
              Apollo isn’t set up for this company yet. <KeyHint />
            </div>
          )}

          {overMaxBatch && (
            <div className="alert warning">
              At most {ENRICH_MAX_BATCH} leads can be enriched at a time. Close this and untick some leads.
            </div>
          )}

          {canRevealMobile && (
            <div className="field" style={{ marginBottom: 12 }}>
              <label className="check-line" style={{ fontWeight: 400 }}>
                <input
                  type="checkbox"
                  checked={mobile}
                  disabled={previewLoading}
                  onChange={(e) => setMobile(e.target.checked)}
                />
                Also find a mobile number (up to 9 credits in all)
              </label>
            </div>
          )}

          <ErrorBanner error={previewError} message={prospectErrorMessage(previewError)} />

          {!overMaxBatch && previewLoading && <PanelSkeleton lines={3} />}

          {!overMaxBatch && !previewLoading && summary && (
            <div>
              <div className="details-grid" style={{ marginBottom: 12 }}>
                <div>
                  <div className="detail-label">Will be looked up</div>
                  <div className="detail-value">{count(summary.eligibleCount)}</div>
                </div>
                <div>
                  <div className="detail-label">Left out</div>
                  <div className="detail-value">{count(summary.skippedCount)}</div>
                </div>
                <div>
                  <div className="detail-label">Most it can cost</div>
                  <div className="detail-value">{count(summary.maxCredits)} {summary.maxCredits === 1 ? 'credit' : 'credits'}</div>
                </div>
                {summary.remaining != null && (
                  <div>
                    <div className="detail-label">Remaining this month</div>
                    <div className="detail-value">
                      {count(summary.remaining)}
                      {summary.limit != null ? ` of ${count(summary.limit)}` : ''}
                    </div>
                  </div>
                )}
              </div>

              <p className="muted small" style={{ margin: '0 0 12px' }}>{summary.rateText}</p>

              {summary.skippedGroups.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div className="detail-label" style={{ marginBottom: 4 }}>Why leads are left out</div>
                  <ul className="enrich-list">
                    {summary.skippedGroups.map((g) => (
                      <li key={g.reason}>
                        {g.label}: <strong>{count(g.count)}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {summary.blockReason && (
                <div className="alert warning" role="status">{summary.blockReason}</div>
              )}
            </div>
          )}

          <div className="row-actions" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn"
              disabled={overMaxBatch || !apolloConfigured || previewLoading || !summary?.canStart}
              onClick={start}
            >
              {summary?.eligibleCount
                ? `Enrich ${count(summary.eligibleCount)} ${summary.eligibleCount === 1 ? 'lead' : 'leads'}`
                : 'Enrich'}
            </button>
            <button type="button" className="btn secondary" onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {phase === 'running' && progress && (
        <div>
          <p style={{ marginTop: 0, fontWeight: 600 }}>
            {count(Math.min(progress.currentIndex, progress.total))} of {count(progress.total)}
          </p>
          <div className="enrich-progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.attempted}>
            <div
              className="enrich-progress-bar"
              style={{ width: `${progress.total ? Math.round((progress.attempted / progress.total) * 100) : 0}%` }}
            />
          </div>
          {progress.currentLead && (
            <p className="muted small" style={{ margin: '8px 0' }}>
              Looking up {progress.currentLead.name}…
            </p>
          )}
          {progress.waiting && (
            <div className="alert info" role="status">
              Apollo asked us to pause. Waiting {progress.waiting.seconds} seconds before trying again ({progress.waiting.attempt} of {progress.waiting.maxAttempts})…
            </div>
          )}
          <p className="muted small" style={{ margin: '8px 0 12px' }}>
            Credits used so far: <strong>{count(progress.creditsSpent)}</strong>
          </p>
          {askMobile && (
            <p className="muted small" style={{ margin: '0 0 12px' }}>
              Mobile numbers may arrive a little later.
            </p>
          )}
          <div className="row-actions">
            <button type="button" className="btn secondary" disabled={stopping} aria-busy={stopping} onClick={requestStop}>
              {stopping ? 'Stopping after this lead…' : 'Stop'}
            </button>
          </div>
        </div>
      )}

      {phase === 'done' && progress && (
        <div>
          {progress.stopReason && (
            <div className={`alert ${progress.status === 'failed' ? 'error' : 'info'}`} role="status">
              {STOP_REASON_LABELS[progress.stopReason] || 'Stopped early.'}
              {progress.remaining > 0 ? ` ${count(progress.remaining)} not started.` : ''}
            </div>
          )}

          <div className="details-grid" style={{ marginBottom: 12 }}>
            <div>
              <div className="detail-label">Found</div>
              <div className="detail-value">{count(progress.found.length)}</div>
            </div>
            <div>
              <div className="detail-label">Not found</div>
              <div className="detail-value">{count(progress.notFound.length)}</div>
            </div>
            <div>
              <div className="detail-label">Not stored</div>
              <div className="detail-value">{count(progress.notStored.length)}</div>
            </div>
            <div>
              <div className="detail-label">Failed</div>
              <div className="detail-value">{count(progress.failed.length)}</div>
            </div>
            {progress.alreadyEnriched.length > 0 && (
              <div>
                <div className="detail-label">Already enriched</div>
                <div className="detail-value">{count(progress.alreadyEnriched.length)}</div>
              </div>
            )}
            <div>
              <div className="detail-label">Credits used</div>
              <div className="detail-value">{count(progress.creditsSpent)}</div>
            </div>
            {progress.pendingMobileCount > 0 && (
              <>
                <div>
                  <div className="detail-label">Mobiles still coming</div>
                  <div className="detail-value">{count(progress.pendingMobileCount)}</div>
                </div>
                <div>
                  <div className="detail-label">Credits held for mobiles</div>
                  <div className="detail-value">{count(progress.pendingMobileCount * ENRICH_MOBILE_CREDITS)}</div>
                </div>
              </>
            )}
          </div>

          {(askMobile || progress.pendingMobileCount > 0) && (
            <p className="muted small" style={{ margin: '0 0 12px' }}>
              {progress.pendingMobileCount > 0
                ? `${count(progress.pendingMobileCount)} mobile ${progress.pendingMobileCount === 1 ? 'number is' : 'numbers are'} still on the way, with up to ${count(progress.pendingMobileCount * ENRICH_MOBILE_CREDITS)} credits held (up to ${ENRICH_MOBILE_CREDITS} each). Mobile numbers may arrive a little later; open a lead to check its status.`
                : 'Mobile numbers may arrive a little later. Open a lead to check its status.'}
            </p>
          )}

          {progress.notStored.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div className="detail-label" style={{ marginBottom: 4 }}>Not stored</div>
              <ul className="enrich-list">
                {progress.notStored.map((item) => (
                  <li key={item.leadId}>
                    <Link to={`/leads/${item.leadId}`}>{item.name}</Link>
                    <span className="muted small"> · {item.reasons.map(notStoredLine).join(' ')}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {progress.failed.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div className="detail-label" style={{ marginBottom: 4 }}>Failed</div>
              <ul className="enrich-list">
                {progress.failed.map((item) => (
                  <li key={item.leadId}>
                    <Link to={`/leads/${item.leadId}`}>{item.name}</Link>
                    <span className="muted small">
                      {' · '}{item.message}
                      {item.unknownCharge ? ' (Charge unknown — this lead will not be sent again.)' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="row-actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={close}>
              Close
            </button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
