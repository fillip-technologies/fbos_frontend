import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { billsApi } from '@/features/payables/api.js'
import { agingTotal, billStatusLabel } from '@/features/payables/payables.js'
import '@/features/payables/payables.css'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'awaiting_approval', label: 'Waiting approval' },
  { key: 'open,partially_paid', label: 'Unpaid' },
  { key: 'paid', label: 'Paid' },
  { key: 'draft', label: 'Draft' },
  { key: 'void', label: 'Void' },
]

export default function Bills() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageBills)
  const canPay = hasAccess(user, ACCESS.payBills)
  const paging = useNumberedPaging()
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')

  const params = {
    page: paging.page,
    limit: paging.limit,
    ...(status ? { status } : {}),
    ...(q.trim() ? { q: q.trim() } : {}),
  }
  const query = useQuery(
    ['bills', orgId, params],
    ({ signal }) => billsApi.list(orgId, params, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const agingQ = useQuery(
    ['bills-aging', orgId],
    ({ signal }) => billsApi.aging(orgId, undefined, { signal }),
    { enabled: Boolean(orgId) },
  )
  const rows = query.data?.data ?? []
  const buckets = agingQ.data ?? []
  const filtered = Boolean(status || q.trim())

  function handleRowClick(e, billId) {
    if (e.target.closest('a, button')) return
    navigate(`/bills/${billId}`)
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Bills</h1>
          <p className="muted small pb-sub">
            Vendor invoices with GST input credit, reverse charge, TDS and approval before posting.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => paging.reset()} />
          {canPay && <Link className="btn secondary" to="/pay-bills">Pay bills</Link>}
          {canWrite && <Link className="btn" to="/bills/new">+ New bill</Link>}
        </div>
      </div>

      {buckets.length > 0 && (
        <div className="panel pb-summary" aria-label="Payables ageing">
          <div className="pb-summary-total">
            <div className="muted small">Total owed</div>
            <div className="mono pb-summary-value">{money(agingTotal(buckets), 'INR')}</div>
          </div>
          <div className="pb-summary-buckets">
            {buckets.map((b) => (
              <div key={b.label}>
                <div className="muted small">{b.label} ({b.count})</div>
                <div className="mono pb-summary-bucket-val">{money(b.amount, 'INR')}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="version-tabs">
        {STATUS_TABS.map((t) => (
          <button
            key={t.key || 'all'}
            type="button"
            className={`version-tab${status === t.key ? ' active' : ''}`}
            onClick={() => { setStatus(t.key); paging.reset() }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="toolbar list-filters">
        <SearchBox value={q} onChange={(v) => { setQ(v); paging.reset() }} placeholder="Search bill or vendor invoice no…" />
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />

      <div className={`panel pb-table-panel${query.refreshing ? ' is-refreshing' : ''}`}>
        <table>
          <thead>
            <tr>
              <th>Bill</th>
              <th>Vendor</th>
              <th>Date</th>
              <th>Due</th>
              <th className="pb-num">Net payable</th>
              <th className="pb-num">Balance</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={7} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="center-note">
                  {filtered
                    ? 'No bills match these filters.'
                    : canWrite
                      ? 'No bills yet. Use “+ New bill” to record a vendor invoice.'
                      : 'No bills recorded yet.'}
                </td>
              </tr>
            ) : (
              rows.map((b) => (
                <tr key={b.id} onClick={(e) => handleRowClick(e, b.id)}>
                  <td>
                    <Link to={`/bills/${b.id}`} className="mono">{b.bill_no}</Link>
                    {b.vendor_invoice_no && <div className="muted small mono">{b.vendor_invoice_no}</div>}
                  </td>
                  <td>
                    {b.vendor ? <Link to={`/vendors/${b.vendor.id}`}>{b.vendor.name}</Link> : '—'}
                    {b.msme_warning && (
                      <span className="badge amber pb-badge-gap" title="MSME due date exceeds 45 days">
                        MSME &gt;45d
                      </span>
                    )}
                  </td>
                  <td className="pb-nowrap">{formatDate(b.bill_date)}</td>
                  <td className="pb-nowrap">{formatDate(b.due_date)}</td>
                  <td className="mono pb-num">{money(b.net_payable, b.currency)}</td>
                  <td className="mono pb-num">{money(b.balance_due, b.currency)}</td>
                  <td><StatusBadge status={b.status} label={billStatusLabel(b.status)} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(query.data)} disabled={query.loading || query.refreshing} />
    </div>
  )
}
