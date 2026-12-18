import { useState } from 'react'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'
import {
  cancelTrainingEnrollment,
  cancelTrainingSession,
  enrollInTrainingSession,
  getMyWorker,
  getAllTrainingEnrollments,
  getWorkers,
  markSessionAttendance,
  updateTrainingSession,
} from '../../api.js'
import {
  canMarkAttendance as attendanceOpen,
  canRecordResult,
  ENROLLMENT_STATUS_LABEL,
  seatsLeftLabel,
  SESSION_STATUS_LABEL,
} from '../../training.js'
import { workerDisplayName } from '../../utils.js'
import CertificateDownloadLink from './CertificateDownloadLink.jsx'
import CompleteEnrollmentDialog from './CompleteEnrollmentDialog.jsx'

export default function SessionRosterDialog({ orgId, session: initialSession, onClose, onSessionChanged }) {
  const [session, setSession] = useState(initialSession)
  const [nominateWorkerId, setNominateWorkerId] = useState('')
  const [attendanceDraft, setAttendanceDraft] = useState({})
  const [cancelReason, setCancelReason] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [completing, setCompleting] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const myWorkerQ = useQuery(['my-worker', orgId], ({ signal }) => getMyWorker({ signal }), { enabled: Boolean(orgId) })
  const myWorkerId = myWorkerQ.data?.id

  const rosterQ = useQuery(
    ['training-session-roster', orgId, session.id],
    ({ signal }) => getAllTrainingEnrollments(orgId, { session_id: session.id }, { signal }),
    { enabled: Boolean(orgId && session?.id) },
  )
  const workersQ = useQuery(
    ['workers', orgId, 'training-picker'],
    ({ signal }) => getWorkers({ status: 'active', limit: 100 }, { signal }),
    { enabled: Boolean(orgId) },
  )

  const roster = rosterQ.data?.data ?? []
  const workers = workersQ.data?.data ?? []
  const enrolledIds = new Set(roster.filter((r) => r.status !== 'cancelled').map((r) => r.worker_id))

  const refresh = () => {
    invalidate(['training-session-roster', orgId, session.id])
    invalidate(['training-sessions', orgId])
    invalidate(['training-enrollments', orgId])
    invalidate(['training-summary', orgId])
    onSessionChanged?.()
  }

  const changeStatus = async (nextStatus) => {
    setBusy(true)
    setError(null)
    try {
      const updated = await updateTrainingSession(session.id, { status: nextStatus })
      setSession(updated)
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const doCancelSession = async (e) => {
    e.preventDefault()
    if (!cancelReason.trim()) return
    setBusy(true)
    setError(null)
    try {
      const updated = await cancelTrainingSession(session.id, cancelReason.trim())
      setSession(updated)
      setCancelling(false)
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const nominate = async (e) => {
    e.preventDefault()
    if (!nominateWorkerId) return
    setBusy(true)
    setError(null)
    try {
      await enrollInTrainingSession(session.id, { worker_id: nominateWorkerId })
      setNominateWorkerId('')
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const saveAttendance = async () => {
    const items = Object.entries(attendanceDraft)
      .filter(([, status]) => status === 'attended' || status === 'no_show')
      .map(([enrollment_id, status]) => ({ enrollment_id, status }))
    if (items.length === 0) return
    setBusy(true)
    setError(null)
    try {
      await markSessionAttendance(session.id, items)
      setAttendanceDraft({})
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const dropFromRoster = async (row) => {
    setBusy(true)
    setError(null)
    try {
      await cancelTrainingEnrollment(row.id)
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const pendingAttendanceCount = Object.values(attendanceDraft).filter(Boolean).length

  return (
    <Dialog title={`${session.title || session.course?.title || 'Session roster'}`} onClose={onClose} wide>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <div>
          <div className="small muted">
            {session.course?.code} · {formatDateTime(session.starts_at)} – {formatDateTime(session.ends_at)}
            {session.location && <> · {session.location}</>}
          </div>
          <div style={{ marginTop: 6, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <StatusBadge status={session.status} label={SESSION_STATUS_LABEL[session.status] || session.status} />
            <span className="small muted">{seatsLeftLabel(session)}</span>
          </div>
        </div>
        <div className="row-actions">
          {session.status === 'planned' && (
            <button type="button" className="btn small-btn" disabled={busy} onClick={() => changeStatus('open')}>
              Open for registration
            </button>
          )}
          {session.status === 'open' && (
            <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => changeStatus('in_progress')}>
              Start session
            </button>
          )}
          {session.status === 'in_progress' && (
            <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => changeStatus('completed')}>
              Mark session completed
            </button>
          )}
          {(session.status === 'planned' || session.status === 'open') && (
            <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => setCancelling((c) => !c)}>
              Cancel session
            </button>
          )}
        </div>
      </div>

      {session.status === 'cancelled' && session.cancellation_reason && (
        <div className="tr-callout">Cancelled: {session.cancellation_reason}</div>
      )}

      {cancelling && (
        <form onSubmit={doCancelSession} style={{ marginBottom: 12, padding: 10, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
          <div className="field">
            <label htmlFor="sess-cancel-reason">Cancellation reason</label>
            <input
              id="sess-cancel-reason"
              required
              value={cancelReason}
              maxLength={1000}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
          <div className="row-actions">
            <button type="submit" className="btn small-btn" disabled={busy || !cancelReason.trim()}>Confirm cancellation</button>
            <button type="button" className="btn secondary small-btn" onClick={() => setCancelling(false)}>Keep session</button>
          </div>
        </form>
      )}

      <ErrorBanner error={error || rosterQ.error} />

      {(session.status === 'planned' || session.status === 'open') && (
        <form onSubmit={nominate} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginBottom: 14, flexWrap: 'wrap' }}>
          <div className="field" style={{ flex: '1 1 260px', marginBottom: 0 }}>
            <label htmlFor="nominate-worker">Nominate employee</label>
            <SearchableSelect
              id="nominate-worker"
              value={nominateWorkerId}
              onChange={(e) => setNominateWorkerId(e.target.value)}
              placeholder="Pick an active employee…"
              options={workers
                .filter((w) => !enrolledIds.has(w.id))
                .map((w) => ({ value: w.id, label: `${workerDisplayName(w)}${w.worker_code ? ` (${w.worker_code})` : ''}` }))}
            />
          </div>
          <button type="submit" className="btn small-btn" disabled={busy || !nominateWorkerId}>Nominate</button>
        </form>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 15 }}>Roster ({roster.length})</h3>
        {pendingAttendanceCount > 0 && (
          <button type="button" className="btn small-btn" disabled={busy} onClick={saveAttendance}>
            Save attendance ({pendingAttendanceCount})
          </button>
        )}
      </div>

      {rosterQ.loading ? (
        <p className="muted small">Loading roster…</p>
      ) : roster.length === 0 ? (
        <p className="muted small">No employees enrolled yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Status</th>
                <th>Attendance</th>
                <th>Result & certificate</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {roster.map((row) => {
                const isSelf = myWorkerId && row.worker_id === myWorkerId
                const canMarkAttendance = attendanceOpen(row, session, isSelf)
                const canComplete = canRecordResult(row, isSelf)
                const draftVal = attendanceDraft[row.id] ?? (row.status === 'attended' || row.status === 'no_show' ? row.status : '')

                return (
                  <tr key={row.id}>
                    <td>
                      <strong>{workerDisplayName(row.worker)}</strong>
                      {row.worker?.worker_code && <div className="muted small">{row.worker.worker_code}</div>}
                    </td>
                    <td>
                      <StatusBadge status={row.status} label={ENROLLMENT_STATUS_LABEL[row.status] || row.status} />
                    </td>
                    <td>
                      {canMarkAttendance ? (
                        <select
                          aria-label={`Attendance for ${workerDisplayName(row.worker)}`}
                          value={draftVal}
                          onChange={(e) => setAttendanceDraft((d) => ({ ...d, [row.id]: e.target.value }))}
                        >
                          <option value="">Not marked</option>
                          <option value="attended">Attended</option>
                          <option value="no_show">No-show</option>
                        </select>
                      ) : isSelf ? (
                        <span className="muted small">Someone else marks your own</span>
                      ) : ['nominated', 'enrolled'].includes(row.status) ? (
                        <span className="muted small">Once the session starts</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      {row.score != null && <div>{row.score}%</div>}
                      {row.certificate_number && <div className="small muted">#{row.certificate_number}</div>}
                      {row.certificate_document_id && <CertificateDownloadLink enrollmentId={row.id} fileName="Certificate" />}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                        {canComplete && (
                          <button type="button" className="btn secondary small-btn" onClick={() => setCompleting(row)}>
                            Record result
                          </button>
                        )}
                        {(row.status === 'nominated' || row.status === 'enrolled') && (
                          <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => dropFromRoster(row)}>
                            Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {completing && (
        <CompleteEnrollmentDialog
          orgId={orgId}
          enrollment={completing}
          validityMonths={session.course?.validity_months}
          onClose={() => setCompleting(null)}
          onSaved={() => {
            setCompleting(null)
            refresh()
          }}
        />
      )}
    </Dialog>
  )
}
