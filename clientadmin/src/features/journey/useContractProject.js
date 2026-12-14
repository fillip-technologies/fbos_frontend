import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { journeyApi } from '@/features/journey/api.js'
import { saleProjectPath } from '@/features/journey/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'

/**
 * The project delivering a contract, and where "Start the project" goes while there is none:
 * named after the sale, with its accepted quotation and proposal. Reads the journey and the
 * projects under the keys JourneyPath uses for the contract, so the page asks only once.
 *
 * { canSee, loading, project, startPath }: `canSee` false means the person may not read projects
 * (nothing is known about them); `loading` is true until the projects are known.
 */
export default function useContractProject(orgId, contract, { enabled = true } = {}) {
  const { user: me } = useAuth()
  const canSee = hasAccess(me, ACCESS.projects)
  const on = Boolean(orgId && contract?.id && enabled)
  const { data: journey } = useQuery(
    ['journey', orgId, 'contract', contract?.id, contract?.version ?? null],
    ({ signal }) => journeyApi.get(orgId, 'contract', contract.id, { signal }),
    { enabled: on && hasAccess(me, ACCESS.contracts) },
  )
  const { data: page, loading } = useQuery(
    ['journey-projects', orgId, contract?.id],
    ({ signal }) => journeyApi.projects(orgId, contract.id, { signal }),
    { enabled: on && canSee },
  )
  return {
    canSee,
    loading: on && canSee && loading,
    project: page?.data?.[0] ?? null,
    startPath: contract ? saleProjectPath(journey, contract) : null,
  }
}
