import { attentionApi } from '@/features/dashboard/api.js'
import { expensesApi } from '@/features/finance/api.js'
import { getWorkerByUser } from '@/features/people/api.js'
import { expensesForMe, leaveForMe, roleChangesForMe, tasksForMe } from '@/features/approvals/approvals.js'
import { ACCESS, hasAccess, isClientAdmin } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'

// Everything waiting for the signed-in person's decision. The menu's number, the home card and the
// Approvals page all read this, under the same cache keys, so it is asked for once.
export default function useApprovals() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const may = (rule) => Boolean(orgId && me) && hasAccess(me, rule)
  const on = {
    tasks: may(ACCESS.tasks),
    quotations: may(ACCESS.approveQuotations) && may(ACCESS.opportunities),
    leave: may(ACCESS.approveLeaves),
    roles: may(ACCESS.approveRoleChanges),
    expenses: may(ACCESS.approveExpenses) && may(ACCESS.expenses),
  }
  const options = { staleTime: 60000 }

  const tasks = useQuery(['attention', orgId, 'tasks-to-review'], (o) => attentionApi.tasksToReview(orgId, o), { ...options, enabled: on.tasks })
  const quotations = useQuery(['attention', orgId, 'quotations'], (o) => attentionApi.quotationsToApprove(orgId, o), { ...options, enabled: on.quotations })
  const leave = useQuery(['attention', orgId, 'leave'], (o) => attentionApi.pendingLeave(orgId, o), { ...options, enabled: on.leave })
  const myWorker = useQuery(['worker-by-user', orgId, me?.id], ({ signal }) => getWorkerByUser(me.id, { signal }).catch(() => null), {
    ...options,
    enabled: on.leave && hasAccess(me, ACCESS.people),
  })
  const roles = useQuery(['attention', orgId, 'role-changes'], (o) => attentionApi.roleChanges(orgId, o), { ...options, enabled: on.roles })
  const expenses = useQuery(
    ['attention', orgId, 'expenses'],
    ({ signal }) => expensesApi.list(orgId, { approval_status: 'pending_approval', limit: 50 }, { signal }),
    { ...options, enabled: on.expenses },
  )

  const items = {
    tasks: tasksForMe(tasks.data?.data ?? [], me),
    quotations: quotations.data?.data ?? [],
    leave: leaveForMe(Array.isArray(leave.data) ? leave.data : [], myWorker.data?.data?.[0]?.id),
    roles: roleChangesForMe(roles.data?.data ?? [], me, on.roles),
    expenses: expensesForMe(expenses.data?.data ?? [], me, isClientAdmin(me)),
  }
  const queries = { tasks, quotations, leave, roles, expenses }
  return {
    items,
    queries,
    on,
    total: Object.values(items).reduce((n, list) => n + list.length, 0),
    more: Boolean(quotations.data?.page?.has_more || expenses.data?.page?.has_more || tasks.data?.page?.has_more),
    loading: Object.entries(queries).some(([key, q]) => on[key] && q.loading),
  }
}
