import { useEffect, useRef, useState } from 'react'
import { customersApi } from '@/features/customers/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useLookup } from '@/shared/api/useQuery.js'
import { EMPTY_FILTERS, RANGES } from '@/features/customers/listFilters.js'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'

// One filter bar for the money lists (opportunities, onboarding, invoices, payments): a customer, a
// salesperson and a date range, the way an accounting app lays them out. Each list passes only the filters
// its API takes, so nothing here filters on the page alone. `value` is { q, customer, owner, range, from, to };
// `search` (placeholder words) adds the search box, whose text reaches `value.q` once typing pauses.
export { EMPTY_FILTERS, RANGES, rangeDates } from '@/features/customers/listFilters.js'

// Typing settles for a moment before the list is asked again; "Clear filters" empties the box.
export function SearchBox({ value, onChange, placeholder }) {
  const [text, setText] = useState(value)
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => setText(value), [value])
  useEffect(() => {
    const wanted = text.trim()
    if (wanted === value) return undefined
    const timer = setTimeout(() => latest.current(wanted), 300)
    return () => clearTimeout(timer)
  }, [text, value])
  return <input type="search" aria-label="Search" placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} style={{ minWidth: 300 }} />
}

export default function ListFilters({ orgId, value, onChange, owners = null, dateLabel = null, search = null, children = null }) {
  const { user: me } = useAuth()
  const { data: customers } = useLookup(
    ['customers', orgId, 'all'],
    ({ signal }) => customersApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId) && hasAccess(me, ACCESS.customers) }
  )
  const set = (patch) => onChange({ ...value, ...patch })
  const active = value.q || value.customer || value.owner || value.range

  return (
    <div className="toolbar list-filters">
      {search && <SearchBox value={value.q ?? ''} placeholder={search} onChange={(q) => set({ q })} />}
      {children}
      {(customers?.length ?? 0) > 0 && (
        <SearchableSelect aria-label="Customer" searchPlaceholder="Search customers…" value={value.customer} onChange={(e) => set({ customer: e.target.value })}>
          <option value="">All customers</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SearchableSelect>
      )}
      {owners && owners.length > 0 && (
        <SearchableSelect aria-label="Salesperson" searchPlaceholder="Search salespeople…" value={value.owner} onChange={(e) => set({ owner: e.target.value })}>
          <option value="">Everyone</option>
          {owners.map((u) => <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>)}
        </SearchableSelect>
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
