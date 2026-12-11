import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { purchaseOrdersApi } from '@/features/inventory/api.js'
import { PO_STATUS_LABELS, formatMoneyValue, poTone } from '@/features/inventory/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDay as formatDate } from '@/features/inventory/utils.js'

export default function PurchaseOrders() {
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const [status, setStatus] = useState('')
  const paging = useCursorPaging()
  const { data, error, loading, refreshing, reload } = useQuery(
    ['purchase-orders', orgId, { status, cursor: paging.cursor, limit: paging.limit }],
    ({ signal }) => purchaseOrdersApi.list(orgId, { limit: paging.limit, cursor: paging.cursor, status }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const rows = data?.data ?? []
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Purchase orders</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>Orders to vendors. Devices are registered when their goods arrive.</p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => paging.reset()} />
          {hasAccess(me, ACCESS.deviceCatalog) && (
            <MoreMenu>
              <Link className="more-menu-item" to="/inventory/catalog">Models &amp; vendors</Link>
            </MoreMenu>
          )}
          {hasAccess(me, ACCESS.managePurchaseOrders) && <Link className="btn" to="/inventory/purchase-orders/new">+ New order</Link>}
        </div>
      </div>
      <div className="toolbar">
        <select value={status} onChange={(e) => { paging.reset(); setStatus(e.target.value) }}>
          <option value="">Any status</option>
          {Object.entries(PO_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Order</th><th>Vendor</th><th>Lines</th><th>Total</th><th>Status</th><th>Ordered</th></tr></thead>
          <tbody>
            {loading ? <TableSkeleton cols={6} /> : rows.length === 0 ? (
              <tr><td colSpan={6} className="center-note">No purchase orders yet.</td></tr>
            ) : rows.map((po) => (
              <tr key={po.id} onClick={() => navigate(`/inventory/purchase-orders/${po.id}`)}>
                <td className="mono">{po.po_number}</td>
                <td>{po.vendor.name}</td>
                <td>{po.items.reduce((n, i) => n + i.quantity_ordered, 0)} units · {po.items.length} line(s)</td>
                <td>{formatMoneyValue(po.total_amount) ?? <span className="muted">—</span>}</td>
                <td><StatusBadge status={poTone(po.status)} label={PO_STATUS_LABELS[po.status]} /></td>
                <td className="muted small">{formatDate(po.order_date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(data)} disabled={loading || refreshing} />
    </div>
  )
}
