// What is waiting for THIS person's decision (no React, tested in tests/approvals.test.mjs). The
// services decide who may approve; these only leave out what the person plainly can't or needn't decide.

// Work handed in with this person as its reviewer.
export const tasksForMe = (tasks, me) => tasks.filter((t) => t.reviewer?.id === me?.id && t.assignee?.id !== me?.id)

// Nobody approves their own leave.
export const leaveForMe = (requests, myWorkerId) => requests.filter((r) => r.worker_id !== myWorkerId)

// A role change waits on one step at a time: mine when I am named on it, or it is open to every approver.
// Never one I asked for. (A step delegated to me still shows only on the Role changes page.)
export const roleChangesForMe = (changes, me, mayApprove) =>
  changes.filter((c) => {
    if (c.status !== 'pending' || c.requested_by === me?.id || !mayApprove) return false
    const step = (c.steps ?? []).find((s) => s.status === 'active')
    return !step || step.open_to_pool || (step.approver_user_ids ?? []).includes(me?.id)
  })

// Finance refuses approving what you recorded yourself, except for a client admin.
export const expensesForMe = (expenses, me, clientAdmin) => expenses.filter((x) => clientAdmin || x.created_by !== me?.id)

// A staff claim waits while it is submitted; nobody approves their own.
export const claimsForMe = (claims, myWorkerId) => claims.filter((c) => c.status === 'submitted' && c.worker_id !== myWorkerId)

// A request waits on the people of its active step. Nobody approves what they asked for.
export const requestsForMe = (requests, me) =>
  requests.filter((r) => {
    if (r.requested_by?.id === me?.id) return false
    const step = (r.steps ?? []).find((s) => s.status === 'active')
    return Boolean(step?.assignees?.some((a) => a.user?.id === me?.id && a.status === 'pending'))
  })

// Group Gateway /api/bff/v1/approvals/inbox rows into the Approvals page's section keys.
export function inboxSectionKey(row) {
  switch (row.kind) {
    case 'revenue.quotation':
      return 'quotations'
    case 'revenue.ad_campaign':
      return 'campaigns'
    case 'people.leave_request':
      return 'leave'
    case 'people.role_change':
      return 'roles'
    case 'finance.expense':
      return 'expenses'
    case 'delivery.task':
      return 'tasks'
    case 'management.budget':
      return 'budgets'
    case 'management.kpi_target':
      return 'targets'
    default:
      return 'steps'
  }
}

export function groupInboxRows(rows = []) {
  const groups = { quotations: [], campaigns: [], leave: [], roles: [], expenses: [], tasks: [], budgets: [], targets: [], steps: [] }
  for (const row of rows) {
    groups[inboxSectionKey(row)].push(row)
  }
  return groups
}

export function unavailableInboxSources(sources) {
  if (!sources) return []
  const labels = {
    approvals: 'approvals',
    task_reviews: 'task reviews',
    role_changes: 'role changes',
  }
  return Object.entries(labels)
    .filter(([key]) => sources[key] === 'unavailable')
    .map(([, label]) => label)
}
