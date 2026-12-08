import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useLookup } from '@/shared/api/useQuery.js'
import { getMyWorker } from './api.js'

// The signed-in person's own employee record. `missing` means their login has none, so there is
// nobody to check in, apply for leave or claim for.
export default function useMyWorker() {
  const { user } = useAuth()
  const canUse = [ACCESS.attendance, ACCESS.leaves, ACCESS.compensation].some((rule) => hasAccess(user, rule))
  const { data, error } = useLookup(['my-worker', user.organization?.id, user.id], () => getMyWorker(), { enabled: canUse })
  return { worker: data ?? null, missing: error?.status === 404, error: error?.status === 404 ? null : error }
}
