import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { formatMoney } from '@/features/marketing/campaigns.js'
import { retainersApi } from '@/features/sales/api.js'
import { MOVEMENT_LABELS, billingState, deliveryLine, monthLabel, monthOf, mrrMoves, shiftMonth } from '@/features/sales/retainers.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { searchRows } from '@/shared/utils/search.js'

const MOVEMENT_TONES = { new: 'active', more: 'active', lost: 'closed', less: 'on_hold' }

// Running retainer customers in one place: each ongoing contract's monthly fee, how this month's work
// is going, whether the month is billed and paid, and (for those allowed) the month's profit.
export default function Retainers() {
  const { orgId, activeOrg } = useActiveOrg()
  const [month, setMonth] = useState(() => monthOf())
  const { data, error, loading, refreshing, reload } = useQuery(
    ['retainers-screen', orgId, month],
    ({ signal }) => retainersApi.screen(orgId, { month }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const [q, setQ] = useState('')
  const allRows = data?.rows ?? []
  const rows = searchRows(allRows, q, (r) => [r.client?.name, r.contract_no, ...(r.projects ?? []).map((p) => p.name)])
  const currency = data?.currency ?? 'INR'
  const money = (n) => formatMoney(n, currency)
  const showProfit = data?.sources?.profit && data.sources.profit !== 'no_access'
  const cols = showProfit ? 5 : 4
  const summary = data?.summary

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Recurring revenue</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Customers on an ongoing monthly fee in {activeOrg ? `“${activeOrg.name}”` : 'this company'}: their fee, this month's work, billing and profit.
          </p>
        </div>
        <OrgSwitcher />
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <button type="button" className="btn secondary" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Month before">‹</button>
        <strong style={{ minWidth: 140, textAlign: 'center' }}>{monthLabel(month)}</strong>
        <button type="button" className="btn secondary" onClick={() => setMonth((m) => shiftMonth(m, 1))} aria-label="Month after">›</button>
        {month !== monthOf() && <button type="button" className="btn secondary small-btn" onClick={() => setMonth(monthOf())}>This month</button>}
        <span style={{ flex: 1 }} />
        <SearchBox value={q} placeholder="Search customer, contract or project" minWidth={260} immediate onChange={setQ} />
      </div>

      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 12 }}>
          <div className="panel">
            <div className="muted small">Monthly recurring revenue</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{money(summary.mrr)}</div>
            <div className="muted small">Month before: {money(summary.mrr_previous)}</div>
            <div style={{ marginTop: 6 }}>
              <Link className="small" to="/subscriptions/reports">See all recurring revenue</Link>
            </div>
          </div>
          <div className="panel">
            <div className="muted small">Ongoing customers</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{summary.active}</div>
            <div className="muted small">{summary.new.count} new · {summary.lost.count} ended</div>
          </div>
          <div className="panel">
            <div className="muted small">How MRR moved</div>
            <div style={{ fontWeight: 600, marginTop: 6 }}>{mrrMoves(summary, money)}</div>
          </div>
        </div>
      )}
      {data?.mixed_currencies && <div className="alert warn">Some recurring contracts are in another currency; the totals count {currency} only.</div>}
      {data?.sources?.delivery && data.sources.delivery !== 'ok' && (
        <div className="alert warn">This month's work can't be shown right now{showProfit ? ', so neither can profit' : ''}.</div>
      )}
      {data?.sources?.profit === 'unavailable' && data?.sources?.delivery === 'ok' && (
        <div className="alert warn">Some costs can't be read right now, so profit isn't shown.</div>
      )}

      <ErrorBanner error={error} onRetry={reload} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Monthly fee</th>
              <th>This month's work</th>
              <th>Billing</th>
              {showProfit && <th>Profit</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={cols} rows={4} />
            ) : q && rows.length === 0 ? (
              <tr><td colSpan={cols} className="center-note">No recurring customers match “{q}”.</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={cols} className="center-note">No ongoing fees ran in {monthLabel(month)}. A contract with a monthly fee shows here once it is active.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.contract_id} style={{ cursor: 'default' }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      {r.client?.id ? <Link to={`/customers/${r.client.id}`}>{r.client.name || 'Customer'}</Link> : r.client?.name}
                    </div>
                    <div className="muted small"><Link to={`/contracts/${r.contract_id}`}>{r.contract_no}</Link>{r.end_date && ` · ends ${r.end_date}`}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{money(r.monthly_fee)}</div>
                    {r.monthly_fee !== r.monthly_fee_before && <div className="muted small">was {money(r.monthly_fee_before)}</div>}
                    {MOVEMENT_LABELS[r.movement] && <StatusBadge status={MOVEMENT_TONES[r.movement]} label={MOVEMENT_LABELS[r.movement]} />}
                    {r.fees.some((f) => f.fee_type !== 'fixed') && <div className="muted small">Plus fees on ad spend</div>}
                  </td>
                  <td>
                    {r.projects.length === 0 ? <span className="muted">No ongoing project</span> : r.projects.map((p) => (
                      <div key={p.work_unit_id} className="small">
                        <Link to={`/projects/${p.work_unit_id}`}>{p.name}</Link>
                        <div className="muted">{deliveryLine(p.tasks) || 'Month not started'}</div>
                      </div>
                    ))}
                  </td>
                  <td className="small">
                    <div>{billingState(r.billing, money)}</div>
                    {(r.billing.fees_billed + r.billing.spend_rebilled) > 0 && <div className="muted">{money(r.billing.fees_billed + r.billing.spend_rebilled)} before tax</div>}
                  </td>
                  {showProfit && (
                    <td className="small">
                      <div style={{ fontWeight: 600, color: r.profit < 0 ? 'var(--danger)' : undefined }}>
                        {money(r.profit)}{r.margin_pct != null && ` (${r.margin_pct}%)`}
                      </div>
                      {r.costs != null && <div className="muted">Costs {money(r.costs)}</div>}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
