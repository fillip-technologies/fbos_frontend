import { Link } from 'react-router-dom'
import { money } from '@/features/finance/utils.js'
import { subscriptionsApi } from '@/features/recurring/api.js'
import { billingLabel, periodLabel, renewalBadge, sourceLabel } from '@/features/recurring/rules.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

// Subscriptions billed or tracked for one customer (served from Money).
export default function CustomerServices({ orgId, customerId, canManage }) {
  const paging = useNumberedPaging(25)
  const query = useQuery(
    ['subscriptions', orgId, { customer_id: customerId, page: paging.page, limit: paging.limit }],
    ({ signal }) => subscriptionsApi.list(orgId, { customer_id: customerId, page: paging.page, limit: paging.limit }, { signal }),
    { enabled: Boolean(orgId && customerId), keepPrevious: true },
  )
  const rows = query.data?.data ?? []

  return (
    <div>
      <div className="section-head">
        <p className="muted small" style={{ margin: 0 }}>
          Retainers, AMCs, hosting, domains and other recurring subscriptions for this customer.
        </p>
        {canManage && (
          <Link className="btn" to="/subscriptions/new">+ Add subscription</Link>
        )}
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />
      {query.loading && !rows.length ? (
        <TableSkeleton rows={4} cols={6} />
      ) : rows.length === 0 ? (
        <p className="muted small" style={{ padding: '16px 0' }}>No subscriptions yet for this customer.</p>
      ) : (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Source</th>
                <th>Billing</th>
                <th>Period</th>
                <th>MRR</th>
                <th>Renewal</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const badge = renewalBadge(s.renewal_date || s.end_date)
                return (
                  <tr key={s.id}>
                    <td>
                      <Link to={`/subscriptions/${s.id}`} style={{ fontWeight: 500 }}>{s.name}</Link>
                      {s.category && <div className="muted small">{s.category}</div>}
                    </td>
                    <td><span className="badge muted">{sourceLabel(s.source)}</span></td>
                    <td className="small">{billingLabel(s.billing)}</td>
                    <td className="small">{periodLabel(s.period)}</td>
                    <td className="mono">{s.billing === 'none' ? '—' : money(s.monthly_value, s.currency)}</td>
                    <td>
                      {s.renewal_date || s.end_date ? (
                        <span className="mono small">
                          {s.renewal_date || s.end_date} {badge && <span className={`badge ${badge.tone}`}>{badge.label}</span>}
                        </span>
                      ) : '—'}
                    </td>
                    <td><StatusBadge status={s.status} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager {...paging.pagerProps(query.data)} disabled={query.loading} />
    </div>
  )
}
