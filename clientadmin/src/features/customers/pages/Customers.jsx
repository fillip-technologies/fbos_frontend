import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { customersApi } from '@/features/customers/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { matchesSearch } from '@/shared/utils/search.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import '@/shared/components/filter-chips.css'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { CUSTOMER_TYPES, capitalize } from '@/features/customers/utils.js'
import useOwners from '@/features/customers/useOwners.js'
import { hasSegmentFilter, matchesSegment } from '@/features/customers/segments.js'
import { useTaxEntries } from '@/features/tax/useTaxConfig.js'

// Prospects (qualified leads still to accept a quotation) are kept apart from customers.
const TABS = [
  ['active', 'Customers'],
  ['prospect', 'Prospects'],
  ['inactive', 'Inactive'],
]

export default function Customers() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const { ownerName } = useOwners(orgId)

  const [status, setStatus] = useState('active')
  const [q, setQ] = useState('')
  const paging = useNumberedPaging()
  const { page: pageNo, limit: pageLimit } = paging
  const notice = location.state?.notice

  // Opened from the Command Center (a state on the map, a segment in a chart): ?state=10, ?sector=government,
  // ?market=international. The customer list can't filter these on the server, so every customer is loaded
  // and the ones that fit are shown, in all statuses.
  const [searchParams] = useSearchParams()
  const segment = { state: searchParams.get('state') || '', sector: searchParams.get('sector') || '', market: searchParams.get('market') || '' }
  const filtered = hasSegmentFilter(segment)
  const { entries: places } = useTaxEntries(orgId, 'jurisdiction')
  const stateName = (code) => places.find((p) => p.code === code)?.data?.name ?? code

  const { data, error: listError, loading: listLoading, refreshing, reload: listReload } = useQuery(
    ['customers', orgId, { pageNo, pageLimit, status, q }],
    ({ signal }) => customersApi.list(orgId, { limit: pageLimit, page: pageNo, status, q }, { signal }),
    { enabled: Boolean(orgId) && !filtered, keepPrevious: true }
  )
  const everyone = useQuery(
    ['customers', orgId, 'segment'],
    ({ signal }) => customersApi.listAll(orgId, { signal }),
    { enabled: Boolean(orgId) && filtered }
  )
  // A segment holds every customer already, so the search narrows it here; otherwise the server searches.
  const customers = filtered
    ? (everyone.data ?? []).filter((c) => matchesSegment(c, segment) && matchesSearch(q, c.name, c.legal_name, c.code, c.gstin))
    : (data?.data ?? [])
  const error = filtered ? everyone.error : listError
  const loading = filtered ? everyone.loading : listLoading
  const reload = filtered ? everyone.reload : listReload

  function resetPaging() {
    paging.reset()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Customers</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            The businesses and people {activeOrg ? `“${activeOrg.name}”` : 'this company'} works for.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={resetPaging} />
          {hasAccess(me, ACCESS.importCustomers) && (
            <MoreMenu>
              <Link className="more-menu-item" to="/data-import?type=clients">Import from CSV</Link>
            </MoreMenu>
          )}
          {hasAccess(me, ACCESS.manageCustomers) && <Link className="btn" to="/customers/new">+ New customer</Link>}
        </div>
      </div>

      {notice && <div className="alert success">{notice}</div>}

      {filtered ? (
        <div className="filter-chips" role="group" aria-label="Showing">
          {segment.state && <span className="filter-chip active">State: {stateName(segment.state)}</span>}
          {segment.sector && <span className="filter-chip active">{segment.sector === 'government' ? 'Government' : 'Private'}</span>}
          {segment.market && <span className="filter-chip active">{segment.market === 'india' ? 'India' : 'International'}</span>}
          <Link to="/customers" className="small">Show all customers</Link>
          {!loading && <span className="muted small">{customers.length} {customers.length === 1 ? 'customer' : 'customers'}, in every status</span>}
        </div>
      ) : (
      <div className="version-tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={status === key}
            className={`version-tab${status === key ? ' active' : ''}`}
            onClick={() => {
              resetPaging()
              setStatus(key)
            }}
          >
            {label}
          </button>
        ))}
      </div>
      )}
      {!filtered && status === 'prospect' && (
        <p className="muted small">Qualified from leads; each becomes a customer when it accepts a quotation.</p>
      )}

      <div className="toolbar">
        <SearchBox
          value={q}
          placeholder="Search name, code, GSTIN or contact"
          onChange={(text) => {
            resetPaging()
            setQ(text)
          }}
        />
      </div>

      <ErrorBanner error={error} onRetry={reload} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Code</th>
              <th>Type</th>
              <th>GSTIN</th>
              <th>Owner</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={6} />
            ) : customers.length === 0 ? (
              <tr><td colSpan={6} className="center-note">{q ? `No customers match “${q}”.` : hasAccess(me, ACCESS.manageCustomers) ? 'No customers found. They are made when a lead is qualified, or use “+ New customer”.' : 'No customers found.'}</td></tr>
            ) : (
              customers.map((c) => (
                <tr key={c.id} onClick={() => navigate(`/customers/${c.id}`)}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{c.name}</div>
                    {c.legal_name && c.legal_name !== c.name && <div className="muted small">{c.legal_name}</div>}
                  </td>
                  <td className="mono">{c.code}</td>
                  <td>{CUSTOMER_TYPES[c.client_type] || c.client_type}</td>
                  <td className="mono">{c.gstin || <span className="muted">—</span>}</td>
                  <td>{ownerName(c.owner.id) || <span className="muted">—</span>}</td>
                  <td><StatusBadge status={c.status} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {!filtered && <Pager {...paging.pagerProps(data)} disabled={loading || refreshing} />}
    </div>
  )
}
