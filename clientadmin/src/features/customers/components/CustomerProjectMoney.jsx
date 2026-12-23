import { Link } from 'react-router-dom'
import { customersApi } from '@/features/customers/api.js'
import { figure, leftOutName, problemLines, profitTone } from '@/features/delivery/money.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'

const NUM = { textAlign: 'right' }

function amountsLine(amounts = {}) {
  const parts = Object.entries(amounts).map(([currency, value]) => figure(value, currency))
  return parts.length ? parts.join(' + ') : '—'
}

// The customer's projects side by side, with the same figures as each project's Money tab. A total is added only when
// every project is fully known; otherwise it says which ones are left out and why.
export default function CustomerProjectMoney({ orgId, customerId }) {
  const { user: me } = useAuth()
  const { data, error, loading, refreshing, reload } = useQuery(
    ['customer', orgId, customerId, 'project-money'],
    ({ signal }) => customersApi.projectMoney(orgId, customerId, { signal }),
    { enabled: Boolean(orgId) }
  )
  const rows = data?.projects ?? []
  const unassigned = data?.unassigned_payments

  return (
    <>
      <p className="muted small">
        Each of this customer’s projects: income, GST, what was received, what is still due, costs and profit. Income,
        costs and profit are before GST; received and due include it.
      </p>
      {error?.status === 403 ? (
        <div className="panel center-note">You don’t have access to project money.</div>
      ) : (
        <ErrorBanner error={error} onRetry={reload} />
      )}
      {data?.truncated && <div className="alert warn">This customer has more than 200 projects. The newest 200 are shown.</div>}
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Project</th>
              <th style={NUM}>Income</th>
              <th style={NUM}>GST</th>
              <th style={NUM}>Received</th>
              <th style={NUM}>Still due</th>
              <th style={NUM}>Costs</th>
              <th style={NUM}>Profit</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={7} rows={3} />
            ) : rows.length === 0 && !error ? (
              <tr><td colSpan={7} className="center-note">This customer has no projects you can see.</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.project.id} style={{ cursor: 'default' }} title={problemLines(row).join(' ') || undefined}>
                  <td>
                    <Link to={`/projects/${row.project.id}?tab=money`}>{row.project.name}</Link>
                    <div className="muted small">
                      {row.project.code}{row.income_source === 'not_set' && ' · No price set'}
                      {problemLines(row).length > 0 && ' · Some figures are not known (see below)'}
                    </div>
                  </td>
                  <td style={NUM}>{figure(row.income, row.currency)}</td>
                  <td style={NUM}>{figure(row.gst, row.currency)}</td>
                  <td style={NUM}>{figure(row.received, row.currency)}</td>
                  <td style={NUM}>{figure(row.due, row.currency)}</td>
                  <td style={NUM}>{figure(row.costs.total, row.currency)}</td>
                  <td style={{ ...NUM, color: profitTone(row.profit) }}>{figure(row.profit, row.currency)}</td>
                </tr>
              ))
            )}
            {data?.total && (
              <tr style={{ cursor: 'default', fontWeight: 600 }}>
                <td>All projects</td>
                <td style={NUM}>{figure(data.total.income, data.total.currency)}</td>
                <td style={NUM}>{figure(data.total.gst, data.total.currency)}</td>
                <td style={NUM}>{figure(data.total.received, data.total.currency)}</td>
                <td style={NUM}>{figure(data.total.due, data.total.currency)}</td>
                <td style={NUM}>{figure(data.total.costs, data.total.currency)}</td>
                <td style={{ ...NUM, color: profitTone(data.total.profit) }}>{figure(data.total.profit, data.total.currency)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {data && !data.total && rows.length > 0 && (
        <div className="panel">
          <p className="small" style={{ marginTop: 0 }}>No total is shown, because not every project is fully known:</p>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {data.left_out.map((item) => (
              <li key={item.project_id}>
                {item.name || item.code ? (
                  <><Link to={`/projects/${item.project_id}?tab=money`}><strong>{leftOutName(item)}</strong></Link>: </>
                ) : null}
                {item.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {data && (
        <div className="panel">
          <h2 style={{ fontSize: 17, marginTop: 0 }}>Payments with no project</h2>
          {unassigned == null ? (
            <p className="small">Payments couldn’t be read just now. Try again shortly.</p>
          ) : unassigned.count === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>Every payment of this customer belongs to a project.</p>
          ) : (
            <p className="small" style={{ margin: 0 }}>
              {unassigned.count} payment{unassigned.count === 1 ? '' : 's'}, {amountsLine(unassigned.amounts)} with GST.{' '}
              {hasAccess(me, ACCESS.payments) && <Link to={`/payments?customer=${customerId}`}>Open the payments list</Link>}
            </p>
          )}
        </div>
      )}
    </>
  )
}
