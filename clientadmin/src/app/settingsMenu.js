// The sidebar's grouped sections (no React, tested in tests/settings_menu.test.mjs). Only the menu
// is arranged here: every page keeps its own route, and search, the guide and the home directory
// still list each one.

// The two places that set up how work is done, shown as tabs on each of those pages.
export const WORK_TABS = [
  ['/task-types', 'Task types'],
  ['/project-templates', 'Project templates'],
]

// The sections follow the Fillip enterprise plan: its groups (page 1) and, as sub-headings, its
// module names. `as` folds a group's pages into one entry.
export const GOVERNANCE_GROUPS = [
  { label: 'Corporate Governance', paths: ['/organizations', '/org-units', '/approvals/policies'] },
  { label: 'Strategic Planning', paths: ['/planning', '/kpis', '/initiatives', '/meetings', '/committees', '/roadmap', '/budgets'] },
  { label: 'Policy & SOP', paths: ['/policies'] },
  { label: 'Enterprise Risk & Compliance', paths: ['/compliance'] },
]

export const COMMERCIAL_GROUPS = [
  { label: 'Marketing', paths: ['/marketing/campaigns'] },
  { label: 'CRM & Leads', paths: ['/leads', '/prospects', '/settings/prospecting'] },
  { label: 'Sales & Revenue', paths: ['/opportunities', '/offerings', '/tenders'] },
  { label: 'Customers & Accounts', paths: ['/customers', '/market-segments', '/contracts'] },
]

export const MONEY_GROUPS = [
  { label: 'Overview', paths: ['/money', '/money/reports'] },
  { label: 'Sales', paths: ['/invoices', '/billing-schedules', '/payments', '/collections', '/subscriptions', '/retainers'] },
  { label: 'Purchases', paths: ['/bills', '/recurring-bills', '/pay-bills', '/vendor-credits', '/expenses', '/vendors', '/service-providers'] },
  { label: 'Banking', paths: ['/banking'] },
  { label: 'Accounting', paths: ['/books', '/fixed-assets', '/investments', '/statutory-payments', '/tax-filing'] },
  { label: 'Reports', paths: ['/subscriptions/reports', '/tax-reports'] },
  { label: 'Settings', paths: ['/finance-setup', '/tax-setup', '/online-payments', '/accountant-access'] },
]

export const PROJECT_GROUPS = [
  { label: 'Project Portfolio & PMO', paths: ['/projects', '/lessons', '/project-templates', '/dev', '/qa'] },
  // Tasks and requests sit in Employee Self-Service for everyone else; a company leader, whose
  // self-service comes last, finds them here (the first section listing a page takes it).
  { label: 'Task & Work Management', paths: ['/tasks', '/requests', '/work-report'] },
  // How work is set up, in one place: what kinds of task there are, their checklists, whole-project
  // plans, and each department's readiness. The four pages also link to each other as tabs.
  { label: 'Work setup', paths: ['/task-types', '/playbooks', '/department-setup'] },
]

export const BUSINESS_GROUPS = [
  { label: 'Client segments', paths: ['/business/private', '/business/international', '/business/government'] },
]

export const CORPORATE_GROUPS = [
  // One HR flow, in order: hire, people, grow, time and leave, pay, exit.
  { label: '1. Hiring', paths: ['/people/jobs', '/people/interviews'] },
  { label: '2. People', paths: ['/users', '/people/org-chart', '/people/designations', '/people/job-description-templates', '/people/post-report', '/people/letters', '/people/letter-templates', '/people/warnings'] },
  { label: '3. Role & growth', paths: ['/people/appraisals', '/people/training', '/people/skills', '/people/role-changes', '/people/approvals'] },
  { label: '4. Time & leave', paths: ['/people/attendance', '/people/leaves', '/people/shifts', '/calendars', '/capacity'] },
  { label: '5. Pay', paths: ['/people/payroll'] },
  { label: '6. Exit', paths: ['/people/offboarding'] },
  { label: 'Procurement & Vendors', paths: ['/inventory/purchase-orders', '/inventory/catalog'] },
]

export const TECHNOLOGY_GROUPS = [
  { label: 'Inventory & Assets', paths: ['/assets', '/inventory/stock', '/inventory/devices', '/inventory/transfers', '/inventory/disposals'] },
  { label: 'IT Infrastructure & DevOps', paths: ['/it-infra'] },
  { label: 'Security & Compliance', paths: ['/vault', '/roles', '/audit-log'] },
]

export const CUSTOMER_GROUPS = [
  { label: 'Support & AMC', paths: ['/amc', '/amc/plans', '/amc/declined', '/support', '/knowledge', '/inventory/issues', '/inventory/repairs', '/settings/amc'] },
  { label: 'Documents & Knowledge', paths: ['/documents', '/document-categories'] },
  { label: 'Business Intelligence', paths: ['/insights', '/reports', '/forecasting', '/inventory/reports'] },
]

export const pathsOf = (groups) => groups.flatMap((group) => group.paths)

// Whoever may open the CEO Command Center runs the company: their menu starts with the plan's
// "CEO & Executive Control", and their own self-service follows near the end, folded.
const LEADER_TOP = ['/ceo', '/', '/team-dashboard', '/approvals']

export function sectionsFor(sections, items) {
  if (!items.some((item) => item.to === '/ceo')) return sections

  const top = { id: 'overview', label: 'CEO & Executive Control', startsOpen: true, hint: 'The company, and what needs your decision', paths: LEADER_TOP }
  const own = sections.find((section) => section.id === 'work')
  const self = { ...own, startsOpen: false, paths: own.paths.filter((path) => !LEADER_TOP.includes(path)) }
  const middle = sections.filter((section) => !['work', 'settings', 'help'].includes(section.id))
  const last = sections.filter((section) => ['settings', 'help'].includes(section.id))
  return [top, ...middle, self, ...last]
}

// The sidebar rows of a section: headings and links. `items` are the pages the person may open.
// A page in no group lands under the last one, so a new page is never hidden.
export function sidebarRows(items, groups) {
  const link = (item) => ({ item, label: item.label, paths: [item.to] })
  if (!groups) return items.map(link)

  const listed = new Set(groups.flatMap((group) => group.paths))
  return groups.flatMap((group, index) => {
    const own = items.filter((item) => group.paths.includes(item.to))
    // Unlisted pages keep their own names: they are never folded into the group's one entry.
    const extra = index === groups.length - 1 ? items.filter((item) => !listed.has(item.to)) : []
    if (own.length + extra.length === 0) return []
    const folded = group.as && own.length > 1 ? [{ item: own[0], label: group.as, paths: own.map((item) => item.to) }] : own.map(link)
    const links = [...folded, ...extra.map(link)]
    return group.label ? [{ heading: group.label }, ...links] : links
  })
}
