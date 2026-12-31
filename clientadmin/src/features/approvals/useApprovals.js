import { approvalsInboxApi } from '@/features/approvals/api.js'
import { groupInboxRows } from '@/features/approvals/approvals.js'
import { disposalsApi, purchaseOrdersApi, repairsApi, transfersApi } from '@/features/inventory/api.js'
import { inventoryPageOn } from '@/features/inventory/flags.js'
import { getReimbursements, getWorkerByUser } from '@/features/people/api.js'
import { claimsForMe } from '@/features/approvals/approvals.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'

// Everything waiting for the signed-in person's decision. Gateway `/api/bff/v1/approvals/inbox`
// merges Control requests, Delivery task reviews and People role changes in one call; claims
// and optional Inventory approvals are folded in when enabled.
export default function useApprovals() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const may = (rule) => Boolean(orgId && me) && hasAccess(me, rule)
  const on = {
    inbox: Boolean(orgId && me),
    claims: may(ACCESS.manageCompensation),
    purchases: inventoryPageOn('purchasing') && may(ACCESS.approvePurchaseOrders) && may(ACCESS.purchaseOrders),
    transfers: inventoryPageOn('transfers') && may(ACCESS.approveStockTransfers) && may(ACCESS.stockTransfers),
    repairs: inventoryPageOn('service') && may(ACCESS.approveRepairOrders) && may(ACCESS.repairOrders),
    disposals: inventoryPageOn('service') && may(ACCESS.approveDisposals) && may(ACCESS.disposals),
  }
  const options = { staleTime: 60000 }

  const inbox = useQuery(
    ['attention', orgId, 'inbox'],
    ({ signal }) => approvalsInboxApi.list(orgId, { limit: 100 }, { signal }),
    { ...options, enabled: on.inbox },
  )
  const myWorker = useQuery(
    ['worker-by-user', orgId, me?.id],
    ({ signal }) => getWorkerByUser(me.id, { signal }).catch(() => null),
    { ...options, enabled: on.claims && hasAccess(me, ACCESS.people) },
  )
  const claims = useQuery(
    ['attention', orgId, 'claims'],
    ({ signal }) => getReimbursements({ status: 'submitted' }, { signal }),
    { ...options, enabled: on.claims },
  )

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

  const myWorkerId = myWorker.data?.data?.[0]?.id
  const grouped = groupInboxRows(inbox.data?.data ?? [])
  const items = {
    ...grouped,
    claims: claimsForMe(Array.isArray(claims.data) ? claims.data : (claims.data?.data ?? []), myWorkerId),
    purchases: purchases.data?.data ?? [],
    transfers: transfers.data?.data ?? [],
    repairs: repairs.data?.data ?? [],
    disposals: disposals.data?.data ?? [],
  }
  const queries = { inbox, claims, purchases, transfers, repairs, disposals }
  const inboxRows = inbox.data?.data?.length ?? 0
  const inboxTotal = Math.max(inbox.data?.total ?? 0, inboxRows)
  const extraTotal = items.claims.length + items.purchases.length + items.transfers.length + items.repairs.length + items.disposals.length
  const total = inboxTotal + extraTotal
  const more = inboxTotal > inboxRows || [purchases, transfers, repairs, disposals].some((q) => q.data?.page?.has_more)

  return {
    items,
    inbox: inbox.data ?? null,
    sources: inbox.data?.sources ?? null,
    queries,
    on,
    total,
    more,
    loading: on.inbox && inbox.loading,
  }
}
