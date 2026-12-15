import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { clientServicesApi, customersApi } from '@/features/customers/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import ServicesTable from '@/features/customers/components/ServicesTable.jsx'
import useServiceCatalog from '@/features/customers/useServiceCatalog.js'
import { MANAGED_BY, SERVICE_STATUSES, capitalize } from '@/features/customers/utils.js'

const RENEWAL_WINDOWS = [
  ['', 'Any renewal date'],
  ['7', 'Renewing within 7 days'],
  ['30', 'Renewing within 30 days'],
  ['90', 'Renewing within 90 days'],
]
const NO_FILTERS = { q: '', provider_id: '', category_id: '', status: 'active', managed_by: '', renewal_within_days: '' }

// Outside services across every customer: who uses a provider, what renews soon.
export default function ClientServices() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const catalog = useServiceCatalog(orgId)
  // Records carry only the customer's id; name them when customers may be read.
  const { data: customers } = useLookup(
    ['customers', orgId, 'all'],
    ({ signal }) => customersApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId) && hasAccess(me, ACCESS.customers) }
  )
  const customerName = (id) => customers?.find((c) => c.id === id)?.name

  const [params] = useSearchParams()
  // A provider's page links here with ?provider_id= to show only its services.
  const [filters, setFilters] = useState(() => ({ ...NO_FILTERS, provider_id: params.get('provider_id') || '' }))
  const paging = useNumberedPaging()
  const { page: pageNo, limit: pageLimit } = paging
  const { data, error, loading, refreshing, reload } = useQuery(
    ['client-services', orgId, { pageNo, pageLimit, filters }],
    ({ signal }) => clientServicesApi.list(orgId, { limit: pageLimit, page: pageNo, ...filters }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const services = data?.data ?? []

  function resetPaging() {
    paging.reset()
  }
  const setFilter = (k, v) => {
    resetPaging()
    setFilters((f) => ({ ...f, [k]: v }))
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Client subscriptions</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Hosting, domains, insurance and other outside services your customers pay for. Add them from a customer's
            Subscriptions tab.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={resetPaging} />
          <Link className="btn secondary" to="/service-providers">Suppliers &amp; categories</Link>
        </div>
      </div>

      <div className="toolbar">
        <SearchBox value={filters.q} placeholder="Search service name" minWidth={220} onChange={(q) => setFilter('q', q)} />
        <select value={filters.renewal_within_days} onChange={(e) => setFilter('renewal_within_days', e.target.value)}>
          {RENEWAL_WINDOWS.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select value={filters.provider_id} onChange={(e) => setFilter('provider_id', e.target.value)}>
          <option value="">Any supplier</option>
          {catalog.providers.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select value={filters.category_id} onChange={(e) => setFilter('category_id', e.target.value)}>
          <option value="">Any category</option>
          {catalog.categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select value={filters.managed_by} onChange={(e) => setFilter('managed_by', e.target.value)}>
          <option value="">Managed by anyone</option>
          {Object.entries(MANAGED_BY).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">All statuses</option>
          {SERVICE_STATUSES.map((s) => (
            <option key={s} value={s}>{capitalize(s)}</option>
          ))}
        </select>
      </div>

      <ErrorBanner error={error} onRetry={reload} />
      <ServicesTable services={services} loading={loading} refreshing={refreshing} customerName={customerName} />
      <Pager {...paging.pagerProps(data)} disabled={loading || refreshing} />
    </div>
  )
}
