import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { tasksApi } from '@/features/delivery/api.js'
import { kpisApi } from '@/features/management/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { formatDate } from '@/shared/utils/format.js'
import { getAttendance } from '../../api.js'
import { attendanceFacts } from '../../appraisals.js'

// Facts beside the form (D-A7): read live from where they are kept, with the viewer's own access. Nothing
// here is copied into the appraisal; a fact the viewer may not read says so instead of showing nothing.

const figure = (value, suffix = '') => (value === null || value === undefined ? '—' : `${value}${suffix}`)

export function PersonFacts({ orgId, appraisal, cycle }) {
  const { user } = useAuth()
  const isMe = appraisal.employee_user_id && appraisal.employee_user_id === user?.id
  const from = cycle?.period_start
  const to = cycle?.period_end
  const canPerformance = Boolean(appraisal.employee_user_id && (isMe || hasAccess(user, ACCESS.performance)))
  const performance = useQuery(
    ['appraisal-performance', orgId, appraisal.employee_user_id, from, to],
    ({ signal }) => tasksApi.performance(orgId, { assignee: isMe ? 'me' : appraisal.employee_user_id, from, to }, { signal }),
    { enabled: Boolean(orgId && from && canPerformance) },
  )
  const canAttendance = hasAccess(user, ACCESS.attendance)
  const attendance = useQuery(
    ['appraisal-attendance', orgId, appraisal.employee.worker_id, from, to],
    ({ signal }) => getAttendance({ worker_id: appraisal.employee.worker_id, start_date: from, end_date: to }, { signal }),
    { enabled: Boolean(orgId && from && canAttendance) },
  )
  const p = performance.data
  const days = attendance.data ? attendanceFacts(attendance.data) : null

  return (
    <div className="panel">
      <div className="ap-part-head">
        <h2>Over the period</h2>
        {cycle && <span className="muted small">{formatDate(cycle.period_start)} – {formatDate(cycle.period_end)}</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
        <div>
          <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>Tasks</div>
          {!canPerformance ? (
            <div className="muted small">{appraisal.employee_user_id ? 'You can’t see this person’s task figures.' : 'No login, so no tasks.'}</div>
          ) : performance.error ? (
            <div className="muted small">Not available just now.</div>
          ) : !p ? (
            <div className="muted small">Loading…</div>
          ) : (
            <div className="small">
              {figure(p.completed)} finished · {figure(p.on_time_pct, '%')} on time · {figure(p.rework_rate_pct, '%')} sent back
              {p.average_rating !== null && p.average_rating !== undefined && <> · rated {figure(p.average_rating)} on average</>}
            </div>
          )}
        </div>
        <div>
          <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>Attendance</div>
          {!canAttendance ? (
            <div className="muted small">You can’t see attendance.</div>
          ) : attendance.error ? (
            <div className="muted small">Not available just now.</div>
          ) : !days ? (
            <div className="muted small">Loading…</div>
          ) : !days.days ? (
            <div className="muted small">Nothing recorded in this period.</div>
          ) : (
            <div className="small">{days.present} days present · {days.absent} absent · {days.leave} on leave · late {days.late} times</div>
          )}
        </div>
      </div>
    </div>
  )
}

// The KPI result of a KPI line, for the period of the target it was copied from.
export function KpiLineFact({ orgId, line, userId }) {
  const { user } = useAuth()
  const allowed = hasAccess(user, ACCESS.kpiTargets) && hasAccess(user, ACCESS.kpiResults)
  const target = useQuery(['kpi-target', orgId, line.kpi_target_id], ({ signal }) => kpisApi.target(orgId, line.kpi_target_id, { signal }), {
    enabled: Boolean(orgId && allowed && line.kpi_target_id),
  })
  const periodId = target.data?.period?.id
  const results = useQuery(
    ['kpi-results', orgId, { period_id: periodId, kpi_code: line.source_ref, user_id: userId }],
    ({ signal }) => kpisApi.results(orgId, { period_id: periodId, kpi_code: line.source_ref, user_id: userId }, { signal }),
    { enabled: Boolean(orgId && periodId && userId && line.source_ref) },
  )
  if (!allowed || !line.kpi_target_id || !userId) return null
  if (target.error || results.error) return <div className="muted small">Result not available.</div>
  const result = (results.data ?? [])[0]
  if (!results.data) return <div className="muted small">Loading the result…</div>
  if (!result || result.actual_value === null) return <div className="muted small">No result yet for {target.data?.period?.name}.</div>
  return (
    <div className="small">
      Result in {result.period?.name}: <strong>{result.actual_value}</strong> of {figure(result.target_value)}
      {result.achievement_pct !== null && <> ({Math.round(result.achievement_pct)}% of target)</>}
    </div>
  )
}
