import { projectsApi } from '@/features/delivery/api.js'
import { periodLine, ruleProgress } from '@/features/delivery/periods.js'
import { formatDay } from '@/features/delivery/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

// An ongoing project's months, newest first: how each month's repeating work went. A month that is
// over keeps its unfinished tasks open; they count as missed for it and carried over into the next.
export default function ProjectMonths({ orgId, project }) {
  const { data: periods = [], error, loading, refreshing, reload } = useQuery(
    ['project', orgId, project.id, 'periods', 24],
    ({ signal }) => projectsApi.periods(orgId, project.id, { limit: 24 }, { signal }),
    { enabled: Boolean(orgId) }
  )

  return (
    <>
      <p className="muted small">Each month of this ongoing work: what its repeating tasks made, what was done, and what was missed.</p>
      <ErrorBanner error={error} onRetry={reload} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Month</th>
              <th>Tasks</th>
              <th>Repeating work</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={4} rows={3} />
            ) : periods.length === 0 ? (
              <tr><td colSpan={4} className="center-note">No months yet. The first one opens when the project is active.</td></tr>
            ) : (
              periods.map((p) => (
                <tr key={p.id} style={{ cursor: 'default' }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.label}</div>
                    <div className="muted small">{formatDay(p.starts_on)} – {formatDay(p.ends_on)}</div>
                  </td>
                  <td>{periodLine(p)}</td>
                  <td>
                    {p.rules.length === 0 ? <span className="muted">—</span> : p.rules.map((r) => (
                      <div key={r.rule_id} className="small">{r.title || 'Repeating task'}: {ruleProgress(r)}</div>
                    ))}
                  </td>
                  <td><StatusBadge status={p.status === 'open' ? 'active' : 'closed'} label={p.status === 'open' ? 'This month' : 'Over'} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
