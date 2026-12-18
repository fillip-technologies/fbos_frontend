import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { Panel } from '@/features/ceo/components/Parts.jsx'
import { RagBadge } from '@/features/management/components.jsx'
import { planningApi, scorecardApi } from '@/features/management/api.js'
import { hasAnyThemedGoal, summarizeByPerspective } from '@/features/management/scorecardPerspective.js'
import { byStart, covering, percent } from '@/features/management/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'

// Company-wide balanced scorecard grouped by the five perspectives for the current quarter.
export default function BalancedScorecardCard() {
  const { user } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const canRead = Boolean(orgId) && hasAccess(user, ACCESS.scorecard)
  const canPlan = hasAccess(user, ACCESS.goals)
  const [selected, setSelected] = useState(null)

  const today = todayIso()
  const years = useLookup(['mgmt-years', orgId], ({ signal }) => planningApi.fiscalYears(orgId, { signal }).then(byStart), {
    enabled: canRead,
  })
  const currentYear = years.data?.length ? covering(years.data, today) : null
  const periods = useLookup(
    ['mgmt-periods', orgId, currentYear?.id],
    ({ signal }) => planningApi.periods(orgId, currentYear.id, { signal }).then(byStart),
    { enabled: Boolean(canRead && currentYear?.id) },
  )
  const quarters = (periods.data ?? []).filter((p) => p.period_type === 'quarter')
  const currentPeriod = periods.data?.length ? covering(quarters.length ? quarters : periods.data, today) : null

  const card = useQuery(
    ['mgmt-scorecard', orgId, currentPeriod?.id, null],
    ({ signal }) => scorecardApi.scorecard(orgId, currentPeriod.id, { signal }),
    { enabled: Boolean(canRead && currentPeriod?.id), keepPrevious: true },
  )

  if (!canRead) {
    return (
      <Panel
        title="Balanced scorecard"
        state={{ available: false, reason: 'no_access' }}
        to="/insights?tab=scorecard"
      />
    )
  }

  const goals = card.data?.goals ?? []
  const loading = years.loading || periods.loading || card.loading
  const err = years.error || periods.error || card.error
  const themed = hasAnyThemedGoal(goals, { companyOnly: true })
  const rows = summarizeByPerspective(goals, { companyOnly: true })
  const selectedRow = selected ? rows.find((r) => r.key === selected.key) || selected : null

  return (
    <>
      <Panel
        title="Balanced scorecard"
        rangeLabel={currentPeriod?.name || activeOrg?.name || 'Current quarter'}
        to="/insights?tab=scorecard"
      >
        {err ? (
          <ErrorBanner error={err} onRetry={card.reload} />
        ) : loading ? (
          <PanelSkeleton panels={1} />
        ) : !currentPeriod ? (
          <p className="chart-empty">
            No planning period yet.{' '}
            {canPlan && <Link to="/planning">Set up Planning</Link>}
          </p>
        ) : !themed ? (
          <p className="chart-empty">
            No goals have a perspective yet.{' '}
            {canPlan && <Link to="/planning">Set perspectives in Planning</Link>}
          </p>
        ) : (
          <table className="cc-table">
            <thead>
              <tr>
                <th>Perspective</th>
                <th className="r">Goals</th>
                <th className="r">Average</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setSelected(row)}
                      style={{ textAlign: 'left', fontWeight: 600 }}
                    >
                      {row.label}
                    </button>
                  </td>
                  <td className="r">{row.count}</td>
                  <td className="r">{percent(row.average_pct)}</td>
                  <td><RagBadge rag={row.rag} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {selectedRow && (
        <Dialog title={`${selectedRow.label} goals`} onClose={() => setSelected(null)} wide>
          {selectedRow.goals.length === 0 ? (
            <p className="muted">
              No company-wide goals under {selectedRow.label} in {currentPeriod?.name}.{' '}
              {canPlan && <Link to="/planning">Assign in Planning</Link>}
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>Goal</th>
                    <th>Owner</th>
                    <th>Score</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedRow.goals.map((g) => (
                    <tr key={g.goal_id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{g.name}</div>
                        <div className="muted small mono">{g.code}</div>
                      </td>
                      <td>{g.owner?.name || 'Unknown'}</td>
                      <td>{percent(g.score_pct)}</td>
                      <td><RagBadge rag={g.computed_rag} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="row-actions" style={{ marginTop: 16 }}>
            <Link to="/insights?tab=scorecard" className="btn secondary" onClick={() => setSelected(null)}>
              Open Scorecard
            </Link>
            <button type="button" className="btn" onClick={() => setSelected(null)}>
              Close
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
