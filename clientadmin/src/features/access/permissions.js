// Helpers for presenting the permission catalog (`<service>.<entity>.<action>`) and
// computing what a user effectively ends up with from presets + direct grants.

const titleCase = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

export const SERVICE_LABELS = {
  identity: 'Identity & access',
  revenue: 'Revenue',
  delivery: 'Projects & tasks',
  control: 'Approvals & SLAs',
  documents: 'Documents',
  inventory: 'Inventory',
  people: 'People (HR)',
  management: 'Planning & performance',
  assets: 'Assets',
  finance: 'Expenses, investments & the books',
  insight: 'Insight & dashboards',
  communication: 'Email',
}

export const ENTITY_LABELS = {
  user: 'Users',
  user_permission: 'User permissions',
  role: 'Roles',
  role_assignment: 'Role presets on users',
  org_unit: 'Company structure',
  calendar: 'Calendars',
  field_definition: 'Custom fields',
  vertical_pack: 'Vertical packs',
  session: 'Sign-in sessions',
  audit_log: 'Security audit log',
  // People (HR)
  employee: 'Employees',
  worker: 'Employees',
  recruitment: 'Recruitment',
  attendance: 'Attendance',
  leave: 'Leaves',
  compensation: 'Pay and compensation',
  role_change: 'Promotions, demotions and transfers',
  separation: 'Offboarding',
  job_description: 'Job descriptions',
  appraisal: 'Appraisals',
  training: 'Training',
  letter: 'HR letters',
  discipline: 'Disciplinary cases and warnings',
  employee_file: 'Education, certificates and documents',
  verification: 'Background verification',
  skill: 'Skills',
  // Revenue, named as in the sidebar.
  client: 'Customers',
  key_account: 'Key accounts',
  market_segment: 'Market segments',
  client_service: 'Client subscriptions',
  lead: 'Leads',
  prospect: 'Prospects (new businesses to approach)',
  opportunity: 'Opportunities',
  quotation: 'Quotations',
  contract: 'Contracts',
  offering: 'Offerings',
  amc: 'AMCs (Maintenance contracts)',
  amc_plan: 'AMC plans & options',
  activity: 'Calls, meetings & notes',
  invoice: 'Invoices',
  gateway: 'Online payments (Razorpay)',
  payment: 'Payments',
  collection: 'Collections',
  tax: 'Tax setup',
  billing_schedule: 'Billing schedules',
  tds_receivable: 'TDS withheld by customers',
  deal: 'Deals',
  tender: 'Tenders & bids',
  // Delivery: the backend's "work units" are projects.
  work_unit: 'Projects',
  change_request: 'Change requests',
  task: 'Tasks',
  time_entry: 'Logged time',
  performance: 'Performance figures',
  handover: 'Handovers',
  template: 'Project & task setup',
  workflow: 'Workflows',
  support: 'Support desk & SLA',
  knowledge: 'Knowledge base',
  dev: 'Software development',
  qa: 'QA & testing',
  // Control.
  approval: 'Approvals',
  sla: 'SLAs',
  // Documents.
  document: 'Documents',
  category: 'Document categories',
  // Inventory (the Fixly backend).
  device: 'Devices',
  setup: 'Inventory setup: customers, sites, zones, stores',
  catalog: 'Device models & vendors',
  cost: 'Prices & costs',
  purchase_order: 'Purchase orders',
  goods_receipt: 'Goods receipts',
  stock_transfer: 'Stock transfers',
  warranty: 'Warranties',
  issue: 'Device issues & visits',
  replacement: 'Replacements',
  repair_order: 'Repairs & RMAs',
  disposal: 'Disposals',
  maintenance_plan: 'Maintenance plans',
  report: 'Inventory reports',
  // Each service's company-wide totals, read by the CEO Command Center.
  summary: 'Company-wide totals (MIS)',
  ceo_dashboard: 'MIS',
  retainers: 'Recurring revenue page',
  project_profit: 'Project profit',
  // Insight: the audit trail and analytics.
  audit: 'Audit trail',
  analytics: 'Analytics dashboards & metrics',
  alert: 'Metric alerts',
  policy: 'Policies & SOPs',
  compliance: 'Risk, compliance & audit',
  infra: 'IT infrastructure & helpdesk',
  vault: 'Secrets vault',
  corrective_action: 'KPI corrective actions',
  meeting: 'Meetings & minutes',
  committee: 'Committees',
  // Finance: operating expenses, investments and income outside sales.
  expense: 'Operating expenses (rent, travel, marketing…)',
  investment: 'Investments & other income',
  ledger: 'The books: accounts, entries, trial balance, opening balances',
  journal: 'Manual journal entries',
  bank: 'Banking & reconciliation',
  vendor: 'Vendors',
  bill: 'Bills & vendor payments',
  statutory: 'Statutory payments (TDS, PF, ESI, PT)',
  period: 'Closing and reopening months',
  // Communication: Mail Controller, outbound email, and company announcements.
  mail_account: 'Mail accounts (SMTP)',
  mail: 'Email',
  mail_log: 'Sent email log',
  announcement: 'Announcements',
}

// Where two services use the same entity name for different things: `<service>.<entity>` wins.
const SERVICE_ENTITY_LABELS = {
  'assets.setup': 'Asset categories, types & vendors',
  'finance.setup': 'Expense categories & approval limit',
  'insight.report': 'Analytics reports',
}

export function parseCode(code) {
  const [service, entity, action] = code.split('.')
  return { service, entity: action ? entity : service, action: action ?? entity }
}

export const actionLabel = (code) => titleCase(parseCode(code).action)
export const entityLabel = (entity, service) =>
  (service && SERVICE_ENTITY_LABELS[`${service}.${entity}`]) || ENTITY_LABELS[entity] || titleCase(entity)
export const serviceLabel = (service) => SERVICE_LABELS[service] || titleCase(service)

// Codes still in the catalog that no screen uses any more (vertical packs gave way to
// per-form custom fields): the editors leave them out.
const UNUSED_ENTITIES = new Set(['vertical_pack'])

// [{ service, entities: [{ entity, permissions: [catalogItem] }] }] in catalog order.
export function groupCatalog(catalog) {
  const services = new Map()
  for (const perm of catalog) {
    const { entity } = parseCode(perm.code)
    if (UNUSED_ENTITIES.has(entity)) continue
    if (!services.has(perm.service)) services.set(perm.service, new Map())
    const entities = services.get(perm.service)
    if (!entities.has(entity)) entities.set(entity, [])
    entities.get(entity).push(perm)
  }
  return [...services].map(([service, entities]) => ({
    service,
    entities: [...entities].map(([entity, permissions]) => ({ entity, permissions })),
  }))
}

// Units sorted as a tree (by materialized path) with their depth for indentation.
export function unitTree(units) {
  return [...units]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((u) => ({ ...u, depth: Math.max(0, u.path.split('/').filter(Boolean).length - 1) }))
}

export function scopeLabel(unitId, unitsById, selfOnly) {
  const where = unitId ? `${unitsById[unitId]?.name || 'Unknown place'} and below` : 'Whole company'
  return selfOnly ? `${where} · own records only` : where
}

// Same merge rule as the backend: one grant per (code, unit); self-only only if every
// source is self-only. Applied roles are already expanded into `permissions`.
// Returns [{ code, scope_unit_id, self_only, sources: [label] }].
export function effectiveAccess({ permissions }) {
  const merged = new Map()
  for (const perm of permissions) {
    const key = `${perm.code}|${perm.scope_unit_id || ''}`
    const source = perm.source_role ? `${perm.source_role} role` : 'Direct'
    const existing = merged.get(key)
    if (existing) {
      existing.self_only = existing.self_only && perm.self_only
      if (!existing.sources.includes(source)) existing.sources.push(source)
    } else {
      merged.set(key, { code: perm.code, scope_unit_id: perm.scope_unit_id || null, self_only: perm.self_only, sources: [source] })
    }
  }
  return [...merged.values()].sort((a, b) => a.code.localeCompare(b.code))
}

// ---- Role presets in the editor ----
// A preset is { key, role_id, scope_unit_id, self_only }. While a preset is applied the user
// holds every permission of its role in its scope (the server expands presets the same way),
// so each permission it added is tagged with its `preset_key`.

const sameScope = (a, b) => (a.scope_unit_id || null) === (b.scope_unit_id || null)
const grants = (rolesById, preset, code) => Boolean(rolesById[preset.role_id]?.permissions.includes(code))

// Whether `perm` gives what `preset` needs for `perm.code`: same scope, at least as broad.
const satisfies = (perm, preset) => sameScope(perm, preset) && (preset.self_only || !perm.self_only)

export const samePresetScope = (a, b) => a.role_id === b.role_id && sameScope(a, b)

// Adds `preset` and every permission of its role the user doesn't already hold there.
// A permission already held more narrowly is widened, as the server would.
export function applyPreset(value, preset, rolesById, newKey) {
  const role = rolesById[preset.role_id]
  if (!role) return value
  const permissions = value.permissions.map((p) =>
    grants(rolesById, preset, p.code) && sameScope(p, preset) && p.self_only && !preset.self_only ? { ...p, self_only: false } : p
  )
  const added = role.permissions
    .filter((code) => !permissions.some((p) => p.code === code && sameScope(p, preset)))
    .map((code) => ({
      key: newKey(),
      code,
      scope_unit_id: preset.scope_unit_id || null,
      self_only: preset.self_only,
      source_role: role.code,
      preset_key: preset.key,
    }))
  return { presets: [...value.presets, preset], permissions: [...permissions, ...added] }
}

// Takes a preset off. What it added goes too, except permissions another remaining preset
// also grants in that scope: those stay, credited to that role, at its level.
export function removePresets(value, keys, rolesById) {
  const gone = new Set(keys)
  const rest = value.presets.filter((p) => !gone.has(p.key))
  const permissions = value.permissions.flatMap((perm) => {
    if (!gone.has(perm.preset_key)) return [perm]
    const other = rest.find((p) => sameScope(p, perm) && grants(rolesById, p, perm.code))
    if (!other) return []
    return [{ ...perm, self_only: other.self_only, preset_key: other.key, source_role: rolesById[other.role_id].code }]
  })
  return { presets: rest, permissions }
}

// Moves a preset to another scope or level: its permissions move with it.
export function updatePreset(value, key, patch, rolesById, newKey) {
  const preset = value.presets.find((p) => p.key === key)
  if (!preset) return value
  return applyPreset(removePresets(value, [key], rolesById), { ...preset, ...patch }, rolesById, newKey)
}

// Adds the permissions a preset's role gained after it was applied. Returns the new value
// and, per preset, the codes added, so the editor can say so before it's saved.
export function syncPresets(value, rolesById, newKey) {
  let next = { ...value, presets: [] }
  const changes = []
  for (const preset of value.presets) {
    const before = next.permissions.length
    next = applyPreset(next, preset, rolesById, newKey)
    const codes = next.permissions.slice(before).map((p) => p.code)
    if (codes.length) changes.push({ preset, codes })
  }
  // A preset whose role is unknown here is kept untouched.
  next.presets = value.presets
  return { value: next, changes }
}

// After a permission is edited on its own: a preset that is no longer fully held is taken
// off (its permissions stay as they are), otherwise saving would put the permission back.
// Returns the new value and the presets taken off.
export function pruneUnheldPresets(value, rolesById) {
  const dropped = value.presets.filter((preset) => {
    const role = rolesById[preset.role_id]
    return role && !role.permissions.every((code) => value.permissions.some((p) => p.code === code && satisfies(p, preset)))
  })
  if (!dropped.length) return { value, dropped }
  const gone = new Set(dropped.map((p) => p.key))
  return {
    value: {
      presets: value.presets.filter((p) => !gone.has(p.key)),
      permissions: value.permissions.map((p) => (gone.has(p.preset_key) ? { ...p, preset_key: undefined } : p)),
    },
    dropped,
  }
}

// Request body pieces for POST /users and PUT /users/{id}/permissions. Every permission
// names the role it came from. `role_assignments` is the user's complete set of presets;
// with `includePresets: false` it is left out, so the server keeps the presets it has.
export function toRequestAccess({ presets, permissions }, { includePresets = true } = {}) {
  return {
    ...(includePresets
      ? {
          role_assignments: presets.map((p) => ({
            role_id: p.role_id,
            scope_unit_id: p.scope_unit_id || null,
            self_only: p.self_only,
            ...(p.valid_to ? { valid_to: p.valid_to } : {}),
          })),
        }
      : {}),
    permissions: permissions.map((p) => ({
      code: p.code,
      scope_unit_id: p.scope_unit_id || null,
      self_only: p.self_only,
      ...(p.valid_to ? { valid_to: p.valid_to } : {}),
      ...(p.source_role ? { source_role_code: p.source_role } : {}),
    })),
  }
}

// For someone People manages, what this save adds or changes is extra access: it ends on `endsOn`. What was
// there and is sent back unchanged keeps its own end date (job access has none), as Identity checks.
export function withExtraAccessEnd(body, grants, assignments, endsOn) {
  const validTo = new Date(`${endsOn}T23:59:00`).toISOString()
  const held = new Map(grants.map((g) => [`${g.code}|${g.scope_unit?.id || ''}`, g]))
  const applied = assignments.map((a) => `${a.role.id}|${a.scope_unit?.id || ''}|${a.self_only}`)
  return {
    ...body,
    permissions: body.permissions.map((p) => {
      const before = held.get(`${p.code}|${p.scope_unit_id || ''}`)
      return before && before.self_only === p.self_only ? p : { ...p, valid_to: validTo }
    }),
    ...(body.role_assignments
      ? {
          role_assignments: body.role_assignments.map((r) =>
            applied.includes(`${r.role_id}|${r.scope_unit_id || ''}|${r.self_only}`) ? r : { ...r, valid_to: validTo },
          ),
        }
      : {}),
  }
}

// ---------- Everyday abilities ----------
// A role in plain words: the things people ask "can they …?" about, each standing for a few permission
// codes. Used to show what a role can do and to tick the usual set in one click. Codes the catalog does
// not have are ignored, so a missing one never breaks a row; the full permission list stays the truth.
export const ABILITIES = [
  { key: 'tasks', label: 'Create and assign tasks', codes: ['delivery.task.write'] },
  { key: 'review', label: 'Check work: approve or send it back', codes: ['delivery.task.review'] },
  { key: 'request', label: 'Ask other teams for work', codes: ['delivery.task.request'] },
  { key: 'projects', label: 'Run projects', codes: ['delivery.work_unit.write'] },
  { key: 'project_setup', label: 'Set projects up from their team’s template (team heads)', codes: ['delivery.work_unit.install_template'] },
  { key: 'handover', label: 'Hand work over to another team', codes: ['delivery.handover.write'] },
  { key: 'performance', label: 'See anyone’s performance figures and activity', codes: ['delivery.performance.read'] },
  { key: 'setup', label: 'Set up departments, task types and workflows', codes: ['delivery.template.manage', 'delivery.workflow.manage', 'delivery.workflow.operate'] },
  { key: 'sales', label: 'Work enquiries, deals and customers', codes: ['revenue.lead.write', 'revenue.opportunity.write', 'revenue.client.write', 'revenue.contract.write'] },
  { key: 'campaigns', label: 'Create, launch, pause and manage ad campaigns', codes: ['revenue.campaign.read', 'revenue.campaign.manage'] },
  { key: 'quotes', label: 'Approve quotations', codes: ['revenue.quotation.approve'] },
  { key: 'billing', label: 'Send invoices and record payments', codes: ['revenue.invoice.write', 'revenue.payment.write', 'revenue.collection.write'] },
  { key: 'people', label: 'Hire and manage employees', codes: ['people.employee.manage', 'people.recruitment.manage', 'people.attendance.manage'] },
  { key: 'jobDescriptions', label: 'Write and publish job descriptions', codes: ['people.job_description.write', 'people.job_description.manage'] },
  { key: 'appraisals', label: 'Run appraisals: cycles, HR review, calibration (and see everyone’s)', codes: ['people.appraisal.manage'] },
  { key: 'training', label: 'Manage training courses, sessions, attendance and certificates', codes: ['people.training.manage'] },
  { key: 'letters', label: 'See, edit, issue and manage HR letters and templates', codes: ['people.letter.read', 'people.letter.manage'] },
  { key: 'warnings', label: 'See, open and decide disciplinary cases and warnings', codes: ['people.discipline.read', 'people.discipline.manage'] },
  { key: 'employeeFiles', label: 'See, add and manage employees’ education, certificates and additional documents', codes: ['people.employee_file.read', 'people.employee_file.manage'] },
  { key: 'verifyEmployeeFiles', label: 'Verify or reject employees’ education, certificates and additional documents', codes: ['people.employee_file.verify'] },
  { key: 'submitOwnFiles', label: 'Add and change own education, certificates and documents', codes: ['people.employee_file.submit_own'] },
  { key: 'verification', label: 'See and manage employee background verification, consent and proof files', codes: ['people.verification.read', 'people.verification.manage'] },
  { key: 'skills', label: 'Manage the skills catalogue and record employee skill levels', codes: ['management.skill.manage', 'management.resource.manage'] },
  { key: 'leave', label: 'Approve leave', codes: ['people.leave.approve'] },
  { key: 'expenses', label: 'Record expenses', codes: ['finance.expense.write'] },
  { key: 'expenseApproval', label: 'Approve expenses', codes: ['finance.expense.approve'] },
  { key: 'books', label: 'Keep the books: accounts, journal entries, opening balances and closing months', codes: ['finance.ledger.read', 'finance.ledger.manage', 'finance.journal.write', 'finance.period.close'] },
  { key: 'assets', label: 'Manage assets and stock', codes: ['assets.asset.write', 'inventory.device.write', 'inventory.purchase_order.write'] },
  { key: 'vault', label: 'Store and share passwords and keys', codes: ['assets.vault.write', 'assets.vault.manage'] },
  { key: 'documents', label: 'Upload and share documents', codes: ['document.upload', 'document.share'] },
  { key: 'mailAccounts', label: 'Set up mail accounts and choose who sends from them', codes: ['communication.mail_account.manage'] },
  { key: 'announcements', label: 'Post and manage company announcements', codes: ['communication.announcement.post', 'communication.announcement.manage'] },
  { key: 'users', label: 'Invite people and manage roles', codes: ['identity.user.create', 'identity.user.update', 'identity.role.create', 'identity.role.update'] },
  { key: 'ceo', label: 'See the MIS', codes: ['insight.ceo_dashboard.read'] },
  { key: 'ceoMoney', label: 'See money figures on the MIS', codes: ['insight.ceo_dashboard.financials'] },
  { key: 'retainers', label: 'See every recurring customer, monthly recurring revenue and its billing', codes: ['insight.retainers.read'] },
  { key: 'projectProfit', label: "See projects' costs and profit month by month", codes: ['insight.project_profit.read'] },
]

// One row per person for "who has what": the roles their access comes from, whether they also hold
// access given to them directly, and the everyday abilities it adds up to. `permissionsByUser` maps a
// user id to their effective permissions (GET /users/{id}/permissions); a person whose access could
// not be read has `loaded: false` and is never shown as having nothing.
export function peopleAccess(users, permissionsByUser, catalogCodes, roleNames = {}) {
  return users.map((user) => {
    const perms = permissionsByUser[user.id]
    if (!perms) return { user, loaded: false, roles: [], extra: false, abilities: [] }
    const codes = new Set(perms.map((p) => p.code))
    const roles = [...new Set(perms.filter((p) => p.source_role).map((p) => p.source_role))].map((code) => roleNames[code] || code)
    return {
      user,
      loaded: true,
      roles,
      extra: perms.some((p) => !p.source_role),
      abilities: abilitiesFor(codes, catalogCodes).filter((a) => a.state !== 'none'),
    }
  })
}

// Each ability as 'all' (every code of it is held), 'some' or 'none', for a set of held codes.
// Abilities none of whose codes exist in the catalog are left out.
export function abilitiesFor(held, catalogCodes) {
  const have = held instanceof Set ? held : new Set(held)
  const known = catalogCodes instanceof Set ? catalogCodes : new Set(catalogCodes)
  return ABILITIES.map((ability) => {
    const codes = ability.codes.filter((c) => known.has(c))
    const n = codes.filter((c) => have.has(c)).length
    return { ...ability, codes, state: codes.length === 0 ? 'unavailable' : n === codes.length ? 'all' : n > 0 ? 'some' : 'none' }
  }).filter((a) => a.state !== 'unavailable')
}
