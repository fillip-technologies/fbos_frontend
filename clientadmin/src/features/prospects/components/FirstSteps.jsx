import { Link } from 'react-router-dom'
import { prospectsApi } from '@/features/prospects/api.js'
import { anyKeySaved } from '@/features/prospects/keys.js'
import { prospectCaps } from '@/features/prospects/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'

// A short line on the Prospects page while the company has saved no key: nothing can be found until it has one.
// Said only once the keys have really loaded; while loading, or if asking fails, nothing is said.
export default function FirstSteps() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const caps = prospectCaps(user)
  const { data } = useQuery(['prospect-keys', orgId], ({ signal }) => prospectsApi.keys(orgId, { signal }), { enabled: Boolean(orgId) && caps.read, staleTime: 0 })
  if (!data || anyKeySaved(data)) return null
  return (
    <div className="alert info" role="status">
      To start finding businesses, this company needs a key from Apollo, OpenCorporates or Companies House.{' '}
      {caps.manage ? (
        <>Add one in <Link to="/settings/prospecting">Prospecting setup</Link>, then switch on a source or find people.</>
      ) : (
        <>Ask someone who manages prospecting to add one in Prospecting setup.</>
      )}
    </div>
  )
}
