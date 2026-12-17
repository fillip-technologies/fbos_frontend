import { useMemo, useState } from 'react'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'
import {
  acceptTrainingEnrollment,
  cancelTrainingEnrollment,
  createTrainingNeed,
  enrollInTrainingSession,
  getAllTrainingCourses,
  getAllTrainingEnrollments,
  getAllTrainingNeeds,
  getAllTrainingSessions,
  getMyDirectReports,
  getMyWorker,
  submitTrainingFeedback,
  updateTrainingNeed,
} from '../api.js'
import CertificateDownloadLink from '../components/training/CertificateDownloadLink.jsx'
import {
  buildNeedPayload,
  canAcceptEnrollment,
  canCancelEnrollment,
  canDropNeed,
  canGiveFeedback,
  canSelfEnroll,
  ENROLLMENT_STATUS_LABEL,
  expiryState,
  NEED_PRIORITIES,
  NEED_STATUS_LABEL,
  PRIORITY_LABEL,
  seatsLeftLabel,
  SOURCE_LABEL,
} from '../training.js'
import { workerDisplayName } from '../utils.js'
import '../training.css'

const EMPTY_NEED = { worker_id: '', course_id: '', topic: '', priority: 'medium', due_by: '', note: '' }

export default function MyTraining() {
  const { orgId } = useActiveOrg()
  const meQ = useQuery(['my-worker', orgId], ({ signal }) => getMyWorker({ signal }), { enabled: Boolean(orgId) })
  const myWorker = meQ.data
  const myWorkerId = myWorker?.id
  // Training is kept on the employee record: a login with none has nothing to show or join.
  const noRecord = meQ.error?.status === 404

  // One's own, asked for by worker so training staff (who see everyone's) get theirs and nobody else's.
  const enrollQ = useQuery(
    ['training-enrollments', orgId, 'mine', myWorkerId],
    ({ signal }) => getAllTrainingEnrollments(orgId, { worker_id: myWorkerId }, { signal }),
    { enabled: Boolean(orgId && myWorkerId) },
  )
  const needsQ = useQuery(
    ['training-needs', orgId, 'mine', myWorkerId],
    ({ signal }) => getAllTrainingNeeds(orgId, { worker_id: myWorkerId }, { signal }),
    { enabled: Boolean(orgId && myWorkerId) },
  )
  const openSessionsQ = useQuery(
    ['training-sessions', orgId, 'open'],
    ({ signal }) => getAllTrainingSessions(orgId, { status: 'open' }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const coursesQ = useQuery(
    ['training-courses', orgId, 'active-picker'],
    ({ signal }) => getAllTrainingCourses(orgId, { status: 'active' }, { signal }),
    { enabled: Boolean(orgId) },
  )
  // A manager's direct reports, from People itself (managers need not hold employee access).
  const reportsQ = useQuery(
    ['training-direct-reports', orgId, myWorkerId],
    ({ signal }) => getMyDirectReports({ signal }),
    { enabled: Boolean(orgId && myWorkerId) },
  )
  const directReports = useMemo(() => reportsQ.data ?? [], [reportsQ.data])
  const reportKey = directReports.map((w) => w.id).join(',')
  // Each report's training, one request per person (a team is small; training staff would otherwise
  // load the whole company's to find them).
  const teamQ = useQuery(
    ['training-team', orgId, reportKey],
    async ({ signal }) => {
      const per = await Promise.all(
        directReports.map(async (w) => {
          const [enr, needs] = await Promise.all([
            getAllTrainingEnrollments(orgId, { worker_id: w.id }, { signal }),
            getAllTrainingNeeds(orgId, { worker_id: w.id }, { signal }),
          ])
          return { enrollments: enr.data, needs: needs.data }
        }),
      )
      return { enrollments: per.flatMap((p) => p.enrollments), needs: per.flatMap((p) => p.needs) }
    },
    { enabled: Boolean(orgId && directReports.length > 0) },
  )

  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)
  const [feedbackFor, setFeedbackFor] = useState(null)
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [needDialog, setNeedDialog] = useState(null) // null | { mode: 'self' | 'team' }
  const [needForm, setNeedForm] = useState(EMPTY_NEED)
  const [needProblem, setNeedProblem] = useState('')
  const [nominateDialog, setNominateDialog] = useState(false)
  const [nominateForm, setNominateForm] = useState({ worker_id: '', session_id: '' })

  const myEnrollments = enrollQ.data?.data ?? []
  const myNeeds = needsQ.data?.data ?? []
  const openSessions = openSessionsQ.data?.data ?? []
  const courses = coursesQ.data?.data ?? []
  const teamEnrollments = teamQ.data?.enrollments ?? []
  const teamNeeds = teamQ.data?.needs ?? []
  const myCertificates = useMemo(
    () => myEnrollments.filter((e) => e.certificate_number || e.certificate_expires_on || e.certificate_document_id),
    [myEnrollments],
  )
  const isManager = directReports.length > 0

  const refreshAll = () => {
    invalidate(['training-enrollments', orgId])
    invalidate(['training-needs', orgId])
    invalidate(['training-sessions', orgId])
    invalidate(['training-team', orgId])
  }

  const runAction = async (id, fn) => {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      refreshAll()
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  const submitFeedback = async (e) => {
    e.preventDefault()
    if (!feedbackFor) return
    await runAction(feedbackFor.id, async () => {
      await submitTrainingFeedback(feedbackFor.id, { rating, comment: comment.trim() || null })
      setFeedbackFor(null)
      setRating(5)
      setComment('')
    })
  }

  const submitNeed = async (e) => {
    e.preventDefault()
    const isTeam = needDialog?.mode === 'team'
    if (isTeam && !needForm.worker_id) {
      setNeedProblem('Pick a team member.')
      return
    }
    const { body, problem } = buildNeedPayload({
      ...needForm,
      worker_id: isTeam ? needForm.worker_id : undefined,
      source: isTeam ? 'manager' : 'self',
    })
    setNeedProblem(problem || '')
    if (problem) return
    await runAction('new-need', async () => {
      await createTrainingNeed(body)
      setNeedDialog(null)
      setNeedForm(EMPTY_NEED)
    })
  }

  const submitNomination = async (e) => {
    e.preventDefault()
    if (!nominateForm.worker_id || !nominateForm.session_id) return
    await runAction('nominate-team', async () => {
      await enrollInTrainingSession(nominateForm.session_id, { worker_id: nominateForm.worker_id })
      setNominateDialog(false)
      setNominateForm({ worker_id: '', session_id: '' })
    })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My training</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Open sessions to join, your enrolments, certificates and training requests.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setNeedForm(EMPTY_NEED)
            setNeedProblem('')
            setNeedDialog({ mode: 'self' })
          }}
        >
          Ask for training
        </button>
      </div>

      <ErrorBanner error={error || (noRecord ? null : meQ.error) || enrollQ.error || needsQ.error || openSessionsQ.error || teamQ.error} />
      {noRecord && (
        <div className="tr-callout">
          Your login has no employee record in this company, so there is no training to show. Ask HR to add you as an employee.
        </div>
      )}

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head"><h2>Open sessions you can join</h2></div>
        {openSessionsQ.loading ? (
          <TableSkeleton rows={3} cols={5} />
        ) : openSessions.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No open training sessions right now.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Schedule</th>
                  <th>Seats</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {openSessions.map((s) => {
                  const joinable = canSelfEnroll(s, myWorkerId, myEnrollments)
                  return (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.title || s.course?.title}</strong>
                        <div className="muted small">{s.course?.code}{s.location ? ` · ${s.location}` : ''}</div>
                      </td>
                      <td>
                        {formatDateTime(s.starts_at)}
                        <div className="muted small">until {formatDateTime(s.ends_at)}</div>
                      </td>
                      <td className="small">{seatsLeftLabel(s)}</td>
                      <td style={{ textAlign: 'right' }}>
                        {joinable ? (
                          <button
                            type="button"
                            className="btn small-btn"
                            disabled={busyId === s.id}
                            onClick={() => runAction(s.id, () => enrollInTrainingSession(s.id, {}))}
                          >
                            Join session
                          </button>
                        ) : (
                          <span className="muted small">Joined or unavailable</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head"><h2>My enrolments</h2></div>
        {enrollQ.loading ? (
          <TableSkeleton rows={3} cols={5} />
        ) : myEnrollments.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>You have not enrolled in any sessions yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Session</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>Feedback</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {myEnrollments.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.course_title}</strong>
                      <div className="muted small">{row.course_code} · {row.duration_hours}h</div>
                    </td>
                    <td>{row.session_title || formatDateTime(row.session_starts_at)}</td>
                    <td><StatusBadge status={row.status} label={ENROLLMENT_STATUS_LABEL[row.status] || row.status} /></td>
                    <td>{row.score != null ? `${row.score}%` : '—'}</td>
                    <td>{row.feedback_rating ? `${row.feedback_rating}/5` : '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                        {canAcceptEnrollment(row) && (
                          <button
                            type="button"
                            className="btn small-btn"
                            disabled={busyId === row.id}
                            onClick={() => runAction(row.id, () => acceptTrainingEnrollment(row.id))}
                          >
                            Accept nomination
                          </button>
                        )}
                        {canCancelEnrollment(row) && (
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            disabled={busyId === row.id}
                            onClick={() => runAction(row.id, () => cancelTrainingEnrollment(row.id))}
                          >
                            Cancel
                          </button>
                        )}
                        {canGiveFeedback(row) && (
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            onClick={() => {
                              setFeedbackFor(row)
                              setRating(5)
                              setComment('')
                            }}
                          >
                            Give feedback
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head"><h2>My certificates</h2></div>
        {myCertificates.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No training certificates recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Certificate #</th>
                  <th>Issued</th>
                  <th>Expires</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {myCertificates.map((c) => {
                  const exp = expiryState(c)
                  return (
                    <tr key={c.id}>
                      <td><strong>{c.course_title}</strong></td>
                      <td>{c.certificate_number || '—'}</td>
                      <td>{c.certificate_issued_on ? formatDate(c.certificate_issued_on) : '—'}</td>
                      <td>{c.certificate_expires_on ? formatDate(c.certificate_expires_on) : 'No expiry'}</td>
                      <td><StatusBadge status={exp.status} label={exp.label} /></td>
                      <td style={{ textAlign: 'right' }}>
                        {c.certificate_document_id && <CertificateDownloadLink enrollmentId={c.id} fileName="Download" />}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head"><h2>My training needs</h2></div>
        {needsQ.loading ? (
          <TableSkeleton rows={2} cols={5} />
        ) : myNeeds.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No training needs recorded for you.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Course or topic</th>
                  <th>Priority</th>
                  <th>Source</th>
                  <th>Due by</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {myNeeds.map((n) => (
                  <tr key={n.id}>
                    <td>
                      <strong>{n.course_title || n.topic}</strong>
                      {n.note && <div className="muted small">{n.note}</div>}
                    </td>
                    <td><StatusBadge status={n.priority} label={PRIORITY_LABEL[n.priority] || n.priority} /></td>
                    <td>{SOURCE_LABEL[n.source] || n.source}</td>
                    <td>{n.due_by ? formatDate(n.due_by) : '—'}</td>
                    <td><StatusBadge status={n.status} label={NEED_STATUS_LABEL[n.status] || n.status} /></td>
                    <td style={{ textAlign: 'right' }}>
                      {canDropNeed(n) && (
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          disabled={busyId === n.id}
                          onClick={() =>
                            runAction(n.id, () =>
                              updateTrainingNeed(n.id, {
                                status: 'dropped',
                                closed_note: 'Withdrawn by employee',
                                version: n.version,
                              }),
                            )
                          }
                        >
                          Drop
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isManager && (
        <div className="panel">
          <div className="panel-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2>My team</h2>
            {directReports.length > 0 && (
              <div className="row-actions">
                <button
                  type="button"
                  className="btn secondary small-btn"
                  onClick={() => {
                    setNeedForm(EMPTY_NEED)
                    setNeedProblem('')
                    setNeedDialog({ mode: 'team' })
                  }}
                >
                  Raise team need
                </button>
                <button type="button" className="btn small-btn" onClick={() => setNominateDialog(true)}>
                  Nominate for session
                </button>
              </div>
            )}
          </div>

          <h3 style={{ fontSize: 14, margin: '8px 0' }}>Team enrolments</h3>
          {teamEnrollments.length === 0 ? (
            <p className="muted small">No direct report enrolments yet.</p>
          ) : (
            <div className="table-wrap" style={{ marginBottom: 14 }}>
              <table>
                <thead>
                  <tr>
                    <th>Person</th>
                    <th>Course</th>
                    <th>Session</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {teamEnrollments.map((row) => (
                    <tr key={row.id}>
                      <td><strong>{workerDisplayName(row.worker)}</strong></td>
                      <td>{row.course_title}</td>
                      <td>{row.session_title || formatDateTime(row.session_starts_at)}</td>
                      <td><StatusBadge status={row.status} label={ENROLLMENT_STATUS_LABEL[row.status] || row.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 style={{ fontSize: 14, margin: '8px 0' }}>Team training needs</h3>
          {teamNeeds.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No direct report training needs yet.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Person</th>
                    <th>Course or topic</th>
                    <th>Priority</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {teamNeeds.map((n) => (
                    <tr key={n.id}>
                      <td><strong>{workerDisplayName(n.worker)}</strong></td>
                      <td>{n.course_title || n.topic}</td>
                      <td><StatusBadge status={n.priority} label={PRIORITY_LABEL[n.priority] || n.priority} /></td>
                      <td><StatusBadge status={n.status} label={NEED_STATUS_LABEL[n.status] || n.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {feedbackFor && (
        <Dialog title={`Feedback · ${feedbackFor.course_title}`} onClose={() => setFeedbackFor(null)}>
          <form onSubmit={submitFeedback}>
            <div className="field">
              <label>Rating</label>
              <div className="tr-stars" role="radiogroup" aria-label="Session rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`tr-star-btn${rating === n ? ' active' : ''}`}
                    aria-pressed={rating === n}
                    onClick={() => setRating(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="fb-comment">Comments (optional)</label>
              <textarea id="fb-comment" rows={3} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
            </div>
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn secondary" onClick={() => setFeedbackFor(null)}>Cancel</button>
              <button type="submit" className="btn" disabled={busyId === feedbackFor.id}>Submit feedback</button>
            </div>
          </form>
        </Dialog>
      )}

      {needDialog && (
        <Dialog title={needDialog.mode === 'team' ? 'Raise team training need' : 'Ask for training'} onClose={() => setNeedDialog(null)}>
          <form onSubmit={submitNeed}>
            {needDialog.mode === 'team' && (
              <div className="field">
                <label htmlFor="need-worker">Direct report</label>
                <SearchableSelect
                  id="need-worker"
                  value={needForm.worker_id}
                  onChange={(e) => setNeedForm((f) => ({ ...f, worker_id: e.target.value }))}
                  placeholder="Pick a direct report…"
                  options={directReports.map((w) => ({ value: w.id, label: workerDisplayName(w) }))}
                />
              </div>
            )}
            <div className="field">
              <label htmlFor="need-course">Course (optional)</label>
              <SearchableSelect
                id="need-course"
                value={needForm.course_id}
                onChange={(e) => setNeedForm((f) => ({ ...f, course_id: e.target.value }))}
                placeholder="Pick a course or enter a topic"
                options={[
                  { value: '', label: '— Custom topic —' },
                  ...courses.map((c) => ({ value: c.id, label: `${c.code} · ${c.title}` })),
                ]}
              />
            </div>
            <div className="field">
              <label htmlFor="need-topic">Topic</label>
              <input id="need-topic" value={needForm.topic} maxLength={255} onChange={(e) => setNeedForm((f) => ({ ...f, topic: e.target.value }))} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="field">
                <label htmlFor="need-prio">Priority</label>
                <select id="need-prio" value={needForm.priority} onChange={(e) => setNeedForm((f) => ({ ...f, priority: e.target.value }))}>
                  {NEED_PRIORITIES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="need-due">Target date (optional)</label>
                <input id="need-due" type="date" value={needForm.due_by} onChange={(e) => setNeedForm((f) => ({ ...f, due_by: e.target.value }))} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="need-note">Note (optional)</label>
              <textarea id="need-note" rows={2} maxLength={2000} value={needForm.note} onChange={(e) => setNeedForm((f) => ({ ...f, note: e.target.value }))} />
            </div>
            {needProblem && <div className="field-error" role="alert" style={{ marginBottom: 8 }}>{needProblem}</div>}
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn secondary" onClick={() => setNeedDialog(null)}>Cancel</button>
              <button type="submit" className="btn" disabled={busyId === 'new-need'}>Save request</button>
            </div>
          </form>
        </Dialog>
      )}

      {nominateDialog && (
        <Dialog title="Nominate direct report for session" onClose={() => setNominateDialog(false)}>
          <form onSubmit={submitNomination}>
            <div className="field">
              <label htmlFor="nom-worker">Direct report</label>
              <SearchableSelect
                id="nom-worker"
                value={nominateForm.worker_id}
                onChange={(e) => setNominateForm((f) => ({ ...f, worker_id: e.target.value }))}
                placeholder="Pick a direct report…"
                options={directReports.map((w) => ({ value: w.id, label: workerDisplayName(w) }))}
              />
            </div>
            <div className="field">
              <label htmlFor="nom-session">Open session</label>
              <SearchableSelect
                id="nom-session"
                value={nominateForm.session_id}
                onChange={(e) => setNominateForm((f) => ({ ...f, session_id: e.target.value }))}
                placeholder="Pick an open session…"
                options={openSessions.map((s) => ({ value: s.id, label: `${s.title || s.course?.title} · ${formatDateTime(s.starts_at)}` }))}
              />
            </div>
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn secondary" onClick={() => setNominateDialog(false)}>Cancel</button>
              <button type="submit" className="btn" disabled={busyId === 'nominate-team' || !nominateForm.worker_id || !nominateForm.session_id}>
                Nominate
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
