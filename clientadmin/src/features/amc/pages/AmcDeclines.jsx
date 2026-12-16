import { useState } from 'react'
import { Link } from 'react-router-dom'
import { amcsApi } from '@/features/amc/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { customersApi } from '@/features/customers/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import { formatDate } from '@/shared/utils/format.js'

export default function AmcDeclines() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canReadCustomers = hasAccess(user, ACCESS.customers)
  const canManageAmcs = hasAccess(user, ACCESS.manageAmcs)
  const [clientId, setClientId] = useState('')
  const [cursor, setCursor] = useState(null)

  const { data: customers } = useLookup(
    ['customers', orgId, 'all'],
    ({ signal }) => customersApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadCustomers) },
  )

  const { data, error, loading, reload } = useQuery(
    ['amc-declines', orgId, clientId, cursor],
    ({ signal }) =>
      amcsApi.declines(
        orgId,
        {
          converted: 'false',
          limit: 25,
          cursor: cursor || undefined,
          client_id: clientId || undefined,
        },
        { signal },
      ),
    { enabled: Boolean(orgId) },
  )

  const rows = data?.data || []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Customers without AMC</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Customers who declined an optional AMC when onboarding a sale contract and can still add one later.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => setCursor(null)} />
          <Link className="btn secondary" to="/amc">All AMCs</Link>
        </div>
      </div>

      <ErrorBanner error={error} onRetry={reload} />

      {canReadCustomers && (
        <div className="toolbar">
          <select
            aria-label="Filter by customer"
            value={clientId}
            onChange={(e) => {
              setCursor(null)
              setClientId(e.target.value)
            }}
          >
            <option value="">All customers</option>
            {(customers ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Sale contract</th>
              <th>Offering / line</th>
              <th>Declined on</th>
              <th>Reason</th>
              {canManageAmcs && <th />}
            </tr>
          </thead>
          <tbody>
            {loading && !data ? (
              <TableSkeleton cols={canManageAmcs ? 6 : 5} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={canManageAmcs ? 6 : 5} className="center-note">
                  No unconverted AMC declines right now.
                </td>
              </tr>
            ) : (
              rows.map((d) => (
                <tr key={d.id} style={{ cursor: 'default' }}>
                  <td><Link to={`/customers/${d.client.id}`}>{d.client.name}</Link></td>
                  <td className="mono small">
                    {d.sale_contract_id ? (
                      <Link to={`/contracts/${d.sale_contract_id}`}>{d.sale_contract_no || d.sale_contract_id.slice(0, 8)}</Link>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <span className="muted small">Line {d.quotation_line_no}:</span> {d.offering.name}
                  </td>
                  <td className="small">{formatDate(d.declined_on)}</td>
                  <td className="small">{d.reason || <span className="muted">—</span>}</td>
                  {canManageAmcs && (
                    <td>
                      {d.sale_contract_id && (
                        <Link
                          className="btn secondary small"
                          to={`/contracts/${d.sale_contract_id}?addLine=${d.quotation_line_no}`}
                        >
                          Add AMC
                        </Link>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {(cursor || data?.page?.has_more) && (
        <div className="row-actions" style={{ marginTop: 12 }}>
          {cursor && (
            <button type="button" className="btn secondary small" onClick={() => setCursor(null)}>
              First page
            </button>
          )}
          {data?.page?.has_more && (
            <button type="button" className="btn secondary small" onClick={() => setCursor(data.page.next_cursor)}>
              Next page
            </button>
          )}
        </div>
      )}
    </div>
  )
}
