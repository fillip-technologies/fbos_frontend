// Multi-level workspace navigation tree (pure data & helpers, no React).
// Tested directly in tests/workspaces.test.mjs with Node's test runner.
//
// Shape:
//   WORKSPACES = [{ id, label, hint, openFor?, sections: [{ id, label, hint, icon, groups: [{ label?, paths }] }] }]
//
// Five pages are listed in Home and again in their owning workspace so individual contributors
// find them at home while company leaders (who may open /ceo) find them with the rest of the team.
import { ACCESS } from '../features/auth/access.js'

export const LEADER_HOME_SKIPS = new Set([
  '/tasks',
  '/requests',
  '/work-report',
  '/people/leaves',
  '/policies',
])

export const INTENTIONAL_DUPLICATES = LEADER_HOME_SKIPS

export const FALLBACK_WORKSPACE_ID = 'settings'
export const FALLBACK_SECTION_ID = 'data'

export const WORKSPACES = [
  {
    id: 'home',
    label: 'Home',
    hint: 'Your dashboards, pending decisions, daily work and employment records.',
    sections: [
      {
        id: 'overview',
        label: 'Overview',
        hint: 'Dashboards, approvals and company announcements.',
        icon: 'layout-dashboard',
        groups: [
          { paths: ['/ceo', '/', '/team-dashboard', '/approvals', '/announcements'] },
        ],
      },
      {
        id: 'mywork',
        label: 'My work',
        hint: 'Tasks, requests, reports, email and interviews on your plate.',
        icon: 'check-square',
        groups: [
          { paths: ['/tasks', '/requests', '/performance/me', '/work-report', '/mail', '/people/interviews'] },
        ],
      },
      {
        id: 'me',
        label: 'My employment',
        hint: 'Your job, leave, pay slips and personal employment papers.',
        icon: 'user-check',
        groups: [
          { label: 'Job', paths: ['/people/my-job', '/people/my-appraisal', '/people/my-training', '/people/leaves', '/policies'] },
          { label: 'Pay', paths: ['/people/my-payslips', '/people/my-salary'] },
          { label: 'My papers', paths: ['/people/my-letters', '/people/my-education', '/people/my-documents', '/people/my-verification'] },
        ],
      },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    hint: 'Leads, opportunities, customers and client segments.',
    openFor: ACCESS.manageLeads,
    sections: [
      {
        id: 'leads',
        label: 'CRM & leads',
        hint: 'Enquiries, prospecting and marketing campaigns.',
        icon: 'megaphone',
        groups: [
          { paths: ['/leads', '/prospects', '/marketing/campaigns'] },
        ],
      },
      {
        id: 'deals',
        label: 'Sales & revenue',
        hint: 'Opportunities, tenders and what you sell.',
        icon: 'target',
        groups: [
          { paths: ['/opportunities', '/tenders', '/offerings'] },
        ],
      },
      {
        id: 'customers',
        label: 'Customers',
        hint: 'Accounts, onboarding contracts and market segments.',
        icon: 'building',
        groups: [
          { paths: ['/customers', '/contracts', '/market-segments'] },
        ],
      },
      {
        id: 'segments',
        label: 'Client segments',
        hint: 'Revenue and client breakdowns by segment.',
        icon: 'globe',
        groups: [
          { paths: ['/business/private', '/business/international', '/business/government'] },
        ],
      },
    ],
  },
  {
    id: 'projects',
    label: 'Projects',
    hint: 'Project delivery, tasks, requests and team capacity.',
    sections: [
      {
        id: 'portfolio',
        label: 'Project portfolio',
        hint: 'Active projects, lessons learned and delivery tracking.',
        icon: 'folder',
        groups: [
          { paths: ['/projects', '/lessons', '/dev', '/qa'] },
        ],
      },
      {
        id: 'tasks',
        label: 'Tasks & capacity',
        hint: 'Tasks, team requests, weekly reports and workload.',
        icon: 'clipboard',
        groups: [
          { paths: ['/tasks', '/requests', '/work-report', '/capacity'] },
        ],
      },
    ],
  },
  {
    id: 'money',
    label: 'Money',
    hint: 'Invoicing, bills, banking, accounting and financial reports.',
    openFor: ACCESS.books,
    sections: [
      {
        id: 'overview',
        label: 'Overview',
        hint: 'Cash position, balances and financial reports.',
        icon: 'wallet',
        groups: [
          { paths: ['/money', '/money/reports'] },
        ],
      },
      {
        id: 'sales',
        label: 'Sales',
        hint: 'Customer billing, payments, collections and subscriptions.',
        icon: 'receipt',
        groups: [
          { paths: ['/invoices', '/billing-schedules', '/payments', '/collections', '/subscriptions', '/retainers'] },
        ],
      },
      {
        id: 'purchases',
        label: 'Purchases',
        hint: 'Vendor bills, running expenses and supplier accounts.',
        icon: 'shopping-bag',
        groups: [
          { label: 'Bills', paths: ['/bills', '/recurring-bills', '/pay-bills', '/vendor-credits', '/expenses'] },
          { label: 'Vendors', paths: ['/vendors', '/service-providers'] },
        ],
      },
      {
        id: 'accounts',
        label: 'Banking & accounting',
        hint: 'Bank accounts, ledger books, assets and tax filings.',
        icon: 'landmark',
        groups: [
          { label: 'Banking', paths: ['/banking'] },
          { label: 'Accounting', paths: ['/books', '/fixed-assets', '/investments'] },
          { label: 'Tax', paths: ['/statutory-payments', '/tax-filing'] },
        ],
      },
      {
        id: 'reports',
        label: 'Reports',
        hint: 'Recurring revenue, renewals and tax reports.',
        icon: 'bar-chart',
        groups: [
          { paths: ['/subscriptions/reports', '/tax-reports'] },
        ],
      },
    ],
  },
  {
    id: 'people',
    label: 'People',
    hint: 'Hiring, employees, growth, attendance, payroll and exits.',
    sections: [
      {
        id: 'hiring',
        label: 'Hiring',
        hint: 'Open roles, applicants and recruitment progress.',
        icon: 'briefcase',
        groups: [
          { paths: ['/people/jobs'] },
        ],
      },
      {
        id: 'staff',
        label: 'Employees',
        hint: 'Employee directory, org chart, letters and warnings.',
        icon: 'users',
        groups: [
          { label: 'Directory', paths: ['/users', '/people/org-chart', '/people/post-report'] },
          { label: 'Letters & conduct', paths: ['/people/letters', '/people/warnings'] },
        ],
      },
      {
        id: 'growth',
        label: 'Role & growth',
        hint: 'Appraisals, training, skills and role changes.',
        icon: 'trending-up',
        groups: [
          { paths: ['/people/appraisals', '/people/training', '/people/skills', '/people/role-changes'] },
        ],
      },
      {
        id: 'time',
        label: 'Time & leave',
        hint: 'Daily attendance and team leave requests.',
        icon: 'clock',
        groups: [
          { paths: ['/people/attendance', '/people/leaves'] },
        ],
      },
      {
        id: 'pay',
        label: 'Pay',
        hint: 'Salaries, payroll runs and reimbursements.',
        icon: 'credit-card',
        groups: [
          { paths: ['/people/payroll'] },
        ],
      },
      {
        id: 'exit',
        label: 'Exit',
        hint: 'Notice periods, handovers and final settlements.',
        icon: 'user-minus',
        groups: [
          { paths: ['/people/offboarding'] },
        ],
      },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    hint: 'Assets, stock, purchasing, customer support and IT security.',
    openFor: ACCESS.manageAssets,
    sections: [
      {
        id: 'assets',
        label: 'Inventory & assets',
        hint: 'Equipment, stock locations, devices, transfers and disposals.',
        icon: 'box',
        groups: [
          { paths: ['/assets', '/inventory/stock', '/inventory/devices', '/inventory/transfers', '/inventory/disposals'] },
        ],
      },
      {
        id: 'buying',
        label: 'Procurement',
        hint: 'Purchase orders, product models and vendors.',
        icon: 'shopping-cart',
        groups: [
          { paths: ['/inventory/purchase-orders', '/inventory/catalog'] },
        ],
      },
      {
        id: 'support',
        label: 'Support & AMC',
        hint: 'Tickets, help articles, device faults and maintenance contracts.',
        icon: 'life-buoy',
        groups: [
          { label: 'Support', paths: ['/support', '/knowledge', '/inventory/issues', '/inventory/repairs'] },
          { label: 'AMC', paths: ['/amc', '/amc/plans', '/amc/declined'] },
        ],
      },
      {
        id: 'it',
        label: 'IT & security',
        hint: 'Infrastructure, domains, SSL certificates and shared secrets.',
        icon: 'shield-lock',
        groups: [
          { paths: ['/it-infra', '/vault'] },
        ],
      },
    ],
  },
  {
    id: 'company',
    label: 'Company',
    hint: 'Goals, meetings, policies, documents and company insights.',
    openFor: ACCESS.deliverySetup,
    sections: [
      {
        id: 'strategy',
        label: 'Strategic planning',
        hint: 'Goals, KPIs, initiatives, budgets and governance meetings.',
        icon: 'compass',
        groups: [
          { label: 'Goals', paths: ['/planning', '/kpis', '/initiatives', '/roadmap', '/budgets'] },
          { label: 'Meetings', paths: ['/meetings', '/committees'] },
        ],
      },
      {
        id: 'policy',
        label: 'Policy & compliance',
        hint: 'Company policies, procedures, risk register and audits.',
        icon: 'file-check',
        groups: [
          { paths: ['/policies', '/compliance'] },
        ],
      },
      {
        id: 'documents',
        label: 'Documents',
        hint: 'Files attached across the company in one place.',
        icon: 'files',
        groups: [
          { paths: ['/documents'] },
        ],
      },
      {
        id: 'insight',
        label: 'Insights & reports',
        hint: 'Comparisons, analytics reports, forecasts and inventory figures.',
        icon: 'line-chart',
        groups: [
          { paths: ['/insights', '/reports', '/forecasting', '/inventory/reports'] },
        ],
      },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    hint: 'Company setup, access rules, workflows, HR, finance and data.',
    openFor: ACCESS.deliverySetup,
    sections: [
      {
        id: 'company',
        label: 'Company setup',
        hint: 'Companies, org units, business lines and calendars.',
        icon: 'building-cog',
        groups: [
          { paths: ['/organizations', '/org-units', '/verticals', '/calendars'] },
        ],
      },
      {
        id: 'access',
        label: 'Access & approvals',
        hint: 'Roles, security logs and approval rules.',
        icon: 'key',
        groups: [
          { label: 'Access', paths: ['/roles', '/audit-log'] },
          { label: 'Approvals', paths: ['/approvals/policies', '/people/approvals'] },
        ],
      },
      {
        id: 'sales',
        label: 'Sales & service setup',
        hint: 'Prospecting limits and maintenance contract options.',
        icon: 'sliders',
        groups: [
          { label: 'Sales', paths: ['/settings/prospecting'] },
          { label: 'Service', paths: ['/settings/amc'] },
        ],
      },
      {
        id: 'work',
        label: 'Work setup',
        hint: 'Task types, project templates, checklists and automatic tasks.',
        icon: 'workflow',
        groups: [
          { paths: ['/task-types', '/project-templates', '/playbooks', '/automatic-tasks', '/department-setup'] },
        ],
      },
      {
        id: 'hr',
        label: 'HR setup',
        hint: 'Designations, job description templates, letter templates and shifts.',
        icon: 'id-card',
        groups: [
          { paths: ['/people/designations', '/people/job-description-templates', '/people/letter-templates', '/people/shifts'] },
        ],
      },
      {
        id: 'money',
        label: 'Money setup',
        hint: 'Finance preferences, tax rates, online payments and accountant access.',
        icon: 'settings-coin',
        groups: [
          { paths: ['/finance-setup', '/tax-setup', '/online-payments', '/accountant-access'] },
        ],
      },
      {
        id: 'messages',
        label: 'Messages & integrations',
        hint: 'Notifications, SMTP mail accounts and webhooks.',
        icon: 'mail-cog',
        groups: [
          { paths: ['/settings/notifications', '/mail-controller', '/webhooks'] },
        ],
      },
      {
        id: 'data',
        label: 'Forms & data',
        hint: 'Custom fields, document categories and CSV data imports.',
        icon: 'database',
        groups: [
          { paths: ['/custom-fields', '/document-categories', '/data-import'] },
        ],
      },
    ],
  },
]

// Build the permission-filtered workspace tree for the items the user may open.
// First workspace/section/group listing a path claims it, except company leaders (/ceo) skip
// LEADER_HOME_SKIPS inside Home so those five land in Projects, People and Company.
// Any allowed item listed nowhere lands in Settings > Forms & data so no new page is hidden.
export function buildWorkspaces(items, defs = WORKSPACES) {
  const byPath = new Map()
  for (const item of items) {
    if (item && typeof item.to === 'string' && !byPath.has(item.to)) {
      byPath.set(item.to, item)
    }
  }
  const isLeader = byPath.has('/ceo')
  const claimed = new Set()

  const built = defs.map((ws) => {
    const sections = ws.sections.map((sec) => {
      const groups = sec.groups.map((grp) => {
        const own = []
        for (const path of grp.paths) {
          if (ws.id === 'home' && isLeader && LEADER_HOME_SKIPS.has(path)) continue
          if (claimed.has(path)) continue
          const item = byPath.get(path)
          if (!item) continue
          claimed.add(path)
          own.push(item)
        }
        return { ...grp, items: own }
      })
      return { ...sec, groups }
    })
    return { ...ws, sections }
  })

  // Unlisted items go to Settings > Forms & data so a new page is never hidden.
  const extras = items.filter((item) => item && typeof item.to === 'string' && !claimed.has(item.to))
  if (extras.length > 0) {
    let fallbackWs = built.find((ws) => ws.id === FALLBACK_WORKSPACE_ID)
    if (!fallbackWs) {
      fallbackWs = built[built.length - 1]
    }
    if (fallbackWs) {
      let fallbackSec = fallbackWs.sections.find((sec) => sec.id === FALLBACK_SECTION_ID)
      if (!fallbackSec) {
        fallbackSec = fallbackWs.sections[fallbackWs.sections.length - 1]
      }
      if (fallbackSec) {
        const targetGroup = fallbackSec.groups[fallbackSec.groups.length - 1]
        if (targetGroup) targetGroup.items.push(...extras)
      }
    }
  }

  return built
    .map((ws) => {
      const sections = ws.sections
        .map((sec) => {
          const groups = sec.groups.filter((grp) => grp.items.length > 0)
          return { ...sec, groups, items: groups.flatMap((grp) => grp.items) }
        })
        .filter((sec) => sec.items.length > 0)
      return { ...ws, sections, items: sections.flatMap((sec) => sec.items) }
    })
    .filter((ws) => ws.items.length > 0)
}

// Find the workspace, section and item matching `path` (exact match or longest parent prefix).
export function locate(workspaces, path) {
  if (!path || !Array.isArray(workspaces)) return null
  let best = null
  for (const workspace of workspaces) {
    for (const section of workspace.sections) {
      for (const item of section.items) {
        const match = item.to === '/'
          ? path === '/'
          : path === item.to || path.startsWith(`${item.to}/`)
        if (match && (!best || item.to.length > best.item.to.length)) {
          best = { workspace, section, item }
        }
      }
    }
  }
  return best
}

// Pin helpers (stored per user id in localStorage as fbos_nav_pins:<userId>).
export const pinsStorageKey = (userId) => `fbos_nav_pins:${userId || 'anon'}`

export function togglePin(pins, path) {
  const list = Array.isArray(pins) ? pins : []
  if (!path) return list.slice()
  return list.includes(path) ? list.filter((p) => p !== path) : [...list, path]
}

export function keepAllowedPins(pins, allowed) {
  if (!Array.isArray(pins) || !allowed) return []
  const allowedSet = allowed instanceof Set ? allowed : new Set(allowed)
  const seen = new Set()
  const next = []
  for (const path of pins) {
    if (typeof path !== 'string' || seen.has(path) || !allowedSet.has(path)) continue
    seen.add(path)
    next.push(path)
  }
  return next
}
