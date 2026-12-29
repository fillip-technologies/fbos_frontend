import { useState } from 'react'
import { Link } from 'react-router-dom'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import '@/features/payables/payables.css'
import { subscriptionsApi } from '@/features/recurring/api.js'
import { monthLabel, periodLabel, renewalBadge, renewalBadgeClass, sourceLabel } from '@/features/recurring/rules.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate } from '@/shared/utils/format.js'

function defaultWindow() {
  const now = new Date()
  const to = now.toISOString().slice(0, 10)
  const fromDate = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 5, 1))
  return { from: fromDate.toISOString().slice(0, 10), to }
}

const MARGIN_GROUPS = [
  ['subscription', 'Subscription'],
  ['customer', 'Customer'],
  ['offering', 'Offering'],
]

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
          <p className="muted small pb-sub">
            Monthly recurring revenue movement, upcoming renewals across contracts and bills, and margin by subscription.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          <Link className="btn secondary" to="/subscriptions">Subscriptions</Link>
        </div>
      </div>

      <div className="toolbar list-filters">
        <label className="pb-date-filter" htmlFor="mrr-from">
          <span>From</span>
          <input id="mrr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="pb-date-filter" htmlFor="mrr-to">
          <span>To</span>
          <input id="mrr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      <ErrorBanner error={mrrQ.error} onRetry={mrrQ.reload} />
      {mrrQ.loading && !mrr ? <PanelSkeleton /> : mrr && (
        <>
          <div className="panel pb-summary" aria-label="Recurring revenue summary">
            <div className="pb-summary-total">
              <div className="muted small">MRR ({mrr.currency})</div>
              <div className="mono pb-summary-value">{money(mrr.mrr, mrr.currency)}</div>
            </div>
            <div className="pb-summary-buckets">
              <div>
                <div className="muted small">ARR ({mrr.currency})</div>
                <div className="mono pb-summary-bucket-val">{money(mrr.arr, mrr.currency)}</div>
              </div>
              <div>
                <div className="muted small">Active subscriptions</div>
                <div className="mono pb-summary-bucket-val">{mrr.active_count}</div>
              </div>
              {mrr.other_currencies?.map((oc) => (
                <div key={oc.currency}>
                  <div className="muted small">{oc.currency} (not converted · {oc.active_count} active)</div>
                  <div className="mono pb-summary-bucket-val">{money(oc.mrr, oc.currency)} / mo</div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel pb-table-panel pb-panel-mb">
            <div className="pb-card-head">
              <h2>Monthly movement</h2>
            </div>
            {(mrr.months ?? []).length === 0 ? (
              <p className="muted small pb-empty-pad">No movement in this window.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th className="pb-num">New</th>
                    <th className="pb-num">Expansion</th>
                    <th className="pb-num">Contraction</th>
                    <th className="pb-num">Churn</th>
                    <th className="pb-num">Closing MRR</th>
                  </tr>
                </thead>
                <tbody>
                  {(mrr.months ?? []).map((m) => (
                    <tr key={m.month}>
                      <td className="pb-nowrap">{monthLabel(m.month)}</td>
                      <td className="mono pb-num">{money(m.new, mrr.currency)}</td>
                      <td className="mono pb-num">{money(m.expansion, mrr.currency)}</td>
                      <td className="mono pb-num">{money(m.contraction, mrr.currency)}</td>
                      <td className="mono pb-num">{money(m.churn, mrr.currency)}</td>
                      <td className="mono pb-num"><strong>{money(m.mrr, mrr.currency)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      <div className="panel pb-table-panel pb-panel-mb">
        <div className="pb-card-head">
          <h2>Upcoming renewals &amp; bills</h2>
          <select value={within} onChange={(e) => setWithin(Number(e.target.value))} aria-label="Renewal window">
            <option value={30}>Next 30 days</option>
            <option value={60}>Next 60 days</option>
            <option value={90}>Next 90 days</option>
            <option value={180}>Next 180 days</option>
          </select>
        </div>
        <ErrorBanner error={renewalsQ.error} onRetry={renewalsQ.reload} />
        {renewals.length === 0 ? (
          <p className="muted small pb-empty-pad">Nothing coming up in the next {within} days.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Item</th>
                <th>Kind</th>
                <th>Party</th>
                <th>Period</th>
              </tr>
            </thead>
            <tbody>
              {renewals.map((r) => {
                const rawBadge = renewalBadge(r.date)
                const badge = rawBadge && rawBadge.days <= 30 ? rawBadge : null
                return (
                  <tr key={`${r.kind}-${r.id}`}>
                    <td className="pb-nowrap">
                      {formatDate(r.date)}
                      {badge && (
                        <> <span className={`badge ${renewalBadgeClass(badge.tone)}`}>{badge.label}</span></>
                      )}
                    </td>
                    <td>
                      {r.kind === 'subscription' ? (
                        <Link to={`/subscriptions/${r.id}`}>{r.name}</Link>
                      ) : (
                        <Link to={`/recurring-bills/${r.id}/edit`}>{r.name}</Link>
                      )}
                    </td>
                    <td>{r.kind === 'recurring_bill' ? 'Recurring bill' : sourceLabel(r.source)}</td>
                    <td>{r.party_name || '—'}</td>
                    <td>{periodLabel(r.period)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="version-tabs">
        {MARGIN_GROUPS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`version-tab${group === k ? ' active' : ''}`}
            onClick={() => setGroup(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="panel pb-table-panel">
        <div className="pb-card-head">
          <h2>Margin</h2>
        </div>
        <ErrorBanner error={marginQ.error} onRetry={marginQ.reload} />
        {margin && !margin.has_ledger_access && (
          <p className="muted small pb-table-note">Showing expected monthly figures only (posted margin requires ledger read access).</p>
        )}
        {margin?.rows?.length ? (
          <table>
            <thead>
              <tr>
                <th>{group === 'customer' ? 'Customer' : group === 'offering' ? 'Offering' : 'Subscription'}</th>
                <th className="pb-num">Expected rev / mo</th>
                <th className="pb-num">Expected cost / mo</th>
                {margin.has_ledger_access && (
                  <>
                    <th className="pb-num">Posted income</th>
                    <th className="pb-num">Posted expense</th>
                    <th className="pb-num">Margin</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {margin.rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.label}</td>
                  <td className="mono pb-num">{money(row.expected_revenue_monthly, row.currency)}</td>
                  <td className="mono pb-num">{money(row.expected_cost_monthly, row.currency)}</td>
                  {margin.has_ledger_access && (
                    <>
                      <td className="mono pb-num">{money(row.income ?? 0, row.currency)}</td>
                      <td className="mono pb-num">{money(row.expense ?? 0, row.currency)}</td>
                      <td className="mono pb-num"><strong>{money(row.margin ?? 0, row.currency)}</strong></td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted small pb-empty-pad">No margin rows for this window.</p>
        )}
      </div>
    </div>
  )
}
