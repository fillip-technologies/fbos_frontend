import { useState } from 'react'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { formatDateTime } from '@/shared/utils/format.js'
import { enrollInTrainingSession, getAllTrainingSessions } from '../../api.js'
import { seatsLeftLabel } from '../../training.js'
import { workerDisplayName } from '../../utils.js'

// Enrol the person of a training need in an open session. People sends `need_id` so the need becomes "planned"
// (and opens again if the enrolment is cancelled). A need for one course only offers that course's sessions.
export default function EnrolFromNeedDialog({ orgId, need, onClose, onEnrolled, onNewSession }) {
  const [sessionId, setSessionId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const sessionsQ = useQuery(
    ['training-sessions', orgId, 'open', need.course_id || 'any'],
    ({ signal }) => getAllTrainingSessions(orgId, { status: 'open', course_id: need.course_id || undefined }, { signal }),
    { enabled: Boolean(orgId) },
  )
  // A session limited to some units only takes people from those units (People checks it too).
  const sessions = (sessionsQ.data?.data ?? []).filter((s) => (
    !s.unit_ids?.length || (need.unit_id && s.unit_ids.includes(need.unit_id))
  ))

  const submit = async (e) => {
    e.preventDefault()
    if (!sessionId) return
    setBusy(true)
    setError(null)
    try {
      await enrollInTrainingSession(sessionId, { worker_id: need.worker_id, need_id: need.id })
      invalidate(['training-needs', orgId])
      invalidate(['training-sessions', orgId])
      invalidate(['training-enrollments', orgId])
      onEnrolled?.()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={`Enrol ${workerDisplayName(need.worker)}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error || sessionsQ.error} />
        <p className="muted small" style={{ marginTop: 0 }}>
          For: <strong>{need.course_title || need.topic}</strong>. The need shows as planned once the person is enrolled.
        </p>
        {sessionsQ.loading ? (
          <p className="muted small">Loading sessions…</p>
        ) : sessions.length === 0 ? (
          <p className="muted small">
            No open session {need.course_id ? 'of this course ' : ''}takes this person&rsquo;s unit yet.
          </p>
        ) : (
          <div className="field">
            <label htmlFor="need-session">Session</label>
            <select id="need-session" value={sessionId} onChange={(e) => setSessionId(e.target.value)} required>
              <option value="">Pick a session…</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id} disabled={seatsLeftLabel(s) === 'Full'}>
                  {(s.title || s.course?.title || 'Session')} · {formatDateTime(s.starts_at)} · {seatsLeftLabel(s)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="row-actions">
          {onNewSession && <button type="button" className="btn secondary" onClick={onNewSession}>New session</button>}
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          {sessions.length > 0 && (
            <button className="btn" disabled={busy || !sessionId} aria-busy={busy}>{busy ? 'Enrolling…' : 'Enrol'}</button>
          )}
        </div>
      </form>
    </Dialog>
  )
}
