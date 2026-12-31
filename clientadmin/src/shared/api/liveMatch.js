// Does a change the gateway reports concern something a query read?
//
// A change is { service, resource }, never a record: "tasks" from a request path, or a table's
// name ("task-comments") when a service reports its own change. A read is the API path a query
// fetched. They match when one part of that path is named by the resource, word by word and
// ignoring plurals: /tasks/42/comments is read again for "tasks", "task-comments", "comments",
// and /leaves/requests for "leave-requests"; /task-types isn't for "tasks".
const RECORD_ID = /^(\d+|[0-9a-f]{8}-[0-9a-f-]{27})$/i

const singular = (word) => {
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`
  return word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word
}
const wordsOf = (name) => name.toLowerCase().split('-').filter(Boolean).map(singular)

const BOOKS = ['journal-entries', 'invoices', 'payments', 'expenses', 'bills', 'vendor-payments', 'income-entries', 'investments']
  .map((name) => `finance/${name}`)
const PROJECT_MONEY = [
  ...BOOKS, 'delivery/work-units', 'delivery/time-entries', 'delivery/work-unit-team-costs', 'revenue/contracts',
]

// Reads whose path doesn't name everything they are worked out from: part of the path -> what else changes them.
const ALSO_FROM = {
  'delivery/requests': ['delivery/tasks'],
  'delivery/boards': ['delivery/tasks'],
  'delivery/customer-boards': ['delivery/boards', 'delivery/tasks'],
  'delivery/plan': ['delivery/tasks', 'delivery/milestones'],
  'delivery/progress': ['delivery/tasks', 'delivery/milestones'],
  'delivery/team': ['delivery/tasks'],
  'delivery/stats': ['delivery/tasks'],
  'finance/dashboard': BOOKS,
  'finance/reports': BOOKS,
  'finance/trial-balance': BOOKS,
  'finance/money-accounts': BOOKS,
  'finance/statement': ['finance/invoices', 'finance/payments'],
  'finance/tax-filing': ['finance/invoices', 'finance/bills', 'finance/gst-setoffs'],
  'people/org-chart': ['people/workers', 'people/worker-posts', 'people/positions'],
  'people/summary': ['people/daily-attendance', 'people/leave-requests'],
  'assets/secrets': ['assets/credentials'],
  'management/utilization': ['management/allocations', 'management/capacity-ledger', 'management/resources'],
  'communication/notification-deliveries': ['communication/deliveries', 'communication/notifications'],
  'revenue/retainers': ['revenue/contracts', 'revenue/billing-schedules', 'finance/invoices'],
  // The gateway's own screens add up several services.
  'bff/my-work': [
    'delivery/tasks', 'control/approval-requests', 'people/role-changes', 'management/kpi-results',
    'management/meeting-action-items',
  ],
  'bff/inbox': [
    'control/approval-requests', 'people/role-changes', 'people/leave-requests', 'finance/bills', 'finance/expenses',
    'delivery/change-requests', 'management/kpi-results',
  ],
  'bff/money': PROJECT_MONEY,
  'bff/profit': PROJECT_MONEY,
  'bff/project-money': PROJECT_MONEY,
  'bff/retainers': ['revenue/contracts', 'revenue/billing-schedules', 'finance/invoices', 'delivery/work-units', 'delivery/tasks'],
  'bff/ceo': [
    ...BOOKS, 'revenue/leads', 'revenue/opportunities', 'revenue/contracts', 'delivery/work-units', 'delivery/tasks',
    'people/workers', 'management/kpi-results', 'management/budgets',
  ],
  'bff/departments': ['delivery/tasks', 'people/workers', 'identity/org-units', 'management/kpi-results'],
}

const parsed = new Map()

// "/api/delivery/v1/tasks/42/comments?limit=5" -> [["delivery", ["task"]], ["delivery", ["comment"]]]
function namesIn(path) {
  let names = parsed.get(path)
  if (names) return names
  const [, api, service, , ...parts] = path.split(/[?#]/)[0].split('/')
  names = []
  if (api === 'api' && service) {
    for (const part of parts) {
      if (!part || RECORD_ID.test(part)) continue
      names.push([service, wordsOf(part)])
      for (const also of ALSO_FROM[`${service}/${part}`] ?? []) {
        const [from, name] = also.split('/')
        names.push([from, wordsOf(name)])
      }
    }
  }
  if (parsed.size > 2000) parsed.clear() // paths carry search text and dates
  parsed.set(path, names)
  return names
}

// `message`: { organization_id, changes: [{ service, resource }] }. Without a company it is about
// the signed-in user's own things. A read without one was made in the user's own company.
export function concerns(message, read) {
  if (message.organization_id && read.organizationId && message.organization_id !== read.organizationId) return false
  const names = namesIn(read.path)
  return message.changes.some(({ service, resource }) => {
    const changed = new Set(wordsOf(resource))
    return names.some(([from, words]) => from === service && words.every((word) => changed.has(word)))
  })
}
