import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { lookupsApi, setupApi } from '@/features/delivery/api.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'

// Who may review your personal task: everyone else active in the company, by name. Asked only
// when a form offers the choice (`enabled`).
export default function useTaskReviewers(orgId, enabled = true) {
  const { data, error } = useLookup(
    ['task-reviewers', orgId],
    ({ signal }) => lookupsApi.taskReviewers(orgId, { signal }),
    { enabled: Boolean(orgId) && enabled }
  )
  return { people: data?.data ?? [], error }
}

// The company's review rules (the `maker_checker` delivery setting): `on` is true or false, or null
// when this person may not read the delivery settings (only setup managers may); `available` says
// whether delivery has the setting at all (a delivery without it works as if it were off, and has
// no switch to turn it on), null when unknown.
export function useReviewRulesSetting(orgId) {
  const { user: me } = useAuth()
  const allowed = hasAccess(me, ACCESS.deliverySetup)
  const { data } = useQuery(['delivery-settings', orgId], ({ signal }) => setupApi.settings(orgId, { signal }), {
    enabled: Boolean(orgId) && allowed,
  })
  if (!allowed || !data) return { on: null, available: null }
  const available = data.maker_checker !== undefined
  return { on: available ? Boolean(data.maker_checker) : false, available }
}

// Whether the company's review rules are on: true, false, or null when unknown here.
export function useReviewRules(orgId) {
  return useReviewRulesSetting(orgId).on
}

// Whether handing the task in sends it to be checked (delivery's rule): when its kind says someone
// checks it; a personal task also when it has a reviewer; a team task with a named reviewer too,
// when the company's review rules are on (`reviewRules`). Without them that reviewer changes
// nothing: it is marked done when handed in. null: it depends on review rules nobody here can read.
export function goesForReview(task, taskType, reviewRules = false) {
  if (taskType?.requires_review) return true
  if (isPersonalTask(task)) return Boolean(task?.reviewer)
  if (!task?.reviewer) return false
  return reviewRules
}

// A personal task: made by someone for themselves and still theirs (delivery's `personal`). It
// carries their home team now, so the team no longer tells; older servers without the field
// still mean "no team".
export function isPersonalTask(task) {
  if (typeof task?.personal === 'boolean') return task.personal
  return !task?.owning_unit && Boolean(task?.created_by?.id) && task.created_by.id === task.assignee?.id
}
