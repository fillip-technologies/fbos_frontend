import { attentionApi } from '@/features/dashboard/api.js'
import { expensesApi } from '@/features/finance/api.js'
import { disposalsApi, purchaseOrdersApi, repairsApi, transfersApi } from '@/features/inventory/api.js'
import { inventoryPageOn } from '@/features/inventory/flags.js'
import { getReimbursements, getWorkerByUser } from '@/features/people/api.js'
import { approvalRequestsApi } from '@/features/approvals/api.js'
import { claimsForMe, expensesForMe, leaveForMe, requestsForMe, roleChangesForMe, tasksForMe } from '@/features/approvals/approvals.js'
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
    claims: may(ACCESS.manageCompensation),
    budgets: may(ACCESS.decideRequests),
    targets: may(ACCESS.decideRequests),
    steps: may(ACCESS.decideRequests),
    purchases: inventoryPageOn('purchasing') && may(ACCESS.approvePurchaseOrders) && may(ACCESS.purchaseOrders),
    transfers: inventoryPageOn('transfers') && may(ACCESS.approveStockTransfers) && may(ACCESS.stockTransfers),
    repairs: inventoryPageOn('service') && may(ACCESS.approveRepairOrders) && may(ACCESS.repairOrders),
    disposals: inventoryPageOn('service') && may(ACCESS.approveDisposals) && may(ACCESS.disposals),
  }
  const options = { staleTime: 60000 }

  const tasks = useQuery(['attention', orgId, 'tasks-to-review'], (o) => attentionApi.tasksToReview(orgId, o), { ...options, enabled: on.tasks })
  const quotations = useQuery(['attention', orgId, 'quotations'], (o) => attentionApi.quotationsToApprove(orgId, o), { ...options, enabled: on.quotations })
  const leave = useQuery(['attention', orgId, 'leave'], (o) => attentionApi.pendingLeave(orgId, o), { ...options, enabled: on.leave })
  const myWorker = useQuery(['worker-by-user', orgId, me?.id], ({ signal }) => getWorkerByUser(me.id, { signal }).catch(() => null), {
    ...options,
    enabled: (on.leave || on.claims) && hasAccess(me, ACCESS.people),
  })
  const roles = useQuery(['attention', orgId, 'role-changes'], (o) => attentionApi.roleChanges(orgId, o), { ...options, enabled: on.roles })
  const expenses = useQuery(
    ['attention', orgId, 'expenses'],
    ({ signal }) => expensesApi.list(orgId, { approval_status: 'pending_approval', limit: 50 }, { signal }),
    { ...options, enabled: on.expenses },
  )

  const claims = useQuery(['attention', orgId, 'claims'], () => getReimbursements({ status: 'submitted' }), { ...options, enabled: on.claims })
  // Inventory serves one company only: for any other it simply has nothing waiting.
  const stock = (api, status) => async ({ signal }) => {
    try {
      return await api.list(orgId, { status, limit: 50 }, { signal })
    } catch (err) {
      if (err.code === 'ORGANIZATION_NOT_SERVED') return { data: [] }
      throw err
    }
  }
  const purchases = useQuery(['attention', orgId, 'purchases'], stock(purchaseOrdersApi, 'submitted'), { ...options, enabled: on.purchases })
  const transfers = useQuery(['attention', orgId, 'transfers'], stock(transfersApi, 'draft'), { ...options, enabled: on.transfers })
  const repairs = useQuery(['attention', orgId, 'repairs'], stock(repairsApi, 'requested'), { ...options, enabled: on.repairs })
  const disposals = useQuery(['attention', orgId, 'disposals'], stock(disposalsApi, 'pending'), { ...options, enabled: on.disposals })
  const requests = useQuery(['attention', orgId, 'requests'], (o) => approvalRequestsApi.open(orgId, o), { ...options, enabled: on.budgets })
  const mine = requestsForMe(requests.data?.data ?? [], me)
  const ofType = (type) => mine.filter((r) => r.subject?.type === type)
  const myWorkerId = myWorker.data?.data?.[0]?.id

  const items = {
    tasks: tasksForMe(tasks.data?.data ?? [], me),
    quotations: quotations.data?.data ?? [],
    leave: leaveForMe(Array.isArray(leave.data) ? leave.data : [], myWorkerId),
    roles: roleChangesForMe(roles.data?.data ?? [], me, on.roles),
    expenses: expensesForMe(expenses.data?.data ?? [], me, isClientAdmin(me)),
    claims: claimsForMe(Array.isArray(claims.data) ? claims.data : (claims.data?.data ?? []), myWorkerId),
    purchases: purchases.data?.data ?? [],
    transfers: transfers.data?.data ?? [],
    repairs: repairs.data?.data ?? [],
    disposals: disposals.data?.data ?? [],
    budgets: ofType('management.budget'),
    targets: ofType('management.kpi_target'),
    steps: mine.filter((r) => !['management.budget', 'management.kpi_target'].includes(r.subject?.type)),
  }
  const queries = { tasks, quotations, leave, roles, expenses, claims, purchases, transfers, repairs, disposals, budgets: requests, targets: requests, steps: requests }
  return {
    items,
    queries,
    on,
    total: Object.values(items).reduce((n, list) => n + list.length, 0),
    more: Object.values(queries).some((q) => q.data?.page?.has_more),
    loading: Object.entries(queries).some(([key, q]) => on[key] && q.loading),
  }
}
