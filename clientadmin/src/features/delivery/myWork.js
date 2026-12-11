// Pure helpers for unified My Work list and Automatic Tasks settings (T5-6).
// Kept React-free so unit tests run directly in node --test.

export const MY_WORK_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'sales', label: 'Sales' },
  { key: 'hiring', label: 'Hiring & people' },
  { key: 'projects', label: 'Projects' },
  { key: 'decisions', label: 'Decisions' },
]

export const SOURCE_META = {
  sales: { label: 'Sales', tone: 'open', icon: 'sales' },
  hiring: { label: 'Hiring & people', tone: 'assigned', icon: 'hiring' },
  projects: { label: 'Projects', tone: 'in_progress', icon: 'projects' },
  decisions: { label: 'Decisions', tone: 'submitted', icon: 'decisions' },
}

export function sourceMeta(source) {
  return SOURCE_META[source] || { label: 'Work', tone: 'open', icon: 'projects' }
}

export function filterMyWorkItems(items, sourceKey = 'all') {
  const list = Array.isArray(items) ? items : []
  if (!sourceKey || sourceKey === 'all') return list
  return list.filter((item) => item?.source === sourceKey)
}

export function myWorkCountFor(counts, items, sourceKey) {
  if (counts && typeof counts[sourceKey] === 'number') return counts[sourceKey]
  return filterMyWorkItems(items, sourceKey).length
}

const RECORD_ROUTE_BUILDERS = {
  'revenue.lead': (id) => `/leads/${id}`,
  'commercial.lead': (id) => `/leads/${id}`,
  'revenue.opportunity': (id) => `/opportunities/${id}`,
  'commercial.opportunity': (id) => `/opportunities/${id}`,
  'revenue.quotation': (id) => `/quotations/${id}`,
  'commercial.quotation': (id) => `/quotations/${id}`,
  'revenue.contract': (id) => `/contracts/${id}`,
  'commercial.contract': (id) => `/contracts/${id}`,
  'revenue.client': (id) => `/customers/${id}`,
  'revenue.campaign': (id) => `/marketing/campaigns/${id}`,
  'revenue.ad_campaign': (id) => `/marketing/campaigns/${id}`,
  'work.work_unit': (id) => `/projects/${id}`,
  'delivery.task': (id) => `/tasks/${id}`, // a review task: the task it checks
  'delivery.work_unit': (id) => `/projects/${id}`,
  'people.requisition': (id) => `/people/jobs/${id}`,
  'people.interview': () => '/people/interviews',
  'people.offer': () => '/people/jobs',
  'people.worker': (id) => `/people/employees/${id}`,
  'identity.user': (id) => `/users/${id}`,
}

export function recordRouteFor(item) {
  if (!item) return null
  if (typeof item.record_link === 'string' && item.record_link.startsWith('/people/my-job')) {
    return item.record_link
  }
  const st = String(item.subject_type || '').trim().toLowerCase()
  const builder = RECORD_ROUTE_BUILDERS[st]
  if (builder && item.subject_id) return builder(item.subject_id)
  return item.record_link || null
}

const RECORD_KIND_LABELS = {
  'revenue.lead': 'Lead',
  'commercial.lead': 'Lead',
  'revenue.opportunity': 'Opportunity',
  'commercial.opportunity': 'Opportunity',
  'revenue.quotation': 'Quotation',
  'commercial.quotation': 'Quotation',
  'revenue.contract': 'Contract',
  'commercial.contract': 'Contract',
  'revenue.client': 'Customer',
  'revenue.campaign': 'Campaign',
  'revenue.ad_campaign': 'Campaign',
  'work.work_unit': 'Project',
  'delivery.work_unit': 'Project',
  'delivery.task': 'Task to review',
  'people.requisition': 'Job opening',
  'people.interview': 'Interview',
  'people.offer': 'Offer',
  'people.worker': 'Employee',
  'identity.user': 'User',
}

export function recordLabelFor(item) {
  if (!item) return null
  if (item.record_label) return item.record_label
  const st = String(item.subject_type || '').trim().toLowerCase()
  return RECORD_KIND_LABELS[st] || null
}

export function isOverdueMyWorkItem(item, now = new Date()) {
  if (!item?.due || item.source === 'decisions') return false
  const ts = Date.parse(item.due)
  if (Number.isNaN(ts)) return false
  return ts < now.getTime()
}

export function groupCatalogByArea(catalog) {
  const groups = []
  const byArea = new Map()
  for (const entry of Array.isArray(catalog) ? catalog : []) {
    const area = entry?.area || 'General'
    if (!byArea.has(area)) {
      const bucket = { area, items: [] }
      byArea.set(area, bucket)
      groups.push(bucket)
    }
    byArea.get(area).items.push(entry)
  }
  return groups
}

export function effectiveAutomaticRule(settings, eventEntry) {
  const configured = settings?.automatic_tasks?.[eventEntry.key]
  return {
    enabled: configured?.enabled ?? true,
    due_in_days: configured?.due_in_days ?? eventEntry?.default_due_in_days ?? 0,
    assignee_rule: configured?.assignee_rule !== undefined
      ? configured.assignee_rule
      : (eventEntry?.default_assignee_rule ?? null),
  }
}

export function buildAutomaticTaskPatch(settings, eventEntry, patch) {
  const current = effectiveAutomaticRule(settings, eventEntry)
  const next = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
    due_in_days: patch.due_in_days !== undefined ? patch.due_in_days : current.due_in_days,
    assignee_rule: patch.assignee_rule !== undefined ? patch.assignee_rule : current.assignee_rule,
  }
  return { automatic_tasks: { [eventEntry.key]: next } }
}

// "My work" by when it is wanted: what waits for my decision, what is late, today, in the next
// seven days, later, and with no date. Decisions (approvals, reviews) come first whatever their date.
export const MY_WORK_SECTIONS = [
  { key: 'decide', title: 'Waiting for my decision or review', hint: 'Someone is waiting for you to approve, check or send back.' },
  { key: 'overdue', title: 'Late', hint: 'Past the day it was wanted.' },
  { key: 'today', title: 'Today', hint: 'Wanted by the end of today.' },
  { key: 'week', title: 'Next 7 days', hint: 'Coming up this week.' },
  { key: 'later', title: 'Later', hint: 'More than a week away.' },
  { key: 'nodate', title: 'No date', hint: 'Nobody set a day for these.' },
]

export function groupMyWorkByDay(items, now = new Date()) {
  const groups = { decide: [], overdue: [], today: [], week: [], later: [], nodate: [] }
  const day = 86400000
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  for (const item of Array.isArray(items) ? items : []) {
    if (item?.source === 'decisions') {
      groups.decide.push(item)
      continue
    }
    const ts = item?.due ? Date.parse(item.due) : NaN
    if (Number.isNaN(ts)) groups.nodate.push(item)
    else if (ts < startToday) groups.overdue.push(item)
    else if (ts < startToday + day) groups.today.push(item)
    else if (ts < startToday + 8 * day) groups.week.push(item)
    else groups.later.push(item)
  }
  const byDue = (a, b) => Date.parse(a.due || '') - Date.parse(b.due || '') || 0
  for (const key of ['overdue', 'today', 'week', 'later']) groups[key].sort(byDue)
  return groups
}
