import { prospectsApi } from '@/features/prospects/api.js'
import { prospectCaps } from '@/features/prospects/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useLookup } from '@/shared/api/useQuery.js'

// Whether this company may prospect at all, and whether Apollo has a key. Asked only of people who hold a
// prospecting permission (everyone else never makes the call); the answer is cached for five minutes and shared by
// the menu, the pages and the lead page. While it is unknown, or if asking fails, `available` stays false: the page
// is hidden, never half shown, and the rest of the menu is not held up.
export default function useProspecting() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const caps = prospectCaps(user)
  const asks = Boolean(orgId) && (caps.read || caps.spend)
  const { data, error, loading, reload } = useLookup(
    ['prospecting-availability', orgId],
    ({ signal }) => prospectsApi.availability(orgId, { signal }),
    { enabled: asks },
  )
  return {
    available: asks && data?.available === true,
    apolloConfigured: asks && data?.available === true && data?.apollo_configured === true,
    // Asked and not answered yet.
    checking: asks && loading,
    // The question itself failed (not "no").
    failed: asks && !data && Boolean(error),
    reload,
  }
}
