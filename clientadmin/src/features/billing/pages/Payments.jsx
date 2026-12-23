import { useState } from 'react'
import RecordLink from '@/shared/components/RecordLink.jsx'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { paymentsApi } from '@/features/billing/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { formatMoney } from '@/features/customers/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate } from '@/shared/utils/format.js'
import { PAYMENT_METHODS, amountOf } from '@/features/billing/utils.js'
import ListFilters, { EMPTY_FILTERS, rangeDates } from '@/features/customers/components/ListFilters.jsx'

export default function Payments() {
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const [unallocatedOnly, setUnallocatedOnly] = useState(false)
  // A link from a customer's page opens the list already narrowed to that customer.
  const [params] = useSearchParams()
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS, customer: params.get('customer') || EMPTY_FILTERS.customer })
  const dates = rangeDates(filters.range, filters.from, filters.to)
  const paging = useNumberedPaging()
  const { page: pageNo, limit: pageLimit } = paging

  const { data, error, loading, refreshing, reload } = useQuery(
    ['payments', orgId, { pageNo, pageLimit, unallocatedOnly, q: filters.q, client: filters.customer, ...dates }],
    ({ signal }) =>
      paymentsApi.list(
        orgId,
        { limit: pageLimit, page: pageNo, unallocated: unallocatedOnly ? 'true' : '', q: filters.q, client_id: filters.customer, received_from: dates.from, received_to: dates.to },
        { signal },
      ),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const payments = data?.data ?? []

  function resetPaging() {
    paging.reset()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Payments</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Money received by {activeOrg ? `“${activeOrg.name}”` : 'this company'} and the invoices it settled.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={resetPaging} />
          {hasAccess(me, ACCESS.recordPayments) && <Link className="btn" to="/payments/new">+ Record payment</Link>}
        </div>
      </div>

      <div className="toolbar">
        <label className="inline-check">
          <input
            type="checkbox"
            checked={unallocatedOnly}
            onChange={(e) => {
              resetPaging()
              setUnallocatedOnly(e.target.checked)
            }}
          />
          Only with unallocated money
        </label>
      </div>

      <ListFilters orgId={orgId} dateLabel="Received" search="Search receipt, bank reference or customer" value={filters} onChange={(f) => { resetPaging(); setFilters(f) }} />
      <ErrorBanner error={error} onRetry={reload} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Receipt</th>
              <th>Customer</th>
              <th>Received</th>
              <th>Project</th>
              <th>Method</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th style={{ textAlign: 'right' }}>Unallocated</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={7} />
            ) : payments.length === 0 ? (
              <tr><td colSpan={7} className="center-note">{hasAccess(me, ACCESS.recordPayments) ? 'No payments found. Use “+ Record payment” when money comes in.' : 'No payments found.'}</td></tr>
            ) : (
              payments.map((p) => (
                <tr key={p.id} onClick={() => navigate(`/payments/${p.id}`)}>
                  <td className="mono">{p.code}</td>
                  <td><RecordLink kind="customer" id={p.client.id}>{p.client.name}</RecordLink></td>
                  <td>
                    {formatDate(p.received_on)}
                    {p.history_only && <div className="muted small">Before books start</div>}
                  </td>
                  <td>{p.work_unit_id ? <RecordLink kind="project" id={p.work_unit_id}>{p.project_name || 'Project'}</RecordLink> : <span className="muted">—</span>}</td>
                  <td>{PAYMENT_METHODS[p.method] || p.method}</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(p.amount)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {amountOf(p.unallocated_amount) > 0 ? formatMoney(p.unallocated_amount) : <span className="muted">—</span>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(data)} disabled={loading || refreshing} />
    </div>
  )
}
