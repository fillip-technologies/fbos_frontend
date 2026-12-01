import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { lookupsApi } from '@/features/delivery/api.js'
import useOwners from '@/features/customers/useOwners.js'
import { useLookup } from '@/shared/api/useQuery.js'

const byId = (rows) => new Map((rows ?? []).map((row) => [row.id, row]))

// Delivery stores only ids for people, units (branch / department / team), customers and
// verticals. It names people on its answers; units, customers and verticals come back with
// `name: null`, and this names them from the console's cached lookups.
// Keys and error handling match the other pages that read the same lists, so they share one
// request: units let the error through; a refused customer or vertical list is just empty.
// A lookup the user may not read is not requested, and shows "—" rather than an error.
export default function useDeliveryNames(orgId) {
  const { user: me } = useAuth()
  const enabled = Boolean(orgId)
  const { owners } = useOwners(orgId)
  const unitsQuery = useLookup(['org-units', orgId, 'all'], ({ signal }) => lookupsApi.units(orgId, { signal }), {
    enabled: enabled && hasAccess(me, ACCESS.orgUnits),
  })
  const customersQuery = useLookup(
    ['customers', orgId, 'all'],
    ({ signal }) => lookupsApi.customers(orgId, { signal }).catch(() => []),
    { enabled: enabled && hasAccess(me, ACCESS.customers) }
  )
  const verticalsQuery = useLookup(
    ['verticals', orgId, 'active'],
    ({ signal }) => lookupsApi.verticals(orgId, { signal }).catch(() => []),
    { enabled }
  )

  // Someone who may not list users still reads the company's people by name through delivery's
  // task-reviewers (everyone active but themselves; same cache key as the reviewer pickers),
  // and is always "themselves" to themselves.
  const mayListUsers = hasAccess(me, ACCESS.users)
  const reviewersQuery = useLookup(['task-reviewers', orgId], ({ signal }) => lookupsApi.taskReviewers(orgId, { signal }), {
    enabled: enabled && !mayListUsers,
  })
  const people = byId([...(reviewersQuery.data?.data ?? []), ...(me ? [{ id: me.id, name: me.name }] : []), ...(owners ?? [])])
  const units = byId(unitsQuery.data)
  const customers = byId(customersQuery.data)
  const verticals = byId(verticalsQuery.data)

  return {
    // Option lists for pickers (null while unknown or not allowed).
    people: owners,
    units: unitsQuery.data ?? null,
    customers: customersQuery.data ?? null,
    verticals: verticalsQuery.data ?? null,
    // Names for an id, or a ref ({ id }); "—" when there is nothing to name.
    personName: (ref) => nameOf(people, ref),
    unitName: (ref) => nameOf(units, ref),
    customerName: (ref) => nameOf(customers, ref),
    verticalName: (ref) => nameOf(verticals, ref),
  }
}

// A reference may carry its own name: delivery names the people on what it returns (anyone
// active or not, without the user list), so that wins; the cached lookups fill in the rest.
function nameOf(rows, ref) {
  if (ref && typeof ref === 'object' && ref.name) return ref.name
  const id = typeof ref === 'string' ? ref : ref?.id
  return rows.get(id)?.name || '—'
}
