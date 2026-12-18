import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'
import { searchRows } from '@/shared/utils/search.js'
import {
  getAllTrainingCourses,
  getAllTrainingNeeds,
  getAllTrainingSessions,
  getTrainingSummary,
  updateTrainingCourse,
  updateTrainingNeed,
} from '../api.js'
import useAppraisalNames from '../components/appraisal/useAppraisalNames.js'
import CertificateDownloadLink from '../components/training/CertificateDownloadLink.jsx'
import CourseDialog from '../components/training/CourseDialog.jsx'
import EnrolFromNeedDialog from '../components/training/EnrolFromNeedDialog.jsx'
import SessionDialog from '../components/training/SessionDialog.jsx'
import SessionRosterDialog from '../components/training/SessionRosterDialog.jsx'
import TrainingSummaryTab from '../components/training/TrainingSummaryTab.jsx'
import {
  CATEGORY_LABEL,
  COURSE_CATEGORIES,
  COURSE_STATUS_LABEL,
  defaultSummaryRange,
  DELIVERY_LABEL,
  canDropNeed,
  expiryState,
  NEED_PRIORITIES,
  NEED_STATUSES,
  NEED_STATUS_LABEL,
  PRIORITY_LABEL,
  seatsLeftLabel,
  SESSION_STATUS_LABEL,
  SESSION_STATUSES,
  SOURCE_LABEL,
} from '../training.js'
import { workerDisplayName } from '../utils.js'
import '../training.css'

const TABS = [
  ['courses', 'Courses'],
  ['sessions', 'Sessions'],
  ['needs', 'Needs'],
  ['summary', 'Summary'],
  ['certificates', 'Certificates'],
]

export default function Training() {
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const wanted = params.get('tab')
  const tab = TABS.some(([k]) => k === wanted) ? wanted : 'courses'
  const setTab = (next, extra = {}) => {
    const clean = Object.fromEntries(Object.entries(extra).filter(([, v]) => v))
    setParams(next === 'courses' && Object.keys(clean).length === 0 ? {} : { tab: next, ...clean }, { replace: true })
  }

  const { activeUnits, users, unitName } = useAppraisalNames(orgId)

  // Filters across tabs
  const [q, setQ] = useState('')
  const [courseCat, setCourseCat] = useState('')
  const [courseStatus, setCourseStatus] = useState('active')
  const [sessStatus, setSessStatus] = useState('')
  const [sessCourseId, setSessCourseId] = useState(params.get('course_id') || '')
  const [needUnitId, setNeedUnitId] = useState('')
  const [needPriority, setNeedPriority] = useState('')
  const [needStatus, setNeedStatus] = useState('open')
  const [certFilter, setCertFilter] = useState('all')

  // Dialog states
  const [courseDialog, setCourseDialog] = useState(null) // null | { course }
  const [enrolNeed, setEnrolNeed] = useState(null)
  const [sessionDialog, setSessionDialog] = useState(null) // null | { session, initialCourseId, initialUnitIds }
  const [rosterSession, setRosterSession] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const coursesQ = useQuery(
    ['training-courses', orgId],
    ({ signal }) => getAllTrainingCourses(orgId, {}, { signal }),
    { enabled: Boolean(orgId) },
  )
  const sessionsQ = useQuery(
    ['training-sessions', orgId],
    ({ signal }) => getAllTrainingSessions(orgId, {}, { signal }),
    { enabled: Boolean(orgId) },
  )
  const needsQ = useQuery(
    ['training-needs', orgId, needStatus, needUnitId],
    ({ signal }) =>
      getAllTrainingNeeds(orgId, { status: needStatus || undefined, unit_id: needUnitId || undefined }, { signal }),
    { enabled: Boolean(orgId && tab === 'needs') },
  )
  const summaryCertQ = useQuery(
    ['training-summary-certs', orgId],
    ({ signal }) => {
      const r = defaultSummaryRange()
      return getTrainingSummary({ from: r.from, to: r.to }, { signal })
    },
    { enabled: Boolean(orgId && tab === 'certificates') },
  )

  const allCourses = coursesQ.data?.data ?? []
  const allSessions = useMemo(
    () =>
      [...(sessionsQ.data?.data ?? [])].sort((a, b) =>
        String(a.starts_at || '').localeCompare(String(b.starts_at || '')),
      ),
    [sessionsQ.data],
  )

  const filteredCourses = useMemo(() => {
    const base = allCourses.filter(
      (c) => (!courseCat || c.category === courseCat) && (!courseStatus || c.status === courseStatus),
    )
    return searchRows(base, q, [(c) => c.code, (c) => c.title, (c) => c.provider, (c) => (c.skill_codes || []).join(' ')])
  }, [allCourses, courseCat, courseStatus, q])

  const filteredSessions = useMemo(() => {
    const courseFilter = params.get('course_id') || sessCourseId
    const base = allSessions.filter(
      (s) => (!sessStatus || s.status === sessStatus) && (!courseFilter || s.course_id === courseFilter),
    )
    return searchRows(base, q, [(s) => s.title, (s) => s.course?.code, (s) => s.course?.title, (s) => s.location, (s) => s.trainer_name])
  }, [allSessions, params, sessStatus, sessCourseId, q])

  const filteredNeeds = useMemo(() => {
    const list = needsQ.data?.data ?? []
    const byPrio = list.filter((n) => !needPriority || n.priority === needPriority)
    return searchRows(byPrio, q, [(n) => workerDisplayName(n.worker), (n) => n.course_title, (n) => n.topic, (n) => n.note])
  }, [needsQ.data, needPriority, q])

  const filteredCerts = useMemo(() => {
    const list = summaryCertQ.data?.certificates ?? []
    const byState = list.filter((c) => {
      if (certFilter === 'expired') return c.expired
      if (certFilter === 'expiring') return !c.expired && c.expires_soon
      return true
    })
    return searchRows(byState, q, [(c) => workerDisplayName(c.worker), (c) => c.course_title, (c) => c.certificate_number])
  }, [summaryCertQ.data, certFilter, q])

  const coursesPaging = usePageSlice(filteredCourses)
  const sessionsPaging = usePageSlice(filteredSessions)
  const needsPaging = usePageSlice(filteredNeeds)
  const certsPaging = usePageSlice(filteredCerts)

  const toggleCourseStatus = async (course) => {
    setBusyId(course.id)
    setActionError(null)
    try {
      await updateTrainingCourse(course.id, {
        status: course.status === 'active' ? 'retired' : 'active',
        version: course.version,
      })
      invalidate(['training-courses', orgId])
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  const dropNeed = async (need) => {
    // People keeps the reason with the need, so ask for it (as the appraisal and approval pages do).
    const reason = window.prompt('Why is this training need being dropped?')
    if (!reason || !reason.trim()) return
    setBusyId(need.id)
    setActionError(null)
    try {
      await updateTrainingNeed(need.id, {
        status: 'dropped',
        closed_note: reason.trim(),
        version: need.version,
      })
      invalidate(['training-needs', orgId])
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  // Enrol the person in an open session (the need becomes planned); with none fitting, make a new session.
  const planNeed = (need) => setEnrolNeed(need)
  const newSessionForNeed = (need) => {
    setEnrolNeed(null)
    setSessionDialog({ session: null, initialCourseId: need.course_id || '', initialUnitIds: need.unit_id ? [need.unit_id] : [] })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Training</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Courses, sessions, training needs, unit summaries and certificates.
          </p>
        </div>
        <div className="row-actions">
          {tab === 'courses' && (
            <button type="button" className="btn" onClick={() => setCourseDialog({ course: null })}>
              Add course
            </button>
          )}
          {tab === 'sessions' && (
            <button type="button" className="btn" onClick={() => setSessionDialog({ session: null, initialCourseId: params.get('course_id') || sessCourseId })}>
              Schedule session
            </button>
          )}
        </div>
      </div>

      <div className="version-tabs" role="tablist" aria-label="Training views" style={{ marginBottom: 16 }}>
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`version-tab${tab === key ? ' active' : ''}`}
            onClick={() => {
              setActionError(null)
              setSessCourseId('')
              setTab(key)
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <ErrorBanner error={actionError} />

      {tab === 'courses' && (
        <div className="panel">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
            <SearchBox value={q} onChange={setQ} placeholder="Search code, title, skill…" />
            <select aria-label="Category" value={courseCat} onChange={(e) => setCourseCat(e.target.value)}>
              <option value="">All categories</option>
              {COURSE_CATEGORIES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <select aria-label="Course status" value={courseStatus} onChange={(e) => setCourseStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="retired">Retired</option>
            </select>
          </div>
          <ErrorBanner error={coursesQ.error} onRetry={coursesQ.refetch} />
          {coursesQ.loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : coursesPaging.rows.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No courses match those filters.</p>
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Course</th>
                      <th>Category</th>
                      <th>Delivery</th>
                      <th>Hours</th>
                      <th>Validity</th>
                      <th>Skills</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {coursesPaging.rows.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.title}</strong>
                          <div className="muted small">{c.code}{c.provider ? ` · ${c.provider}` : ''}</div>
                        </td>
                        <td>{CATEGORY_LABEL[c.category] || c.category}</td>
                        <td>{DELIVERY_LABEL[c.delivery] || c.delivery}</td>
                        <td>{c.duration_hours}h</td>
                        <td>{c.validity_months ? `${c.validity_months} mo` : 'No expiry'}</td>
                        <td>
                          <div className="tr-tag-list">
                            {(c.skill_codes || []).map((sk) => <span key={sk} className="tr-tag">{sk}</span>)}
                          </div>
                        </td>
                        <td><StatusBadge status={c.status} label={COURSE_STATUS_LABEL[c.status] || c.status} /></td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="btn secondary small-btn" onClick={() => setCourseDialog({ course: c })}>
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busyId === c.id}
                              onClick={() => toggleCourseStatus(c)}
                            >
                              {c.status === 'active' ? 'Retire' : 'Reactivate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager {...coursesPaging.pagerProps} />
            </>
          )}
        </div>
      )}

      {tab === 'sessions' && (
        <div className="panel">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
            <SearchBox value={q} onChange={setQ} placeholder="Search session, course, trainer…" />
            <select
              aria-label="Course"
              value={params.get('course_id') || sessCourseId}
              onChange={(e) => {
                setSessCourseId(e.target.value)
                setTab('sessions', { course_id: e.target.value })
              }}
            >
              <option value="">All courses</option>
              {allCourses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
            </select>
            <select aria-label="Session status" value={sessStatus} onChange={(e) => setSessStatus(e.target.value)}>
              <option value="">All statuses</option>
              {SESSION_STATUSES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <ErrorBanner error={sessionsQ.error} onRetry={sessionsQ.refetch} />
          {sessionsQ.loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : sessionsPaging.rows.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No sessions scheduled yet.</p>
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Session</th>
                      <th>Schedule</th>
                      <th>Units</th>
                      <th>Seats</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {sessionsPaging.rows.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <strong>{s.title || s.course?.title}</strong>
                          <div className="muted small">
                            {s.course?.code}
                            {s.location ? ` · ${s.location}` : ''}
                            {s.trainer_name ? ` · ${s.trainer_name}` : ''}
                          </div>
                        </td>
                        <td>
                          {formatDateTime(s.starts_at)}
                          <div className="muted small">until {formatDateTime(s.ends_at)}</div>
                        </td>
                        <td className="small">
                          {s.unit_ids?.length ? s.unit_ids.map((id) => unitName(id)).join(', ') : 'All units'}
                        </td>
                        <td className="small">{seatsLeftLabel(s)}</td>
                        <td><StatusBadge status={s.status} label={SESSION_STATUS_LABEL[s.status] || s.status} /></td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                            {(s.status === 'planned' || s.status === 'open') && (
                              <button type="button" className="btn secondary small-btn" onClick={() => setSessionDialog({ session: s })}>
                                Edit
                              </button>
                            )}
                            <button type="button" className="btn small-btn" onClick={() => setRosterSession(s)}>
                              Open roster
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager {...sessionsPaging.pagerProps} />
            </>
          )}
        </div>
      )}

      {tab === 'needs' && (
        <div className="panel">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
            <SearchBox value={q} onChange={setQ} placeholder="Search employee, course, topic…" />
            <select aria-label="Need status" value={needStatus} onChange={(e) => setNeedStatus(e.target.value)}>
              {NEED_STATUSES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              <option value="">All statuses</option>
            </select>
            <select aria-label="Unit" value={needUnitId} onChange={(e) => setNeedUnitId(e.target.value)}>
              <option value="">All units</option>
              {activeUnits.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <select aria-label="Priority" value={needPriority} onChange={(e) => setNeedPriority(e.target.value)}>
              <option value="">All priorities</option>
              {NEED_PRIORITIES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <ErrorBanner error={needsQ.error} onRetry={needsQ.refetch} />
          {needsQ.loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : needsPaging.rows.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No training needs match those filters.</p>
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Course or topic</th>
                      <th>Priority</th>
                      <th>Source</th>
                      <th>Due by</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {needsPaging.rows.map((n) => (
                      <tr key={n.id}>
                        <td>
                          <Link to={`/people/employees/${n.worker_id}?employee_tab=training`}>
                            <strong>{workerDisplayName(n.worker)}</strong>
                          </Link>
                          <div className="muted small">{unitName(n.unit_id)}</div>
                        </td>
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
                            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                              <button type="button" className="btn small-btn" onClick={() => planNeed(n)}>
                                Enrol
                              </button>
                              <button
                                type="button"
                                className="btn secondary small-btn"
                                disabled={busyId === n.id}
                                onClick={() => dropNeed(n)}
                              >
                                Drop
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager {...needsPaging.pagerProps} />
            </>
          )}
        </div>
      )}

      {tab === 'summary' && <TrainingSummaryTab orgId={orgId} activeUnits={activeUnits} unitName={unitName} />}

      {tab === 'certificates' && (
        <div className="panel">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
            <SearchBox value={q} onChange={setQ} placeholder="Search employee, course, cert #…" />
            <select aria-label="Expiry filter" value={certFilter} onChange={(e) => setCertFilter(e.target.value)}>
              <option value="all">Expired & expiring within 60 days</option>
              <option value="expired">Expired only</option>
              <option value="expiring">Expiring within 60 days</option>
            </select>
          </div>
          <ErrorBanner error={summaryCertQ.error} onRetry={summaryCertQ.refetch} />
          {summaryCertQ.loading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : certsPaging.rows.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No expired or soon-expiring certificates.</p>

          ) : (
            <>
              {(summaryCertQ.data?.certificates?.length ?? 0) >= 50 && (
                <p className="muted small" style={{ margin: '0 0 8px' }}>Showing the 50 certificates soonest to expire.</p>
              )}
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Course</th>
                      <th>Certificate</th>
                      <th>Expires on</th>
                      <th>State</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {certsPaging.rows.map((c) => {
                      const exp = expiryState(c)
                      return (
                        <tr key={c.enrollment_id}>
                          <td>
                            <Link to={`/people/employees/${c.worker_id}?employee_tab=training`}>
                              <strong>{workerDisplayName(c.worker)}</strong>
                            </Link>
                            <div className="muted small">{unitName(c.unit_id)}</div>
                          </td>
                          <td>
                            <strong>{c.course_title}</strong>
                            <div className="muted small">{c.course_code}</div>
                          </td>
                          <td>{c.certificate_number || '—'}</td>
                          <td>{c.certificate_expires_on ? formatDate(c.certificate_expires_on) : '—'}</td>
                          <td><StatusBadge status={exp.status} label={exp.label} /></td>
                          <td style={{ textAlign: 'right' }}>
                            {c.certificate_document_id && (
                              <CertificateDownloadLink enrollmentId={c.enrollment_id} fileName="Download" />
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <Pager {...certsPaging.pagerProps} />
            </>
          )}
        </div>
      )}

      {courseDialog && (
        <CourseDialog
          orgId={orgId}
          course={courseDialog.course}
          onClose={() => setCourseDialog(null)}
          onSaved={() => {
            setCourseDialog(null)
            invalidate(['training-courses', orgId])
          }}
        />
      )}

      {enrolNeed && (
        <EnrolFromNeedDialog
          orgId={orgId}
          need={enrolNeed}
          onClose={() => setEnrolNeed(null)}
          onEnrolled={() => setEnrolNeed(null)}
          onNewSession={() => newSessionForNeed(enrolNeed)}
        />
      )}
      {sessionDialog && (
        <SessionDialog
          courses={allCourses}
          activeUnits={activeUnits}
          users={users}
          session={sessionDialog.session}
          initialCourseId={sessionDialog.initialCourseId}
          initialUnitIds={sessionDialog.initialUnitIds}
          onClose={() => setSessionDialog(null)}
          onSaved={() => {
            setSessionDialog(null)
            invalidate(['training-sessions', orgId])
          }}
        />
      )}

      {rosterSession && (
        <SessionRosterDialog
          orgId={orgId}
          session={rosterSession}
          onClose={() => setRosterSession(null)}
        />
      )}
    </div>
  )
}
