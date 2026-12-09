import { useState } from 'react'
import { RagBadge } from '@/features/management/components.jsx'
import { planningApi } from '@/features/management/api.js'
import { byStart, INITIATIVE_STATUS, MILESTONE_STATUS, percent, PRIORITY_LABELS } from '@/features/management/utils.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function PlanTreePanel({ orgId, years = [] }) {
  const [yearId, setYearId] = useState('')
  const [periodId, setPeriodId] = useState('')

  const periods = useLookup(
    ['mgmt-periods', orgId, yearId],
    ({ signal }) => planningApi.periods(orgId, yearId, { signal }).then(byStart),
    { enabled: Boolean(orgId && yearId) },
  )
  const plan = useQuery(
    ['mgmt-plan', orgId, periodId],
    ({ signal }) => planningApi.plan(orgId, periodId ? { period_id: periodId } : {}, { signal }),
    { enabled: Boolean(orgId) },
  )
  const goals = plan.data?.goals ?? []

  return (
    <div>
      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <select value={yearId} onChange={(e) => { setYearId(e.target.value); setPeriodId('') }} aria-label="Filter fiscal year">
          <option value="">All periods (default covering today)</option>
          {years.map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}
        </select>
        {yearId && (
          <select value={periodId} onChange={(e) => setPeriodId(e.target.value)} aria-label="Filter period">
            <option value="">Any period in year</option>
            {(periods.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
      </div>

      <ErrorBanner error={plan.error} onRetry={plan.reload} />

      {plan.loading ? (
        <PanelSkeleton lines={5} />
      ) : goals.length === 0 ? (
        <div className="panel"><p className="center-note">No goals found for this plan view.</p></div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {plan.data?.period && (
            <p className="muted small" style={{ margin: 0 }}>Showing plan aligned to period: <strong>{plan.data.period.name}</strong></p>
          )}
          {goals.map((goal) => (
            <GoalNode key={goal.id} goal={goal} depth={0} />
          ))}
        </div>
      )}
    </div>
  )
}

function GoalNode({ goal, depth }) {
  return (
    <div className="panel" style={{ marginLeft: depth * 20, borderLeft: depth > 0 ? '3px solid var(--border)' : undefined }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontWeight: 600 }}>
            {goal.name} <span className="muted small mono">({goal.code})</span>
          </div>
          <div className="muted small" style={{ marginTop: 2 }}>
            Owner: {goal.owner?.name || 'Unknown'} · Priority: {PRIORITY_LABELS[goal.priority] || goal.priority}
            {goal.period?.name ? ` · ${goal.period.name}` : ''}
          </div>
          {goal.description && <p className="small muted" style={{ margin: '6px 0 0' }}>{goal.description}</p>}
        </div>
        <div className="row-actions">
          {goal.score_pct !== null && goal.score_pct !== undefined && <span className="mono">{percent(goal.score_pct)}</span>}
          {goal.computed_rag && <RagBadge rag={goal.computed_rag} />}
          {goal.disagreement && <StatusBadge status="escalated" label="Check-in disagrees" />}
        </div>
      </div>

      {goal.kpis?.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>KPIs</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {goal.kpis.map((k) => (
              <span key={k.kpi_code} className="chip" style={{ cursor: 'default' }}>
                {k.name} (<span className="mono">{k.kpi_code}</span>)
                {k.result?.achievement_pct !== null && k.result?.achievement_pct !== undefined ? `: ${percent(k.result.achievement_pct)}` : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {goal.initiatives?.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>Initiatives & milestones</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {goal.initiatives.map((init) => (
              <li key={init.id} className="small" style={{ marginBottom: 4 }}>
                <strong>{init.name}</strong> ({INITIATIVE_STATUS[init.status] || init.status})
                {init.milestones?.length > 0 && (
                  <span className="muted">
                    {' — '}
                    {init.milestones.map((m) => `${m.name} [${MILESTONE_STATUS[m.status] || m.status}]`).join(', ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {goal.children?.length > 0 && (
        <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
          {goal.children.map((child) => <GoalNode key={child.id} goal={child} depth={depth + 1} />)}
        </div>
      )}
    </div>
  )
}
