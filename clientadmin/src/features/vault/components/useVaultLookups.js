import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { vaultLookupsApi } from '@/features/vault/api.js'
import { useLookup } from '@/shared/api/useQuery.js'

const byId = (rows) => new Map((rows ?? []).map((row) => [row.id, row]))

export default function useVaultLookups(orgId) {
  const { user: me } = useAuth()
  const enabled = Boolean(orgId)

  const usersQuery = useLookup(
    ['users', orgId, 'active'],
    ({ signal }) => vaultLookupsApi.users(orgId, { signal }),
    { enabled: enabled && hasAccess(me, ACCESS.users) }
  )
  const unitsQuery = useLookup(
    ['org-units', orgId, 'all'],
    ({ signal }) => vaultLookupsApi.orgUnits(orgId, { signal }),
    { enabled: enabled && hasAccess(me, ACCESS.orgUnits) }
  )
  const customersQuery = useLookup(
    ['customers', orgId, 'all'],
    ({ signal }) => vaultLookupsApi.customers(orgId, { signal }),
    { enabled: enabled && hasAccess(me, ACCESS.customers) }
  )
  const projectsQuery = useLookup(
    ['projects', orgId, 'options'],
    ({ signal }) => vaultLookupsApi.projects(orgId, { signal }),
    { enabled: enabled && hasAccess(me, ACCESS.projects) }
  )

  const users = usersQuery.error ? null : (usersQuery.data ?? null)
  const units = unitsQuery.error ? null : (unitsQuery.data ?? null)
  const customers = customersQuery.error ? null : (customersQuery.data ?? null)
  const projects = projectsQuery.error ? null : (projectsQuery.data ?? null)

  const userMap = byId(users)
  const unitMap = byId(units)
  const customerMap = byId(customers)
  const projectMap = byId(projects)

  const shortId = (id) => (id ? `${String(id).slice(0, 8)}…` : '—')

  return {
    users,
    units,
    customers,
    projects,
    userName: (id) => {
      if (!id) return '—'
      if (id === me?.id && !userMap.has(id)) return me.name || 'You'
      return userMap.get(id)?.name || shortId(id)
    },
    unitName: (id) => {
      if (!id) return '—'
      return unitMap.get(id)?.name || shortId(id)
    },
    customerName: (id, fallback) => {
      if (fallback) return fallback
      if (!id) return '—'
      return customerMap.get(id)?.name || shortId(id)
    },
    projectName: (id, fallback) => {
      if (fallback) return fallback
      if (!id) return '—'
      return projectMap.get(id)?.name || shortId(id)
    },
  }
}
