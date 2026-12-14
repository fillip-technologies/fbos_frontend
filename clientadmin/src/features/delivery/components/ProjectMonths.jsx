import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { projectsApi } from '@/features/delivery/api.js'
import { monthWork, periodLine, periodMonth, periodMonthRange, periodStatusDisplay, profitByMonth, profitGaps, spendByMonth } from '@/features/delivery/periods.js'
import { campaignsApi } from '@/features/marketing/api.js'
import { formatMoney } from '@/features/marketing/campaigns.js'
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
  const { user: me } = useAuth()
  const showSpend = hasAccess(me, ACCESS.campaigns)
  const range = periodMonthRange(periods)
  const { data: spend, error: spendError } = useQuery(
    ['project', orgId, project.id, 'monthly-spend', range?.from, range?.to],
    ({ signal }) => campaignsApi.monthlySpend(orgId, { ...range, project_id: project.id }, { signal }),
    { enabled: Boolean(orgId) && showSpend && Boolean(range) }
  )
  const spendMonths = spendByMonth(spend?.months)
  const showProfit = hasAccess(me, ACCESS.projectProfit)
  const { data: profit, error: profitError } = useQuery(
    ['project', orgId, project.id, 'profit', range?.from, range?.to],
    ({ signal }) => projectsApi.profit(orgId, project.id, range, { signal }),
    { enabled: Boolean(orgId) && showProfit && Boolean(range) }
  )
  const profitMonths = profitByMonth(profit?.months)
  const gaps = profitGaps(profit?.sources)
  // Targets from the contract ("12 posts a month"); without contract access the rules show as they are.
  const { data: inclusions = [] } = useQuery(
    ['project', orgId, project.id, 'inclusions', project.contract?.id],
    ({ signal }) => projectsApi.contractInclusions(orgId, project.contract.id, { signal }),
    { enabled: Boolean(orgId) && Boolean(project.contract?.id) && hasAccess(me, ACCESS.contracts) }
  )
  const cols = 4 + (showSpend ? 1 : 0) + (showProfit ? 1 : 0)

  return (
    <>
      <p className="muted small">Each month of this ongoing work: what its repeating tasks made, what was done, what was missed, and what was spent on ads.</p>
      <ErrorBanner error={error || spendError || profitError} onRetry={reload} />
      {showProfit && profit && (
        <p className="muted small">
          {gaps || `Profit is fees billed for the month (before tax) less its project costs, expenses and the ad spend we paid.`}
          {profit.fee_share != null && profit.fee_share < 1 && ` The contract's fees are shared equally by its ${profit.projects_on_contract} projects.`}
          {profit.other_currencies?.length > 0 && ` Amounts in ${profit.other_currencies.join(', ')} are left out.`}
        </p>
      )}
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Month</th>
              <th>Tasks</th>
              <th>Repeating work</th>
              {showSpend && <th>Ad spend</th>}
              {showProfit && <th>Billed and profit</th>}
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={cols} rows={3} />
            ) : periods.length === 0 ? (
              <tr><td colSpan={cols} className="center-note">No months yet. The first one opens when the project is active.</td></tr>
            ) : (
              periods.map((p) => (
                <tr key={p.id} style={{ cursor: 'default' }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.label}</div>
                    <div className="muted small">{formatDay(p.starts_on)} – {formatDay(p.ends_on)}</div>
                  </td>
                  <td>{periodLine(p)}</td>
                  <td><MonthWork period={p} inclusions={inclusions} /></td>
                  {showSpend && (
                    <td>
                      {(spendMonths[periodMonth(p)] ?? []).length === 0 ? <span className="muted">—</span> : spendMonths[periodMonth(p)].map((m) => (
                        <div key={`${m.currency}-${m.client_id ?? ""}`} className="small">
                          <div style={{ fontWeight: 600 }}>{formatMoney(m.spend, m.currency)}</div>
                          {m.spend_paid_by_agency > 0 && <div className="muted">Paid by us: {formatMoney(m.spend_paid_by_agency, m.currency)}</div>}
                          {m.spend_paid_by_client > 0 && <div className="muted">Paid by the customer: {formatMoney(m.spend_paid_by_client, m.currency)}</div>}
                        </div>
                      ))}
                    </td>
                  )}
                  {showProfit && <td><MonthMoney row={profitMonths[periodMonth(p)]} currency={profit?.currency} /></td>}
                  <td>{(() => { const st = periodStatusDisplay(p); return <StatusBadge status={st.tone} label={st.label} /> })()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}

// A month's repeating work, counted against what the contract includes each month.
function MonthWork({ period, inclusions }) {
  const { lines, alsoIncluded } = monthWork(period, inclusions)
  if (lines.length === 0 && alsoIncluded.length === 0) return <span className="muted">—</span>
  return (
    <>
      {lines.map((l) => (
        <div key={l.key} className="small" style={l.short ? { color: 'var(--danger)' } : undefined}>{l.text}</div>
      ))}
      {alsoIncluded.length > 0 && <div className="muted small">Also included: {alsoIncluded.join(', ')}</div>}
    </>
  )
}

// One month's billing and profit. A figure that couldn't be read is a dash, never zero.
function MonthMoney({ row, currency }) {
  if (!row) return <span className="muted">—</span>
  return (
    <div className="small">
      <div style={{ fontWeight: 600 }}>Billed: {formatMoney(row.revenue, currency)}</div>
      {row.drafted > 0 && <div className="muted">Drafts: {formatMoney(row.drafted, currency)}</div>}
      <div className="muted">Costs: {formatMoney(row.costs, currency)}</div>
      <div style={{ fontWeight: 600, color: row.profit < 0 ? 'var(--danger)' : undefined }}>
        Profit: {formatMoney(row.profit, currency)}{row.margin_pct != null && ` (${row.margin_pct}%)`}
      </div>
    </div>
  )
}
