// Central access-control rules for the console. Any organization user can sign in;
// what they see depends on who they are.
//
// Access is user-based: /auth/me returns the signed-in user's effective permission codes
// (`user.permissions`) and the role presets applied to them (`user.roles[].role_code`).
// A rule combines these conditions — every condition present must hold:
//
//   { userTypes: ['client_admin'] }            user type is one of these
//   { permissions: ['identity.user.read'] }    holds ALL of these permissions
//   { anyPermissions: ['a.b.c', 'x.y.z'] }     holds AT LEAST ONE of these permissions
//   { roles: ['team_lead', 'hr'] }             has AT LEAST ONE of these role presets applied
//
// No rule (null) means "any signed-in user". Rules are used by the sidebar (to hide items),
// the route guard (to block typed URLs) and buttons (to hide actions), so they can't drift.
//
// Client administrators are the tenant superuser: the backend lets them through every
// permission check, so they pass every rule here except a `userTypes` rule that excludes them.
// This is UX only: the backend remains the authority and rejects forbidden calls.

export const isClientAdmin = (user) => user?.user_type === 'client_admin'

// Does the user hold `permission` (in any scope)?
export function can(user, permission) {
  if (!user) return false
  if (isClientAdmin(user)) return true
  return (user.permissions || []).includes(permission)
}

// Has the role preset with this code been applied to the user?
export function hasRole(user, roleCode) {
  return (user?.roles || []).some((r) => r.role_code === roleCode)
}

export function hasAccess(user, rule) {
  if (!user) return false
  if (!rule) return true
  if (rule.userTypes && !rule.userTypes.includes(user.user_type)) return false
  if (rule.notUserTypes && rule.notUserTypes.includes(user.user_type)) return false
  if (isClientAdmin(user)) return true
  if (rule.permissions && !rule.permissions.every((p) => can(user, p))) return false
  if (rule.anyPermissions && !rule.anyPermissions.some((p) => can(user, p))) return false
  if (rule.roles && !rule.roles.some((code) => hasRole(user, code))) return false
  return true
}

// One entry per page or action; reference these from navigation.jsx, App.jsx and pages.
export const ACCESS = {
  dashboard: null,
  // A client admin has no Dashboard in the menu: their home is the MIS, and "/" sends them there
  // (the user's decision, 2026-12-23).
  dashboardInMenu: { notUserTypes: ['client_admin'] },
  profile: null,
  // Organizations and the client subscription are client-admin only on the backend too.
  organizations: { userTypes: ['client_admin'] },
  subscription: { userTypes: ['client_admin'] },
  users: { permissions: ['identity.user.read'] },
  // The Users and employees page: the user list, or the employee directory for someone who can read only that.
  usersOrPeople: { anyPermissions: ['identity.user.read', 'people.employee.read'] },
  inviteUsers: { permissions: ['identity.user.create'] },
  updateUsers: { permissions: ['identity.user.update'] },
  deactivateUsers: { permissions: ['identity.user.deactivate'] },
  viewUserAccess: { permissions: ['identity.user_permission.read'] },
  viewRolePresets: { permissions: ['identity.role_assignment.read'] },
  // Editing access needs the permission catalog too, which is part of role read access.
  manageUserAccess: { permissions: ['identity.user_permission.manage', 'identity.role.read'] },
  roles: { permissions: ['identity.role.read'] },
  createRoles: { permissions: ['identity.role.create'] },
  updateRoles: { permissions: ['identity.role.update'] },
  orgUnits: { permissions: ['identity.org_unit.read'] },
  createOrgUnit: { permissions: ['identity.org_unit.create'] },
  updateOrgUnit: { permissions: ['identity.org_unit.update'] },
  moveOrgUnit: { permissions: ['identity.org_unit.move'] },
  importOrgUnits: { permissions: ['identity.org_unit.import'] },
  calendars: { permissions: ['identity.calendar.read'] },
  createCalendar: { permissions: ['identity.calendar.create'] },
  updateCalendar: { permissions: ['identity.calendar.update'] },
  customFields: { permissions: ['identity.field_definition.read'] },
  // Saving a form's custom fields makes them live on the form at once.
  editFormFields: { permissions: ['identity.field_definition.read', 'identity.field_definition.publish'] },
  manageVerticals: { permissions: ['identity.vertical.manage'] },
  // Anyone may read the verticals list; the page is for whoever keeps it or limits fields to it.
  verticals: { anyPermissions: ['identity.vertical.manage', 'identity.field_definition.publish'] },
  // Customers (revenue). Their outside services, providers and categories have their own pair.
  customers: { permissions: ['revenue.client.read'] },
  manageCustomers: { permissions: ['revenue.client.write'] },
  importCustomers: { permissions: ['revenue.client.import'] },
  manageKeyAccounts: { permissions: ['revenue.key_account.manage'] },
  marketSegments: { anyPermissions: ['revenue.client.read', 'revenue.lead.read'] },
  manageMarketSegments: { permissions: ['revenue.market_segment.manage'] },
  marketSegmentSummary: { permissions: ['revenue.summary.read'] },
  tenders: { permissions: ['revenue.tender.read'] },
  manageTenders: { permissions: ['revenue.tender.write'] },
  clientServices: { permissions: ['revenue.client_service.read'] },
  manageClientServices: { permissions: ['revenue.client_service.write'] },
  // Sales: lead → opportunity → quotation → contract. Qualifying into a new customer also
  // needs manageCustomers; quotations follow their opportunity's access.
  leads: { permissions: ['revenue.lead.read'] },
  // Claim leads and work the ones you handle.
  manageLeads: { permissions: ['revenue.lead.write'] },
  // Sales managers: hand anyone's lead to someone else, and work any lead.
  assignLeads: { permissions: ['revenue.lead.assign'] },
  // Administrators: bring in leads from a CSV file of an earlier system.
  importLeads: { permissions: ['revenue.lead.import'] },
  // Prospects: new businesses found through Apollo, company registers and new websites. The page is also
  // hidden unless the server says prospecting is open to this company (features/prospects/useProspecting.js).
  prospects: { permissions: ['revenue.prospect.read'] },
  // Search Apollo, save, shortlist, reject, take and edit prospects, and add them as leads.
  manageProspects: { permissions: ['revenue.prospect.write'] },
  // Reveal an email (1 credit) or find a lead's contact.
  spendProspectCredits: { permissions: ['revenue.prospect.spend_credits'] },
  // Reveal a mobile number (up to 9 credits): sales managers.
  revealProspectMobile: { permissions: ['revenue.prospect.reveal_mobile'] },
  // Country rules, removing do-not-contact entries, and settling unfinished credit uses.
  manageProspecting: { permissions: ['revenue.prospect.manage'] },
  opportunities: { permissions: ['revenue.opportunity.read'] },
  manageOpportunities: { permissions: ['revenue.opportunity.write'] },
  approveQuotations: { permissions: ['revenue.quotation.approve'] },
  campaigns: { permissions: ['revenue.campaign.read'] },
  manageCampaigns: { permissions: ['revenue.campaign.manage'] },
  contracts: { permissions: ['revenue.contract.read'] },
  manageContracts: { permissions: ['revenue.contract.write'] },
  offerings: { permissions: ['revenue.offering.read'] },
  manageOfferings: { permissions: ['revenue.offering.write'] },
  amcs: { permissions: ['revenue.amc.read'] },
  manageAmcs: { permissions: ['revenue.amc.write'] },
  amcPlans: { permissions: ['revenue.amc_plan.manage'] },
  amcPlansRead: { anyPermissions: ['revenue.amc.read', 'revenue.offering.read'] },
  activities: { permissions: ['revenue.activity.read'] },
  logActivities: { permissions: ['revenue.activity.write'] },
  // Billing: invoices → payments → collections for overdue money.
  invoices: { permissions: ['revenue.invoice.read'] },
  manageInvoices: { permissions: ['revenue.invoice.write'] },
  payments: { permissions: ['revenue.payment.read'] },
  recordPayments: { permissions: ['revenue.payment.write'] },
  collections: { permissions: ['revenue.collection.read'] },
  manageCollections: { permissions: ['revenue.collection.write'] },
  // Stop expecting part of an invoice (accounting only: the GST already due is unchanged).
  writeOffInvoices: { permissions: ['revenue.invoice.write_off'] },
  // Contract billing schedules: what is ready to bill, milestones reached, billing a line.
  billingSchedules: { permissions: ['revenue.billing_schedule.read'] },
  billScheduleLines: { permissions: ['revenue.billing_schedule.write'] },
  // Tax setup: registrations, rates and rules, packs, numbering, billing settings.
  taxSetup: { permissions: ['revenue.tax.read'] },
  manageTax: { permissions: ['revenue.tax.manage'] },
  // Online payments settings: the Razorpay keys (their own permission), UPI ID and reminders (tax setup's).
  onlinePayments: { anyPermissions: ['finance.gateway.manage', 'revenue.tax.read'] },
  manageGateway: { permissions: ['finance.gateway.manage'] },
  // TDS customers withheld, until it shows in 26AS and is claimed.
  tdsReceivables: { permissions: ['revenue.tds_receivable.read'] },
  manageTdsReceivables: { permissions: ['revenue.tds_receivable.write'] },
  // Tax reports: GST owed vs cash collected (tax setup), TDS withheld (TDS receivables).
  taxReports: { anyPermissions: ['revenue.tax.read', 'revenue.tds_receivable.read'] },
  // Documents attached to records. Seeing / attaching to a record also needs that record's
  // own access (e.g. contracts / manageContracts); the documents service checks both.
  documents: { permissions: ['document.read'] },
  uploadDocuments: { permissions: ['document.upload'] },
  documentCategories: { permissions: ['document.read', 'document.category.manage'] },
  // Delivery: projects (milestones, team, risks, change requests), tasks, time, handovers and
  // workflows. Working your own task (start, submit, tick its checklist, log your time) needs
  // only `tasks`; the backend checks you are the assignee.
  projects: { permissions: ['delivery.work_unit.read'] },
  support: { permissions: ['delivery.support.read'] },
  manageSupport: { permissions: ['delivery.support.write'] },
  knowledge: { permissions: ['delivery.knowledge.read'] },
  writeKnowledge: { permissions: ['delivery.knowledge.write'] },
  manageKnowledge: { permissions: ['delivery.knowledge.manage'] },
  editKnowledge: { anyPermissions: ['delivery.knowledge.write', 'delivery.knowledge.manage'] },
  softwareDev: { permissions: ['delivery.dev.read'] },
  manageSoftwareDev: { permissions: ['delivery.dev.write'] },
  qa: { permissions: ['delivery.qa.read'] },
  manageQa: { permissions: ['delivery.qa.write'] },
  // Team dashboard: for those who give out, check or hand over a team's work (what they see is still
  // limited by delivery to the tasks they may read).
  // Everyone with tasks may be asked to check one; other approvals appear with their permissions.
  approvalsPage: { anyPermissions: ['delivery.task.read', 'revenue.quotation.approve', 'revenue.campaign.manage', 'people.leave.approve', 'people.role_change.approve', 'finance.expense.approve', 'people.compensation.manage', 'inventory.purchase_order.approve', 'inventory.stock_transfer.approve', 'inventory.repair_order.approve', 'inventory.disposal.approve', 'control.approval.read'] },
  // Deciding the approval requests Control sends to this person.
  decideRequests: { permissions: ['control.approval.read'] },
  manageApprovalPolicies: { permissions: ['control.approval.manage'] },
  teamDashboard: { anyPermissions: ['delivery.task.write', 'delivery.task.review', 'delivery.handover.write'] },
  // Anyone's and any team's performance figures and activity (a sensitive read; without it, only one's own,
  // and the average of a team one belongs to).
  performance: { permissions: ['delivery.performance.read'] },
  manageProjects: { permissions: ['delivery.work_unit.write'] },
  importProjects: { permissions: ['delivery.work_unit.import'] },
  importPayments: { permissions: ['finance.payment.import'] },
  importExpenses: { permissions: ['finance.expense.import'] },
  // Team cost files carry pay (amounts) and ask about salaries: for those who may also see project profit.
  importTeamCost: { permissions: ['delivery.work_unit.import', 'insight.project_profit.read'] },
  // "Everything in one file": anyone who may import at least one of its five kinds (each kind is checked again file by file).
  importOneFile: { anyPermissions: ['revenue.client.import', 'delivery.work_unit.import', 'finance.payment.import', 'finance.expense.import'] },
  // Set a project up from its team's template (the backend also wants the team's head or the project's manager).
  setUpProjects: { permissions: ['delivery.work_unit.install_template', 'delivery.work_unit.read'] },
  decideChangeRequests: { permissions: ['delivery.change_request.approve'] },
  tasks: { permissions: ['delivery.task.read'] },
  manageTasks: { permissions: ['delivery.task.write'] },
  // Keep your own tasks (a personal to-do list, filed under your home team); members have it.
  personalTasks: { permissions: ['delivery.task.personal'] },
  // The New task form: task managers, or anyone adding a personal task.
  createTasks: { anyPermissions: ['delivery.task.write', 'delivery.task.personal'] },
  // Ask another team for work it takes requests for, and follow your requests.
  requestWork: { permissions: ['delivery.task.request'] },
  reviewTasks: { permissions: ['delivery.task.review'] },
  everyonesTime: { permissions: ['delivery.time_entry.read'] },
  handovers: { permissions: ['delivery.handover.read'] },
  manageHandovers: { permissions: ['delivery.handover.write'] },
  deliverySetup: { permissions: ['delivery.template.manage'] },
  // Project templates: milestones → stages → tasks a team head sets a project up with (reading them is a project read).
  projectTemplates: { permissions: ['delivery.template.manage', 'delivery.work_unit.read'] },
  workflows: { permissions: ['delivery.workflow.read'] },
  // Department setup: see what each operation still needs (setting it up also needs designWorkflows).
  departmentSetup: { permissions: ['delivery.template.manage', 'delivery.workflow.read'] },
  designWorkflows: { permissions: ['delivery.workflow.manage'] },
  operateWorkflows: { permissions: ['delivery.workflow.operate'] },
  approveWorkflowSteps: { permissions: ['delivery.workflow.approve'] },
  // Inventory (the Fixly backend): devices, stock, transfers, purchasing, service. Records are
  // also limited by site for customer staff; the inventory service decides that.
  devices: { permissions: ['inventory.device.read'] },
  manageDevices: { permissions: ['inventory.device.write'] },
  inventorySetup: { permissions: ['inventory.setup.manage'] },
  inventoryCosts: { permissions: ['inventory.cost.read'] },
  deviceCatalog: { permissions: ['inventory.catalog.read'] },
  manageDeviceCatalog: { permissions: ['inventory.catalog.write'] },
  purchaseOrders: { permissions: ['inventory.purchase_order.read'] },
  managePurchaseOrders: { permissions: ['inventory.purchase_order.write'] },
  approvePurchaseOrders: { permissions: ['inventory.purchase_order.approve'] },
  receiveGoods: { permissions: ['inventory.goods_receipt.write'] },
  stockTransfers: { permissions: ['inventory.stock_transfer.read'] },
  manageStockTransfers: { permissions: ['inventory.stock_transfer.write'] },
  approveStockTransfers: { permissions: ['inventory.stock_transfer.approve'] },
  dispatchStockTransfers: { permissions: ['inventory.stock_transfer.dispatch'] },
  receiveStockTransfers: { permissions: ['inventory.stock_transfer.receive'] },
  warranties: { permissions: ['inventory.warranty.read'] },
  manageWarranties: { permissions: ['inventory.warranty.write'] },
  deviceIssues: { permissions: ['inventory.issue.read'] },
  manageDeviceIssues: { permissions: ['inventory.issue.write'] },
  assignDeviceIssues: { permissions: ['inventory.issue.assign'] },
  requestReplacements: { permissions: ['inventory.replacement.write'] },
  approveReplacements: { permissions: ['inventory.replacement.approve'] },
  repairOrders: { permissions: ['inventory.repair_order.read'] },
  manageRepairOrders: { permissions: ['inventory.repair_order.write'] },
  approveRepairOrders: { permissions: ['inventory.repair_order.approve'] },
  disposals: { permissions: ['inventory.disposal.read'] },
  manageDisposals: { permissions: ['inventory.disposal.write'] },
  approveDisposals: { permissions: ['inventory.disposal.approve'] },
  maintenancePlans: { permissions: ['inventory.maintenance_plan.read'] },
  manageMaintenancePlans: { permissions: ['inventory.maintenance_plan.write'] },
  inventoryReports: { permissions: ['inventory.report.read'] },
  // Assets (internal fixed assets, hardware, licenses, custody, maintenance, lifecycle)
  assets: { permissions: ['assets.asset.read'] },
  manageAssets: { permissions: ['assets.asset.write'] },
  assignAssets: { permissions: ['assets.asset.assign'] },
  maintainAssets: { permissions: ['assets.asset.maintain'] },
  disposeAssets: { permissions: ['assets.asset.dispose'] },
  assetsSetup: { permissions: ['assets.setup.manage'] },
  revealAssetCredentials: { permissions: ['assets.credential.reveal'] },
  itInfra: { anyPermissions: ['assets.infra.read', 'assets.infra.request', 'assets.infra.write'] },
  readItInfra: { permissions: ['assets.infra.read'] },
  requestItInfra: { anyPermissions: ['assets.infra.request', 'assets.infra.write'] },
  manageItInfra: { permissions: ['assets.infra.write'] },
  // Secrets vault: team-shared passwords, API keys, SSH keys and recovery notes.
  vault: { permissions: ['assets.vault.read'] },
  vaultWrite: { permissions: ['assets.vault.write'] },
  vaultManage: { permissions: ['assets.vault.manage'] },
  // People (HCM, ATS, employees, attendance, leaves, payroll)
  people: { permissions: ['people.employee.read'] },
  manageEmployees: { permissions: ['people.employee.manage'] },
  // Job descriptions of designations. Published ones are readable by every employee (people.employee.read is in the
  // member preset); drafts only by writers.
  readJobDescriptions: { anyPermissions: ['people.employee.read', 'people.recruitment.read', 'people.job_description.write', 'people.job_description.manage'] },
  writeJobDescriptions: { anyPermissions: ['people.job_description.write', 'people.job_description.manage'] },
  manageJobDescriptions: { permissions: ['people.job_description.manage'] },
  // Saying which designation a post is.
  linkDesignations: { anyPermissions: ['people.job_description.manage', 'people.employee.manage'] },
  // The Designations page: HR tool (Q-J11).
  designations: { anyPermissions: ['people.job_description.write', 'people.job_description.manage', 'people.employee.manage'] },
  importWorkers: { permissions: ['people.worker.import'] },
  dataImport: { anyPermissions: ['identity.org_unit.import', 'revenue.lead.import', 'revenue.client.import', 'delivery.work_unit.import', 'people.worker.import', 'finance.payment.import', 'finance.expense.import'] },
  recruitment: { permissions: ['people.recruitment.read'] },
  manageRecruitment: { permissions: ['people.recruitment.manage'] },
  interviews: { anyPermissions: ['people.recruitment.interview', 'people.recruitment.manage'] },
  attendance: { permissions: ['people.attendance.read'] },
  manageAttendance: { permissions: ['people.attendance.manage'] },
  leaves: { permissions: ['people.leave.apply'] },
  approveLeaves: { permissions: ['people.leave.approve'] },
  compensation: { permissions: ['people.compensation.read'] },
  manageCompensation: { permissions: ['people.compensation.manage'] },
  manageSeparation: { permissions: ['people.separation.manage'] },
  approveRoleChanges: { permissions: ['people.role_change.approve'] },
  // Promotions, demotions and transfers: anyone who may request or approve one sees the list.
  roleChanges: { anyPermissions: ['people.employee.manage', 'people.role_change.approve'] },
  // Who approves what: the standing approvers are set up by those who manage it; anyone who approves
  // role changes may delegate their own approvals.
  roleChangeSetup: { anyPermissions: ['people.role_change.manage', 'people.role_change.approve'] },
  manageRoleChangeSetup: { permissions: ['people.role_change.manage'] },
  // Appraisals: everyone holds people.appraisal.read for the ones they are the employee, manager or reviewer of
  // (Identity's EVERYONE_HOLDS); a full grant (HR) reads all. Manage: cycles, the HR step, calibration.
  appraisals: { permissions: ['people.appraisal.read'] },
  manageAppraisals: { permissions: ['people.appraisal.manage'] },
  // A finished appraisal's raise or bonus also needs the pay permission over the person.
  appraisalPay: { permissions: ['people.appraisal.manage', 'people.compensation.manage'] },
  // Training: everyone holds people.training.read for open sessions, their own records and their direct reports';
  // HR / L&D holds people.training.manage for the catalogue, all sessions, rosters, completion and company summaries.
  training: { permissions: ['people.training.read'] },
  manageTraining: { permissions: ['people.training.manage'] },
  // HR letters: pay-showing letters (increment, offer, appointment, promotion) also need compensation read/manage on the server.
  // Everyone reads their own issued letters under /people/my-letters without any code.
  letters: { permissions: ['people.letter.read'] },
  manageLetters: { permissions: ['people.letter.manage'] },
  // Disciplinary cases and warnings (granted only by an administrator).
  warnings: { permissions: ['people.discipline.read'] },
  manageWarnings: { permissions: ['people.discipline.manage'] },
  // Education, certificates and additional documents (E3). Reading own needs no code.
  employeeFiles: { permissions: ['people.employee_file.read'] },
  manageEmployeeFiles: { permissions: ['people.employee_file.manage'] },
  verifyEmployeeFiles: { permissions: ['people.employee_file.verify'] },
  submitOwnFiles: { permissions: ['people.employee_file.submit_own'] },
  // Background verification (V2). Employees give or withdraw own consent without any code.
  verification: { permissions: ['people.verification.read'] },
  manageVerification: { permissions: ['people.verification.manage'] },
  // Finance: operating expenses (rent, travel, marketing…), investments and income outside sales.
  // The reads are company-wide money, so they are not in the member preset.
  expenses: { permissions: ['finance.expense.read'] },
  manageExpenses: { permissions: ['finance.expense.write'] },
  approveExpenses: { permissions: ['finance.expense.approve'] },
  investments: { permissions: ['finance.investment.read'] },
  manageInvestments: { permissions: ['finance.investment.write'] },
  // The setup page combines Finance expense settings/categories and Revenue billing settings.
  financeSetupPage: { anyPermissions: ['finance.expense.read', 'finance.setup.manage', 'revenue.tax.read', 'revenue.tax.manage'] },
  financeSetup: { permissions: ['finance.setup.manage'] },
  // Who holds the Accountant role (Money phase 8), and giving or taking it.
  accountantAccess: { permissions: ['identity.user.read', 'identity.role.read', 'identity.role_assignment.read'] },
  assignRoles: { permissions: ['identity.role_assignment.create'] },
  revokeRoles: { permissions: ['identity.role_assignment.delete'] },
  // The books (Money phase 1): accounts, journal entries, trial balance, months, opening balances.
  books: { permissions: ['finance.ledger.read'] },
  manageBooks: { permissions: ['finance.ledger.manage'] },
  writeJournals: { permissions: ['finance.journal.write'] },
  approveJournals: { permissions: ['finance.journal.approve'] },
  closePeriods: { permissions: ['finance.period.close'] },
  lockBooks: { permissions: ['finance.period.lock'] },
  // Returns and their files (Money phase 8); setting GST off needs manageStatutoryPayments.
  taxFiling: { permissions: ['revenue.tax.read'] },
  // Banking (Money phase 3): accounts, statement imports, transactions, transfers, rules, reconciliation.
  banking: { permissions: ['finance.bank.read'] },
  writeBanking: { permissions: ['finance.bank.write'] },
  reconcileBanking: { permissions: ['finance.bank.reconcile'] },
  // Payables (Money phase 4): vendors, bills, bill payments, vendor credits and statutory payments.
  vendors: { permissions: ['finance.vendor.read'] },
  manageVendors: { permissions: ['finance.vendor.write'] },
  bills: { permissions: ['finance.bill.read'] },
  manageBills: { permissions: ['finance.bill.write'] },
  approveBills: { permissions: ['finance.bill.approve'] },
  payBills: { permissions: ['finance.bill.pay'] },
  statutoryPayments: { permissions: ['finance.ledger.read'] },
  manageStatutoryPayments: { permissions: ['finance.statutory.write'] },
  // Recurring engine (Money phase 5): subscriptions, renewals, MRR and margin.
  subscriptions: { permissions: ['finance.subscription.read'] },
  manageSubscriptions: { permissions: ['finance.subscription.write'] },
  // Money overview & reports hub (Money phase 6): each tile/card honours its own permission.
  moneyDashboard: { anyPermissions: ['finance.bank.read', 'revenue.invoice.read', 'finance.bill.read', 'finance.ledger.read', 'finance.subscription.read'] },
  moneyReports: { anyPermissions: ['finance.ledger.read', 'revenue.invoice.read', 'finance.bill.read', 'finance.subscription.read', 'revenue.tax.read', 'revenue.tds_receivable.read'] },
  // Management: planning (fiscal years, goals), the scorecard, budgets and capacity. Each reads and
  // manages with its own pair of codes; the sensitive reads (cost rates, targets) are not for members.
  planning: { anyPermissions: ['management.fiscal_year.read', 'management.goal.read', 'management.corrective_action.read'] },
  correctiveActions: { permissions: ['management.corrective_action.read'] },
  manageCorrectiveActions: { permissions: ['management.corrective_action.manage'] },
  manageFiscalYears: { permissions: ['management.fiscal_year.manage'] },
  goals: { permissions: ['management.goal.read'] },
  manageGoals: { permissions: ['management.goal.manage'] },
  checkIn: { permissions: ['management.check_in.write'] },
  initiatives: { permissions: ['management.initiative.read'] },
  manageInitiatives: { permissions: ['management.initiative.manage'] },
  meetings: { anyPermissions: ['management.meeting.read', 'management.meeting.manage'] },
  meetingsWrite: { anyPermissions: ['management.meeting.write', 'management.meeting.manage'] },
  manageMeetings: { permissions: ['management.meeting.manage'] },
  committees: { anyPermissions: ['management.committee.read', 'management.committee.manage'] },
  manageCommittees: { permissions: ['management.committee.manage'] },
  scorecard: { permissions: ['management.result.read', 'management.period.read'] },
  // KPIs & targets: the KPI list, targets per company / unit / person, and the values recorded.
  kpiPage: { anyPermissions: ['management.kpi.read', 'management.kpi_target.read', 'management.result.read'] },
  kpis: { permissions: ['management.kpi.read'] },
  manageKpis: { permissions: ['management.kpi.manage'] },
  kpiTargets: { permissions: ['management.kpi_target.read', 'management.period.read', 'management.fiscal_year.read'] },
  manageKpiTargets: { permissions: ['management.kpi_target.manage'] },
  recordKpiValues: { permissions: ['management.measurement.create'] },
  budgets: { permissions: ['management.budget.read'] },
  manageBudgets: { permissions: ['management.budget.manage'] },
  capacity: { anyPermissions: ['management.capacity.read', 'management.resource.read'] },
  allocations: { permissions: ['management.allocation.read'] },
  skills: { permissions: ['management.skill.read'] },
  manageSkills: { permissions: ['management.skill.manage'] },
  resources: { permissions: ['management.resource.read'] },
  manageResources: { permissions: ['management.resource.manage'] },
  // Insights: KPI results of the period covering today (finding it reads fiscal years and periods).
  kpiResults: { permissions: ['management.result.read', 'management.period.read', 'management.fiscal_year.read'] },
  // Everyone's recorded time (with "own records only", just one's own).
  timeSummary: { permissions: ['delivery.time_entry.read'] },
  // The Insights page shows whichever parts the user may read; it needs at least one of them.
  insights: {
    anyPermissions: [
      'delivery.task.read', 'delivery.work_unit.read', 'delivery.time_entry.read', 'management.budget.read',
      'management.result.read', 'people.employee.read',
    ],
  },
  // CEO Command Center (gateway screen): in no preset; the administrator grants it. Each card also
  // needs its service's summary code (`<service>.summary.read`), which the gateway's answer reflects.
  ceoDashboard: { permissions: ['insight.ceo_dashboard.read'] },
  // Payroll, expenses, profit, budgets: without it the gateway leaves those figures out.
  ceoFinancials: { permissions: ['insight.ceo_dashboard.financials'] },
  // The Retainers page (gateway screen): ongoing contracts, MRR, billing and delivery. Admin-granted.
  retainers: { permissions: ['insight.retainers.read'] },
  // A project's money month by month (gateway screen): fees billed, costs and profit. Admin-granted.
  projectProfit: { permissions: ['insight.project_profit.read'] },
  // Approving a target or a budget happens in Control, not here.
  // Other people's sign-ins: where they're signed in, and the security log (IPs, failures).
  viewUserSessions: { permissions: ['identity.session.read'] },
  revokeUserSessions: { permissions: ['identity.session.revoke'] },
  auditLog: { permissions: ['identity.audit_log.read'] },
  reports: { anyPermissions: ['insight.report.read', 'insight.report.manage', 'insight.analytics.read'] },
  runReports: { anyPermissions: ['insight.report.read', 'insight.report.run'] },
  manageReports: { permissions: ['insight.report.manage'] },
  manageWebhooks: { userTypes: ['client_admin'] },
  manageNotifications: { permissions: ['communication.notification.manage'] },
  announcements: null,
  postAnnouncements: { permissions: ['communication.announcement.post'] },
  manageAnnouncements: { permissions: ['communication.announcement.manage'] },
  viewSentAnnouncements: { anyPermissions: ['communication.announcement.post', 'communication.announcement.manage'] },
  deleteRecords: { userTypes: ['client_admin'] },
  manageMailAccounts: { permissions: ['communication.mail_account.manage'] },
  sendMail: { permissions: ['communication.mail.send'] },
  allSentMail: { anyPermissions: ['communication.mail_log.read', 'communication.mail_account.manage'] },
  forecasting: { permissions: ['insight.analytics.read'] },
  manageAlerts: { permissions: ['insight.alert.manage'] },
  policies: { permissions: ['insight.policy.read'] },
  acknowledgePolicies: { permissions: ['insight.policy.acknowledge'] },
  managePolicies: { permissions: ['insight.policy.manage'] },
  compliance: { permissions: ['insight.compliance.read'] },
  manageCompliance: { permissions: ['insight.compliance.manage'] },
}
