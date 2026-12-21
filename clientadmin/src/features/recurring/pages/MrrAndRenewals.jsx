import { useState } from 'react'
import { Link } from 'react-router-dom'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { subscriptionsApi } from '@/features/recurring/api.js'
import { periodLabel, renewalBadge, sourceLabel } from '@/features/recurring/rules.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

function defaultWindow() {
  const now = new Date()
  const to = now.toISOString().slice(0, 10)
  const fromDate = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 5, 1))
  return { from: fromDate.toISOString().slice(0, 10), to }
}

export default function MrrAndRenewals() {
  const { orgId } = useActiveOrg()
  const initial = defaultWindow()
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [within, setWithin] = useState(90)
  const [group, setGroup] = useState('subscription')

  const mrrQ = useQuery(
    ['subscriptions-mrr', orgId, from, to],
    ({ signal }) => subscriptionsApi.mrr(orgId, { from, to }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const renewalsQ = useQuery(
    ['subscriptions-renewals', orgId, within],
    ({ signal }) => subscriptionsApi.renewals(orgId, within, { signal }),
    { enabled: Boolean(orgId) },
  )
  const marginQ = useQuery(
    ['subscriptions-margin', orgId, from, to, group],
    ({ signal }) => subscriptionsApi.margin(orgId, { from, to, group }, { signal }),
    { enabled: Boolean(orgId) },
  )

  const mrr = mrrQ.data
  const renewals = renewalsQ.data?.items ?? []
  const margin = marginQ.data

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>MRR &amp; renewals</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Monthly recurring revenue movement, upcoming renewals across contracts and bills, and margin by subscription.
          </p>
        </div>
        <div className="row-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
          <OrgSwitcher />
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          <Link className="btn secondary" to="/subscriptions">Subscriptions</Link>
        </div>
      </div>

      <ErrorBanner error={mrrQ.error} onRetry={mrrQ.reload} />
      {mrrQ.loading && !mrr ? <PanelSkeleton /> : mrr && (
        <>
          <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 16 }}>
            <div>
              <div className="muted small">MRR ({mrr.currency})</div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>{money(mrr.mrr, mrr.currency)}</div>
            </div>
            <div>
              <div className="muted small">ARR ({mrr.currency})</div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>{money(mrr.arr, mrr.currency)}</div>
            </div>
            <div>
              <div className="muted small">Active subscriptions</div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>{mrr.active_count}</div>
            </div>
            {mrr.other_currencies?.map((oc) => (
              <div key={oc.currency}>
                <div className="muted small">{oc.currency} (not converted)</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 500 }}>{money(oc.mrr, oc.currency)} / mo</div>
                <div className="muted small">{oc.active_count} active</div>
              </div>
            ))}
          </div>

          <div className="panel" style={{ marginTop: 16 }}>
            <h3>Monthly movement</h3>
            <table className="data-table">
              <thead>
                <tr><th>Month</th><th>New</th><th>Expansion</th><th>Contraction</th><th>Churn</th><th>Closing MRR</th></tr>
              </thead>
              <tbody>
                {(mrr.months ?? []).map((m) => (
                  <tr key={m.month}>
                    <td className="mono">{m.month}</td>
                    <td className="mono">{money(m.new, mrr.currency)}</td>
                    <td className="mono">{money(m.expansion, mrr.currency)}</td>
                    <td className="mono">{money(m.contraction, mrr.currency)}</td>
                    <td className="mono">{money(m.churn, mrr.currency)}</td>
                    <td className="mono" style={{ fontWeight: 600 }}>{money(m.mrr, mrr.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Upcoming renewals &amp; bills</h3>
          <select value={within} onChange={(e) => setWithin(Number(e.target.value))} aria-label="Window">
            <option value={30}>Next 30 days</option>
            <option value={60}>Next 60 days</option>
            <option value={90}>Next 90 days</option>
            <option value={180}>Next 180 days</option>
          </select>
        </div>
        <ErrorBanner error={renewalsQ.error} onRetry={renewalsQ.reload} />
        {renewals.length === 0 ? <p className="muted small">Nothing coming up in the next {within} days.</p> : (
          <table className="data-table">
            <thead><tr><th>Date</th><th>Item</th><th>Kind</th><th>Party</th><th>Period</th></tr></thead>
            <tbody>
              {renewals.map((r) => {
                const badge = renewalBadge(r.date)
                return (
                  <tr key={`${r.kind}-${r.id}`}>
                    <td className="mono small">
                      {r.date} {badge && <span className={`badge ${badge.tone}`}>{badge.label}</span>}
                    </td>
                    <td>
                      {r.kind === 'subscription' ? (
                        <Link to={`/subscriptions/${r.id}`}>{r.name}</Link>
                      ) : (
                        <Link to={`/recurring-bills/${r.id}/edit`}>{r.name}</Link>
                      )}
                    </td>
                    <td><span className="badge muted">{r.kind === 'recurring_bill' ? 'Recurring bill' : sourceLabel(r.source)}</span></td>
                    <td>{r.party_name || '—'}</td>
                    <td className="small">{periodLabel(r.period)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Margin</h3>
          <div className="tabs" role="tablist">
            {[['subscription', 'Subscription'], ['customer', 'Customer'], ['offering', 'Offering']].map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={group === k}
                className={`tab${group === k ? ' active' : ''}`}
                onClick={() => setGroup(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <ErrorBanner error={marginQ.error} onRetry={marginQ.reload} />
        {margin && !margin.has_ledger_access && (
          <p className="muted small">Showing expected monthly figures only (posted margin requires ledger read access).</p>
        )}
        {margin?.rows?.length ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>{group === 'customer' ? 'Customer' : group === 'offering' ? 'Offering' : 'Subscription'}</th>
                <th>Expected rev / mo</th>
                <th>Expected cost / mo</th>
                {margin.has_ledger_access && (
                  <><th>Posted income</th><th>Posted expense</th><th>Margin</th></>
                )}
              </tr>
            </thead>
            <tbody>
              {margin.rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.label}</td>
                  <td className="mono">{money(row.expected_revenue_monthly, row.currency)}</td>
                  <td className="mono">{money(row.expected_cost_monthly, row.currency)}</td>
                  {margin.has_ledger_access && (
                    <>
                      <td className="mono">{money(row.income ?? 0, row.currency)}</td>
                      <td className="mono">{money(row.expense ?? 0, row.currency)}</td>
                      <td className="mono" style={{ fontWeight: 600 }}>{money(row.margin ?? 0, row.currency)}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted small">No margin rows for this window.</p>
        )}
      </div>
    </div>
  )
}
