import { useState } from 'react'
import { Link } from 'react-router-dom'
import { money } from '@/features/finance/utils.js'
import { moneyApi } from '@/features/money/api.js'
import { visibleDashboardTiles } from '@/features/money/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'

function MoneyInOutBars({ tile }) {
  const months = tile.months ?? []
  const maxVal = Math.max(
    1,
    ...months.map((m) => Math.max(Number(m.money_in || 0), Number(m.money_out || 0))),
  )
  return (
    <div className="panel" style={{ gridColumn: '1 / -1' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Money in &amp; out (last 6 months)</h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            Posted cash and bank movements in {tile.currency}.
          </p>
        </div>
        <Link className="small" to="/banking?tab=transactions">Open banking</Link>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, months.length)}, 1fr)`, gap: 12, alignItems: 'end' }}>
        {months.map((m) => {
          const inPct = Math.max(2, Math.round((Number(m.money_in || 0) / maxVal) * 100))
          const outPct = Math.max(2, Math.round((Number(m.money_out || 0) / maxVal) * 100))
          return (
            <div key={m.month} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 96 }}>
                <div
                  title={`In: ${money(m.money_in, tile.currency)}`}
                  style={{ flex: 1, height: `${Number(m.money_in || 0) > 0 ? inPct : 2}%`, background: 'var(--ok, #16a34a)', borderRadius: 4 }}
                />
                <div
                  title={`Out: ${money(m.money_out, tile.currency)}`}
                  style={{ flex: 1, height: `${Number(m.money_out || 0) > 0 ? outPct : 2}%`, background: 'var(--danger, #dc2626)', borderRadius: 4 }}
                />
              </div>
              <div className="small mono" style={{ textAlign: 'center', fontWeight: 600 }}>{m.month}</div>
              <div className="small muted mono" style={{ textAlign: 'center', fontSize: 11 }}>
                +{money(m.money_in, tile.currency)} / -{money(m.money_out, tile.currency)}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function MoneyDashboard() {
  const { orgId } = useActiveOrg()
  const [asOf, setAsOf] = useState(todayIso())

  const dashQ = useQuery(
    ['money-dashboard', orgId, asOf],
    ({ signal }) => moneyApi.dashboard(orgId, asOf, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const data = dashQ.data
  const visible = new Set(visibleDashboardTiles(data))

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Money overview</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Cash, what customers owe you, what you owe vendors, profit, recurring revenue and transactions to review.
          </p>
        </div>
        <div className="row-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
          <OrgSwitcher />
          <label className="small muted" htmlFor="money-as-of">As of</label>
          <input id="money-as-of" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          <Link className="btn secondary" to="/money/reports">Reports</Link>
        </div>
      </div>

      <ErrorBanner error={dashQ.error} onRetry={dashQ.reload} />
      {dashQ.loading && !data ? <PanelSkeleton /> : data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          {visible.has('cash') && (
            <Link to="/banking" className="panel" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="muted small">Cash &amp; bank ({data.cash.currency})</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 700, margin: '6px 0 8px' }}>
                {money(data.cash.total, data.cash.currency)}
              </div>
              <div className="small muted">
                {data.cash.accounts.length === 0
                  ? 'No active bank or cash accounts yet.'
                  : `${data.cash.accounts.length} active account${data.cash.accounts.length === 1 ? '' : 's'}`}
              </div>
            </Link>
          )}

          {visible.has('receivables') && (
            <Link to="/invoices" className="panel" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="muted small">Owed to us ({data.receivables.currency})</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 700, margin: '6px 0 8px' }}>
                {money(data.receivables.outstanding, data.receivables.currency)}
              </div>
              <div className="small muted">
                Overdue: <span className="mono">{money(data.receivables.overdue, data.receivables.currency)}</span>
                {data.receivables.mixed_currencies ? ' · mixed currencies' : ''}
              </div>
              {data.receivables.top_customers.length > 0 && (
                <div className="small muted" style={{ marginTop: 6 }}>
                  Top: {data.receivables.top_customers.slice(0, 3).map((c) => c.name).join(', ')}
                </div>
              )}
            </Link>
          )}

          {visible.has('payables') && (
            <Link to="/pay-bills" className="panel" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="muted small">We owe ({data.payables.currency})</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 700, margin: '6px 0 8px' }}>
                {money(data.payables.outstanding, data.payables.currency)}
              </div>
              <div className="small muted">
                Overdue: <span className="mono">{money(data.payables.overdue, data.payables.currency)}</span>
                {' · '}Due in 7d: <span className="mono">{money(data.payables.due_in_7_days, data.payables.currency)}</span>
              </div>
              {data.payables.mixed_currencies && (
                <div className="small muted" style={{ marginTop: 4 }}>Open bills in other currencies are excluded.</div>
              )}
            </Link>
          )}

          {visible.has('profit') && (
            <Link to="/money/reports/profit-and-loss" className="panel" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="muted small">Net profit YTD ({data.profit.currency})</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 700, margin: '6px 0 8px' }}>
                {money(data.profit.ytd_net_profit, data.profit.currency)}
              </div>
              <div className="small muted">
                This month: <span className="mono">{money(data.profit.month_net_profit, data.profit.currency)}</span>
                {' · '}Since {data.profit.fiscal_year_start}
              </div>
            </Link>
          )}

          {visible.has('mrr') && (
            <Link to="/subscriptions/reports" className="panel" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="muted small">MRR ({data.mrr.currency})</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 700, margin: '6px 0 8px' }}>
                {money(data.mrr.mrr, data.mrr.currency)}
              </div>
              <div className="small muted">
                ARR: <span className="mono">{money(data.mrr.arr, data.mrr.currency)}</span>
                {' · '}{data.mrr.active_count} active
              </div>
            </Link>
          )}

          {visible.has('to_review') && (
            <Link to="/banking?tab=transactions" className="panel" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="muted small">Bank lines to review</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 700, margin: '6px 0 8px' }}>
                {data.to_review}
              </div>
              <div className="small muted">
                {data.to_review === 0 ? 'Everything imported is reviewed.' : 'Categorize or match imported transactions.'}
              </div>
            </Link>
          )}

          {visible.has('money_in_out') && <MoneyInOutBars tile={data.money_in_out} />}
        </div>
      )}
    </div>
  )
}
