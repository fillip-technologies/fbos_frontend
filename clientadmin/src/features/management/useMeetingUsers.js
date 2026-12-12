import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { usersApi } from '@/features/users/api.js'
import { useLookup } from '@/shared/api/useQuery.js'

// Active users for meeting pickers; without `identity.user.read` it falls back to the signed-in user.
export function useMeetingUsers(orgId) {
  const { user: me } = useAuth()
  const canReadUsers = hasAccess(me, ACCESS.users)
  const { data } = useLookup(
    ['users', orgId, 'all'],
    ({ signal }) => usersApi.list(orgId, { limit: 100, status: 'active' }, { signal }).then((r) => r.data || []).catch(() => null),
    { enabled: Boolean(orgId && canReadUsers) },
  )
  const fallback = me ? [{ id: me.id, name: me.name || me.email || 'Me', email: me.email }] : []
  const users = data?.length ? data : fallback
  return { users, canListAllUsers: Boolean(canReadUsers && data) }
}
