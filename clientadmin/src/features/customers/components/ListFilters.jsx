import { customersApi } from '@/features/customers/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useLookup } from '@/shared/api/useQuery.js'
import { EMPTY_FILTERS, RANGES } from '@/features/customers/listFilters.js'

// One filter bar for the money lists (opportunities, onboarding, invoices, payments): a customer, a
// salesperson and a date range, the way an accounting app lays them out. Each list passes only the filters
// its API takes, so nothing here filters on the page alone. `value` is { customer, owner, range, from, to }.
export { EMPTY_FILTERS, RANGES, rangeDates } from '@/features/customers/listFilters.js'

export default function ListFilters({ orgId, value, onChange, owners = null, dateLabel = null, children = null }) {
  const { user: me } = useAuth()
  const { data: customers } = useLookup(
    ['customers', orgId, 'all'],
    ({ signal }) => customersApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId) && hasAccess(me, ACCESS.customers) }
  )
  const set = (patch) => onChange({ ...value, ...patch })
  const active = value.customer || value.owner || value.range

  return (
    <div className="toolbar list-filters">
      {children}
      {(customers?.length ?? 0) > 0 && (
        <select aria-label="Customer" value={value.customer} onChange={(e) => set({ customer: e.target.value })}>
          <option value="">All customers</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
      {owners && owners.length > 0 && (
        <select aria-label="Salesperson" value={value.owner} onChange={(e) => set({ owner: e.target.value })}>
          <option value="">Everyone</option>
          {owners.map((u) => <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>)}
        </select>
      )}
      {dateLabel && (
        <>
          <select aria-label={dateLabel} value={value.range} onChange={(e) => set({ range: e.target.value })}>
            {RANGES.map(([key, label]) => <option key={key || 'any'} value={key}>{key ? `${dateLabel}: ${label}` : `${dateLabel}: any`}</option>)}
          </select>
          {value.range === 'custom' && (
            <>
              <input type="date" aria-label="From" value={value.from} onChange={(e) => set({ from: e.target.value })} />
              <input type="date" aria-label="To" value={value.to} onChange={(e) => set({ to: e.target.value })} />
            </>
          )}
        </>
      )}
      {active && <button type="button" className="btn secondary small-btn" onClick={() => onChange(EMPTY_FILTERS)}>Clear filters</button>}
    </div>
  )
}
