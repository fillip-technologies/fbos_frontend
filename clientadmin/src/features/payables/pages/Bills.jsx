import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { billsApi } from '@/features/payables/api.js'
import { agingTotal, billStatusLabel } from '@/features/payables/payables.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'awaiting_approval', label: 'Waiting approval' },
  { key: 'open,partially_paid', label: 'Unpaid' },
  { key: 'paid', label: 'Paid' },
  { key: 'draft', label: 'Draft' },
  { key: 'void', label: 'Void' },
]

export default function Bills() {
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

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Bills</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Vendor invoices with GST input credit, reverse charge, TDS and approval before posting.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canPay && <Link className="btn secondary" to="/pay-bills">Pay bills</Link>}
          {canWrite && <Link className="btn" to="/bills/new">+ New bill</Link>}
        </div>
      </div>

      {buckets.length > 0 && (
        <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12 }}>
          <div>
            <div className="muted small">Total owed</div>
            <div className="mono" style={{ fontSize: 18, fontWeight: 600 }}>{money(agingTotal(buckets), 'INR')}</div>
          </div>
          {buckets.map((b) => (
            <div key={b.label}>
              <div className="muted small">{b.label} ({b.count})</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 500 }}>{money(b.amount, 'INR')}</div>
            </div>
          ))}
        </div>
      )}

      <div className="panel">
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div className="tabs" role="tablist">
            {STATUS_TABS.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={status === t.key}
                className={status === t.key ? 'tab active' : 'tab'}
                onClick={() => { setStatus(t.key); paging.reset() }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <SearchBox value={q} onChange={(v) => { setQ(v); paging.reset() }} placeholder="Bill or invoice no…" />
        </div>

        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && !query.data ? (
          <TableSkeleton rows={6} cols={6} />
        ) : rows.length === 0 ? (
          <p className="muted">No bills match these filters.</p>
        ) : (
          <div className={query.refreshing ? 'is-refreshing' : ''}>
            <table className="table">
              <thead>
                <tr>
                  <th>Bill</th>
                  <th>Vendor</th>
                  <th>Date</th>
                  <th>Due</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Net payable</th>
                  <th style={{ textAlign: 'right' }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <Link to={`/bills/${b.id}`} className="mono">{b.bill_no}</Link>
                      {b.vendor_invoice_no && <div className="muted small mono">{b.vendor_invoice_no}</div>}
                    </td>
                    <td>
                      {b.vendor ? <Link to={`/vendors/${b.vendor.id}`}>{b.vendor.name}</Link> : '—'}
                      {b.msme_warning && <span className="badge" style={{ marginLeft: 6 }} title="MSME due date exceeds 45 days">MSME &gt;45d</span>}
                    </td>
                    <td>{b.bill_date}</td>
                    <td>{b.due_date}</td>
                    <td><StatusBadge value={b.status} label={billStatusLabel(b.status)} /></td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(b.net_payable, b.currency)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(b.balance_due, b.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager paging={paging} meta={query.data?.page} busy={query.refreshing} />
          </div>
        )}
      </div>
    </div>
  )
}
