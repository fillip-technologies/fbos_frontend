import { useMemo } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { useLookup } from '@/shared/api/useQuery.js'
import useUserNames from '../../useUserNames.js'

// Units and people are ids on an appraisal; these name them when the viewer may read the lists.
export default function useAppraisalNames(orgId) {
  const { user } = useAuth()
  const units = useLookup(['org-units', orgId, 'all'], ({ signal }) => orgUnitsApi.listAll(orgId, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.orgUnits)),
  })
  const { nameOf, users } = useUserNames(orgId)
  const unitById = useMemo(() => Object.fromEntries((units.data ?? []).map((u) => [u.id, u])), [units.data])
  const activeUnits = useMemo(
    () => (units.data ?? []).filter((u) => u.status !== 'inactive').sort((a, b) => a.name.localeCompare(b.name)),
    [units.data],
  )
  return {
    activeUnits,
    users,
    unitName: (id, fallback = 'A unit') => (id ? unitById[id]?.name || fallback : 'No unit'),
    personName: (id, fallback) => (id ? nameOf(id, fallback) : fallback),
  }
}
