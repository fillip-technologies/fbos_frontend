import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { RagBadge } from '@/features/management/components.jsx'
import { kpisApi, planningApi } from '@/features/management/api.js'
import { kpiValue, RESULT_STATUS } from '@/features/management/kpis.js'
import { byStart, covering, percent, RAG_LABELS } from '@/features/management/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'

// Approved KPI targets for the signed-in user in the current period, paired with recorded results.
export default function MyTargetsCard() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canTargets = Boolean(orgId && user?.id) && hasAccess(user, ACCESS.kpiTargets)
  const canResults = Boolean(orgId && user?.id) && hasAccess(user, ACCESS.kpiResults)
  const today = todayIso()

  const years = useLookup(['mgmt-years', orgId], ({ signal }) => planningApi.fiscalYears(orgId, { signal }).then(byStart), {
    enabled: canTargets,
  })
  const currentYear = years.data?.length ? covering(years.data, today) : null
  const periods = useLookup(
    ['mgmt-periods', orgId, currentYear?.id],
    ({ signal }) => planningApi.periods(orgId, currentYear.id, { signal }).then(byStart),
    { enabled: Boolean(canTargets && currentYear?.id) },
  )
  const quarters = (periods.data ?? []).filter((p) => p.period_type === 'quarter')
  const currentPeriod = periods.data?.length ? covering(quarters.length ? quarters : periods.data, today) : null

  const targetsQ = useQuery(
    ['kpi-targets', orgId, 'mine', currentPeriod?.id, user?.id],
    ({ signal }) =>
      kpisApi.targets(orgId, { user_id: user.id, period_id: currentPeriod.id, status: 'approved' }, { signal }),
    { enabled: Boolean(canTargets && currentPeriod?.id), keepPrevious: true },
  )

  const resultsQ = useQuery(
    ['kpi-results', orgId, currentPeriod?.id, 'person', user?.id],
    ({ signal }) => kpisApi.results(orgId, { period_id: currentPeriod.id, user_id: user.id }, { signal }),
    { enabled: Boolean(canResults && currentPeriod?.id), keepPrevious: true },
  )

  if (!canTargets) return null
  const targets = targetsQ.data ?? []
  if (targets.length === 0) return null

  const resultsByKpi = new Map((resultsQ.data ?? []).map((r) => [r.kpi?.code || r.kpi_code, r]))

  return (
    <section className="home-section" aria-label="My targets">
      <div className="home-section-head">
        <h2>My targets</h2>
        <span>{currentPeriod?.name || 'Current period'} · {targets.length}</span>
      </div>
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>KPI</th>
              <th className="r">Recorded</th>
              <th className="r">Target</th>
              <th className="r">Achieved</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {targets.map((t) => {
              const code = t.kpi?.code || t.kpi_code
              const unit = t.kpi?.unit
              const res = resultsByKpi.get(code)
              return (
                <tr key={t.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{t.kpi?.name || code}</div>
                    <div className="muted small mono">{code}</div>
                  </td>
                  <td className="r">{res ? kpiValue(res.actual_value, unit) : <span className="muted">—</span>}</td>
                  <td className="r">{kpiValue(t.target_value, unit)}</td>
                  <td className="r">{res ? percent(res.achievement_pct) : <span className="muted">—</span>}</td>
                  <td>
                    {res ? (
                      RAG_LABELS[res.status] ? (
                        <RagBadge rag={res.status} />
                      ) : (
                        <StatusBadge status="none" label={RESULT_STATUS[res.status] || res.status} />
                      )
                    ) : (
                      <span className="muted small">{canResults ? 'Not calculated' : 'Recorded'}</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {hasAccess(user, ACCESS.kpiPage) && (
        <p className="muted small" style={{ margin: '8px 0 0' }}>
          <Link to="/kpis?tab=targets">View all KPIs &amp; targets</Link>
        </p>
      )}
    </section>
  )
}
