import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useLookup } from '@/shared/api/useQuery.js'
import { getMyWorker } from './api.js'

// The signed-in person's own employee record. `missing` means their login has none, so there is
// nobody to check in, apply for leave, view payslips/salary or claim reimbursements for.
export default function useMyWorker() {
  const { user } = useAuth()
  const enabled = Boolean(user?.id)
  const { data, error } = useLookup(['my-worker', user?.organization?.id, user?.id], ({ signal }) => getMyWorker({ signal }), { enabled })
  return { worker: data ?? null, missing: error?.status === 404, error: error?.status === 404 ? null : error }
}
