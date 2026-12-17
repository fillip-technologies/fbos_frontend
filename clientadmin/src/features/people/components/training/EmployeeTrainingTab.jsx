import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getWorkerTraining } from '../../api.js'
import { ENROLLMENT_STATUS_LABEL, expiryState, PRIORITY_LABEL, SOURCE_LABEL } from '../../training.js'
import '../../training.css'
import CertificateDownloadLink from './CertificateDownloadLink.jsx'

export default function EmployeeTrainingTab({ workerId }) {
  const { orgId } = useActiveOrg()
  const q = useQuery(['worker-training', orgId, workerId], ({ signal }) => getWorkerTraining(workerId, { signal }), {
    enabled: Boolean(orgId && workerId),
  })

  if (q.loading) return <div className="panel"><TableSkeleton rows={4} cols={5} /></div>
  if (q.error) return <ErrorBanner error={q.error} onRetry={q.refetch} />

  const data = q.data || {}
  const enrollments = data.enrollments || []
  const openNeeds = data.open_needs || []

  return (
    <div>
      <div className="tr-kpi-strip">
        <div className="tr-kpi">
          <div className="tr-kpi-label">Hours completed this year</div>
          <div className="tr-kpi-val">{Number(data.hours_completed_this_year || 0)}h</div>
        </div>
        <div className="tr-kpi">
          <div className="tr-kpi-label">Hours completed all time</div>
          <div className="tr-kpi-val">{Number(data.hours_completed_all_time || 0)}h</div>
        </div>
        <div className="tr-kpi">
          <div className="tr-kpi-label">Open training needs</div>
          <div className="tr-kpi-val">{openNeeds.length}</div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head">
          <h2>Training enrolments & certificates</h2>
        </div>
        {enrollments.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No training enrolments recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Session</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>Certificate</th>
                  <th>Feedback</th>
                </tr>
              </thead>
              <tbody>
                {enrollments.map((row) => {
                  const exp = expiryState(row)
                  return (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.course_title}</strong>
                        <div className="muted small">{row.course_code} · {row.duration_hours}h</div>
                      </td>
                      <td>
                        {row.session_title || formatDateTime(row.session_starts_at)}
                        <div className="muted small">{formatDateTime(row.session_starts_at)}</div>
                      </td>
                      <td>
                        <StatusBadge status={row.status} label={ENROLLMENT_STATUS_LABEL[row.status] || row.status} />
                      </td>
                      <td>{row.score != null ? `${row.score}%` : '—'}</td>
                      <td>
                        {exp.status !== 'none' ? (
                          <div>
                            {row.certificate_number && <div className="small">#{row.certificate_number}</div>}
                            {row.certificate_expires_on && (
                              <div className="small muted">Expires {formatDate(row.certificate_expires_on)}</div>
                            )}
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
                              <StatusBadge status={exp.status} label={exp.label} />
                              {row.certificate_document_id && (
                                <CertificateDownloadLink enrollmentId={row.id} fileName="Download" />
                              )}
                            </div>
                          </div>
                        ) : '—'}
                      </td>
                      <td>{row.feedback_rating ? `${row.feedback_rating}/5` : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Open training needs</h2>
        </div>
        {openNeeds.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No open training needs.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Course or topic</th>
                  <th>Priority</th>
                  <th>Source</th>
                  <th>Due by</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {openNeeds.map((need) => (
                  <tr key={need.id}>
                    <td>
                      <strong>{need.course_title || need.topic}</strong>
                      {need.course_code && <div className="muted small">{need.course_code}</div>}
                    </td>
                    <td>
                      <StatusBadge status={need.priority} label={PRIORITY_LABEL[need.priority] || need.priority} />
                    </td>
                    <td>{SOURCE_LABEL[need.source] || need.source}</td>
                    <td>{need.due_by ? formatDate(need.due_by) : '—'}</td>
                    <td className="small muted">{need.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
