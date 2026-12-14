import { meetingsApi } from '@/features/management/api.js'
import { useLookup } from '@/shared/api/useQuery.js'

// Active people in the organization (ids and names only) for meeting pickers.
export function useMeetingUsers(orgId) {
  const { data, error } = useLookup(
    ['meeting-people', orgId],
    ({ signal }) => meetingsApi.people(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  return { users: data?.data ?? [], error }
}
