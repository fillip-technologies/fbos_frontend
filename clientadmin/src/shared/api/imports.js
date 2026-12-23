import { ACCESS } from '@/features/auth/access.js'
import { leadImportsApi } from '@/features/sales/api.js'
import { api } from '@/shared/api/http.js'
import { DELIVERY, FINANCE, IDENTITY, PEOPLE, REVENUE } from '@/shared/api/paths.js'
import { inOrg } from '@/shared/api/query.js'

function makeImportApi(base, path, kind = null) {
  const q = kind ? `?kind=${encodeURIComponent(kind)}` : ''
  const amp = kind ? `&kind=${encodeURIComponent(kind)}` : ''
  return {
    format: (orgId, { signal } = {}) => api.get(`${base}${path}/format${q}`, { headers: inOrg(orgId), signal }),
    list: (orgId, { signal } = {}) => api.get(`${base}${path}?limit=10${amp}`, { headers: inOrg(orgId), signal }),
    listAllKinds: (orgId, { signal } = {}) => api.get(`${base}${path}?limit=20`, { headers: inOrg(orgId), signal }),
    start: (orgId, body) => api.post(`${base}${path}`, kind ? { kind, ...body } : body, { headers: inOrg(orgId) }),
    check: (orgId, id, rows) => api.post(`${base}${path}/${id}/rows`, { rows }, { headers: inOrg(orgId) }),
    // params: { after_row, limit (at most 500), problems_only }; answers { data, next_after_row }.
    rows: (orgId, id, params = {}, { signal } = {}) =>
      api.get(`${base}${path}/${id}/rows?${new URLSearchParams(params)}`, { headers: inOrg(orgId), signal }),
    run: (orgId, id, skipErrors) => api.post(`${base}${path}/${id}/run`, { skip_errors: skipErrors }, { headers: inOrg(orgId) }),
  }
}

export function leadsMappingCheck(byKey, problems) {
  if (!byKey.contact_name) problems.push('Match a column to contact_name: every lead needs a name.')
  if (!byKey.contact_email && !byKey.contact_phone) {
    problems.push('Match a column to contact_email or contact_phone: every lead needs one of them.')
  }
}

export function workerRefMappingCheck(byKey, problems) {
  if (!byKey.worker_code && !byKey.work_email) {
    problems.push('Match a column to worker_code or work_email so each row matches an employee.')
  }
}

const orgUnitsImportApi = makeImportApi(IDENTITY, '/org-unit-imports')
const clientImportsApi = makeImportApi(REVENUE, '/client-imports')
const projectImportsApi = makeImportApi(DELIVERY, '/project-imports', 'projects')
const milestoneImportsApi = makeImportApi(DELIVERY, '/project-imports', 'milestones')
const paymentImportsApi = makeImportApi(FINANCE, '/payment-imports')
const peopleImportsApi = makeImportApi(PEOPLE, '/worker-imports', 'people')
const leaveBalanceImportsApi = makeImportApi(PEOPLE, '/worker-imports', 'leave_balances')
const salaryImportsApi = makeImportApi(PEOPLE, '/worker-imports', 'salary_structures')
const bankImportsApi = makeImportApi(PEOPLE, '/worker-imports', 'bank_details')

const refLabel = (row) => ({
  title: row.display_name || row.name || row.contact_name || row.summary || '',
  ref: row.worker_code || row.code || row.external_ref || '',
})

// `group`: the sidebar section (the Fillip enterprise plan's names) whose pages the records belong to.
export const IMPORT_SPECS = [
  {
    key: 'org_units',
    group: 'Governance & Strategy',
    label: 'Company structure',
    plural: 'units',
    singular: 'unit',
    access: ACCESS.importOrgUnits,
    sourceKey: 'identity.org_unit',
    templateFileName: 'org-units-import-template.csv',
    backTo: '/org-units',
    backLabel: 'Back to company structure',
    doneTo: '/org-units',
    doneLabel: 'See company structure',
    responseJobKey: 'org_unit_import',
    failedCode: 'ORG_UNIT_IMPORT_FAILED',
    allowExtra: false,
    updateLabel: 'Update name and head of units matching an existing code instead of skipping them.',
    doneNote: 'Parent units are linked across the file; inactive units are preserved.',
    api: orgUnitsImportApi,
    invalidateKeys: (orgId) => [['org-units', orgId], ['names', orgId], ['import-history', orgId]],
    labelOf: refLabel,
  },
  {
    key: 'leads',
    group: 'Commercial & Revenue',
    label: 'Leads',
    plural: 'leads',
    singular: 'lead',
    access: ACCESS.importLeads,
    sourceKey: 'revenue.lead',
    templateFileName: 'lead-import-template.csv',
    backTo: '/leads',
    backLabel: 'Back to leads',
    doneTo: '/leads?tab=all',
    doneLabel: 'See the leads',
    responseJobKey: 'lead_import',
    failedCode: 'LEAD_IMPORT_FAILED',
    allowExtra: true,
    keepLabel: "Keep with the lead's imported details",
    updateLabel: 'Update leads already imported (same external_ref): their contact details and follow-up date. Unticked, they are skipped.',
    doneNote: 'Imported leads keep the date they first came in and start their history with one entry saying where they came from.',
    api: leadImportsApi,
    invalidateKeys: (orgId) => [['leads', orgId], ['lead-imports', orgId], ['import-history', orgId]],
    extraMappingCheck: leadsMappingCheck,
    labelOf: (row) => ({ title: row.contact_name || '', ref: row.external_ref || '' }),
  },
  {
    key: 'clients',
    group: 'Commercial & Revenue',
    label: 'Customers',
    plural: 'customers',
    singular: 'customer',
    access: ACCESS.importCustomers,
    sourceKey: 'revenue.client',
    templateFileName: 'customers-import-template.csv',
    backTo: '/customers',
    backLabel: 'Back to customers',
    doneTo: '/customers',
    doneLabel: 'See the customers',
    responseJobKey: 'client_import',
    failedCode: 'CLIENT_IMPORT_FAILED',
    allowExtra: true,
    keepLabel: "Keep with the customer's imported details",
    updateLabel: 'Update details and contacts of customers matching an existing external_ref instead of skipping.',
    doneNote: 'Primary contacts, addresses and GSTIN/PAN details from valid rows have been saved.',
    api: clientImportsApi,
    invalidateKeys: (orgId) => [['customers', orgId], ['names', orgId], ['import-history', orgId]],
    labelOf: refLabel,
  },
  {
    key: 'projects',
    group: 'Project & Delivery',
    label: 'Projects',
    plural: 'projects',
    singular: 'project',
    access: ACCESS.importProjects,
    sourceKey: 'delivery.work_unit',
    templateFileName: 'projects-import-template.csv',
    backTo: '/projects',
    backLabel: 'Back to projects',
    doneTo: '/projects',
    doneLabel: 'See the projects',
    responseJobKey: 'project_import',
    failedCode: 'PROJECT_IMPORT_FAILED',
    allowExtra: true,
    keepLabel: "Keep with the project's imported details",
    updateLabel: 'Update existing imported projects matching external_ref or code instead of skipping.',
    doneNote: 'Imported projects keep their codes, planned dates and customer links. A row with contract_no is linked to that contract; any other customer project can be linked later from its Details.',
    api: projectImportsApi,
    invalidateKeys: (orgId) => [['projects', orgId], ['names', orgId], ['import-history', orgId]],
    labelOf: refLabel,
  },
  {
    key: 'milestones',
    group: 'Project & Delivery',
    label: 'Milestones',
    plural: 'milestones',
    singular: 'milestone',
    access: ACCESS.importProjects,
    sourceKey: 'delivery.work_unit',
    templateFileName: 'milestones-import-template.csv',
    backTo: '/projects',
    backLabel: 'Back to projects',
    doneTo: '/projects',
    doneLabel: 'See the projects',
    responseJobKey: 'project_import',
    failedCode: 'PROJECT_IMPORT_FAILED',
    allowExtra: false,
    updateLabel: 'Update existing milestones matching external_ref or project+code instead of skipping.',
    doneNote: 'Milestones are attached to their projects by project_code.',
    api: milestoneImportsApi,
    invalidateKeys: (orgId) => [['projects', orgId], ['import-history', orgId]],
    labelOf: refLabel,
  },
  {
    key: 'payments',
    group: 'Commercial & Revenue',
    label: 'Payments',
    plural: 'payments',
    singular: 'payment',
    access: ACCESS.importPayments,
    sourceKey: 'finance.payment',
    templateFileName: 'payments-import-template.csv',
    backTo: '/payments',
    backLabel: 'Back to payments',
    doneTo: '/payments',
    doneLabel: 'See the payments',
    responseJobKey: 'payment_import',
    failedCode: 'PAYMENT_IMPORT_FAILED',
    allowExtra: false,
    // A payment is added once: a reference already imported is left out, never updated.
    noUpdate: true,
    doneNote: 'Payments before the books start date are kept as history on their customer and project. The others are posted to the accounts. Nobody was notified.',
    api: paymentImportsApi,
    invalidateKeys: (orgId) => [['payments', orgId], ['payment', orgId], ['import-history', orgId]],
    labelOf: (row) => ({ title: row.project_name || row.project_code || '', ref: row.reference || '' }),
  },
  {
    key: 'people',
    group: 'Corporate Management',
    label: 'Employees',
    plural: 'employees',
    singular: 'employee',
    access: ACCESS.importWorkers,
    sourceKey: 'people.worker',
    templateFileName: 'employees-import-template.csv',
    backTo: '/users',
    backLabel: 'Back to users & employees',
    doneTo: '/users',
    doneLabel: 'See users & employees',
    responseJobKey: 'worker_import',
    failedCode: 'WORKER_IMPORT_FAILED',
    allowExtra: false,
    updateLabel: 'Update employees imported previously matching external_ref instead of skipping.',
    doneNote: 'Reporting managers resolved automatically; invitation emails were not sent.',
    api: peopleImportsApi,
    invalidateKeys: (orgId) => [['workers'], ['users', orgId], ['import-history', orgId]],
    labelOf: refLabel,
  },
  {
    key: 'leave_balances',
    group: 'Corporate Management',
    label: 'Leave balances',
    plural: 'leave balances',
    singular: 'leave balance',
    access: ACCESS.importWorkers,
    sourceKey: 'people.worker',
    templateFileName: 'leave-balances-import-template.csv',
    backTo: '/people/leaves',
    backLabel: 'Back to leaves',
    doneTo: '/people/leaves',
    doneLabel: 'See leaves',
    responseJobKey: 'worker_import',
    failedCode: 'WORKER_IMPORT_FAILED',
    allowExtra: false,
    updateLabel: 'Update matching existing opening balance entries where supported instead of skipping.',
    doneNote: 'Opening balances have been posted to the leave accrual ledger.',
    api: leaveBalanceImportsApi,
    extraMappingCheck: workerRefMappingCheck,
    invalidateKeys: (orgId) => [['leave-balances'], ['import-history', orgId]],
    labelOf: refLabel,
  },
  {
    key: 'salary_structures',
    group: 'Corporate Management',
    label: 'Salary structures',
    plural: 'salary structures',
    singular: 'salary structure',
    access: ACCESS.importWorkers,
    sourceKey: 'people.worker',
    templateFileName: 'salary-structures-import-template.csv',
    backTo: '/people/payroll',
    backLabel: 'Back to payroll',
    doneTo: '/people/payroll',
    doneLabel: 'See payroll',
    responseJobKey: 'worker_import',
    failedCode: 'WORKER_IMPORT_FAILED',
    allowExtra: false,
    updateLabel: 'Update matching existing salary structures instead of skipping.',
    doneNote: 'Salary structures and effective dates are updated without affecting closed payroll runs.',
    api: salaryImportsApi,
    extraMappingCheck: workerRefMappingCheck,
    invalidateKeys: (orgId) => [['workers'], ['import-history', orgId]],
    labelOf: refLabel,
  },
  {
    key: 'bank_details',
    group: 'Corporate Management',
    label: 'Bank details',
    plural: 'bank accounts',
    singular: 'bank account',
    access: ACCESS.importWorkers,
    sourceKey: 'people.worker',
    templateFileName: 'bank-details-import-template.csv',
    backTo: '/people/payroll',
    backLabel: 'Back to payroll',
    doneTo: '/people/payroll',
    doneLabel: 'See payroll',
    responseJobKey: 'worker_import',
    failedCode: 'WORKER_IMPORT_FAILED',
    allowExtra: false,
    updateLabel: 'Update matching bank account records instead of skipping.',
    doneNote: 'Bank account numbers are encrypted immediately and displayed only in masked form (••••).',
    api: bankImportsApi,
    extraMappingCheck: workerRefMappingCheck,
    invalidateKeys: (orgId) => [['workers'], ['import-history', orgId]],
    labelOf: refLabel,
  },
]

export const IMPORT_SPEC_BY_KEY = Object.fromEntries(IMPORT_SPECS.map((s) => [s.key, s]))

// Distinct recent-jobs feed endpoints (project-imports & worker-imports accept no kind param to list all kinds).
// `rows` opens one job's rows; `rowKind` says which kind of record a job's rows are about (see utils/importRows.js).
export const HISTORY_SOURCES = [
  { key: 'org_units', area: 'Company structure', access: ACCESS.importOrgUnits, fetch: (orgId, o) => orgUnitsImportApi.listAllKinds(orgId, o), rows: (orgId, id, p, o) => orgUnitsImportApi.rows(orgId, id, p, o), rowKind: () => 'org_units', kindLabel: () => 'Org units' },
  { key: 'leads', area: 'Leads', access: ACCESS.importLeads, fetch: (orgId, o) => leadImportsApi.list(orgId, o), rows: (orgId, id, p, o) => leadImportsApi.rows(orgId, id, p, o), rowKind: () => 'leads', kindLabel: () => 'Leads' },
  { key: 'clients', area: 'Customers', access: ACCESS.importCustomers, fetch: (orgId, o) => clientImportsApi.listAllKinds(orgId, o), rows: (orgId, id, p, o) => clientImportsApi.rows(orgId, id, p, o), rowKind: () => 'clients', kindLabel: () => 'Customers' },
  {
    key: 'projects',
    area: 'Projects & Delivery',
    access: ACCESS.importProjects,
    fetch: (orgId, o) => projectImportsApi.listAllKinds(orgId, o),
    rows: (orgId, id, p, o) => projectImportsApi.rows(orgId, id, p, o),
    rowKind: (j) => (j.kind === 'milestones' ? 'milestones' : 'projects'),
    kindLabel: (j) => (j.kind === 'milestones' ? 'Milestones' : 'Projects'),
  },
  { key: 'payments', area: 'Payments', access: ACCESS.importPayments, fetch: (orgId, o) => paymentImportsApi.list(orgId, o), rows: (orgId, id, p, o) => paymentImportsApi.rows(orgId, id, p, o), rowKind: () => 'payments', kindLabel: () => 'Payments' },
  {
    key: 'workers',
    area: 'People & Payroll',
    access: ACCESS.importWorkers,
    fetch: (orgId, o) => peopleImportsApi.listAllKinds(orgId, o),
    rows: (orgId, id, p, o) => peopleImportsApi.rows(orgId, id, p, o),
    rowKind: (j) => j.kind || 'people',
    kindLabel: (j) => IMPORT_SPEC_BY_KEY[j.kind]?.label || j.kind || 'Employees',
  },
]
