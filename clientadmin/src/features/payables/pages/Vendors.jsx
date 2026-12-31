import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { vendorsApi } from '@/features/payables/api.js'
import VendorFormDialog from '@/features/payables/components/VendorFormDialog.jsx'
import { tdsSectionLabel } from '@/features/payables/payables.js'
import '@/features/payables/payables.css'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function Vendors() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageVendors)
  const paging = useNumberedPaging()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('active')
  const [creating, setCreating] = useState(false)

  const params = {
    page: paging.page,
    limit: paging.limit,
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(status ? { status } : {}),
  }
  const query = useQuery(
    ['vendors', orgId, params],
    ({ signal }) => vendorsApi.list(orgId, params, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = query.data?.data ?? []
  const filtered = Boolean(q.trim() || status !== 'active')

  function handleRowClick(e, vendorId) {
    if (e.target.closest('a, button')) return
    navigate(`/vendors/${vendorId}`)
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Vendors</h1>
          <p className="muted small pb-sub">
            One list of every supplier and service provider, with balances owed and advances.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => paging.reset()} />
          {canWrite && <button type="button" className="btn" onClick={() => setCreating(true)}>+ New vendor</button>}
        </div>
      </div>

      <div className="toolbar list-filters">
        <SearchBox value={q} onChange={(v) => { setQ(v); paging.reset() }} placeholder="Search name, code, GSTIN…" />
        <select aria-label="Vendor status" value={status} onChange={(e) => { setStatus(e.target.value); paging.reset() }}>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="">All statuses</option>
        </select>
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />

      <div className={`panel pb-table-panel${query.refreshing ? ' is-refreshing' : ''}`}>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Code</th>
              <th>Note</th>
              <th>TDS</th>
              <th className="pb-num">Owed</th>
              <th className="pb-num">Advance</th>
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
                    ? 'No vendors match these filters.'
                    : canWrite
                      ? 'No vendors yet. Use “+ New vendor” to add a supplier or service provider.'
                      : 'No vendors found.'}
                </td>
              </tr>
            ) : (
              rows.map((v) => (
                <tr key={v.id} onClick={(e) => handleRowClick(e, v.id)}>
                  <td>
                    <Link to={`/vendors/${v.id}`}>{v.name}</Link>
                    {v.is_msme && <span className="badge pb-badge-gap">MSME</span>}
                  </td>
                  <td className="mono pb-nowrap">{v.code}</td>
                  <td><div className="pb-note" title={v.notes || undefined}>{v.notes || '—'}</div></td>
                  <td>{v.default_tds_section ? tdsSectionLabel(v.default_tds_section) : '—'}</td>
                  <td className="mono pb-num">{money(v.balance_owed, 'INR')}</td>
                  <td className="mono pb-num">{money(v.advance_balance, 'INR')}</td>
                  <td><StatusBadge status={v.status} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(query.data)} disabled={query.loading || query.refreshing} />

      {creating && (
        <VendorFormDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            invalidate(['vendors', orgId])
          }}
        />
      )}
    </div>
  )
}
