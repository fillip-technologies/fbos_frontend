import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { vendorsApi } from '@/features/payables/api.js'
import VendorFormDialog from '@/features/payables/components/VendorFormDialog.jsx'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function Vendors() {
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

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Vendors</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            One list of every supplier and service provider, with balances owed and advances.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canWrite && <button className="btn" onClick={() => setCreating(true)}>+ New vendor</button>}
        </div>
      </div>

      <div className="panel">
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div className="row-actions">
            <SearchBox value={q} onChange={(v) => { setQ(v); paging.reset() }} placeholder="Search name, code, GSTIN…" />
            <select value={status} onChange={(e) => { setStatus(e.target.value); paging.reset() }}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="">All statuses</option>
            </select>
          </div>
        </div>

        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && !query.data ? (
          <TableSkeleton rows={6} cols={6} />
        ) : rows.length === 0 ? (
          <p className="muted">No vendors found.</p>
        ) : (
          <div className={query.refreshing ? 'is-refreshing' : ''}>
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Code</th>
                  <th>GSTIN</th>
                  <th>TDS</th>
                  <th style={{ textAlign: 'right' }}>Owed</th>
                  <th style={{ textAlign: 'right' }}>Advance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <Link to={`/vendors/${v.id}`}>{v.name}</Link>
                      {v.is_msme && <span className="badge" style={{ marginLeft: 6 }}>MSME</span>}
                    </td>
                    <td className="mono">{v.code}</td>
                    <td className="mono">{v.gstin || '—'}</td>
                    <td>{v.default_tds_section || '—'}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(v.balance_owed, 'INR')}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(v.advance_balance, 'INR')}</td>
                    <td><StatusBadge value={v.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager paging={paging} meta={query.data?.page} busy={query.refreshing} />
          </div>
        )}
      </div>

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
