// Every form that can take custom fields. A form's code is the kind of record it saves
// (`object_type`), so its fields show on the New page, the edit form and the detail page alike.
import { categoriesApi } from '@/features/customers/api.js'
import { BILLING_CYCLES, MANAGED_BY } from '@/features/customers/utils.js'
import { setupApi } from '@/features/delivery/api.js'
import { PROJECT_PRIORITY_LABELS, TASK_PRIORITY_LABELS, projectTypeName } from '@/features/delivery/utils.js'
import { LEAD_SOURCES } from '@/features/sales/utils.js'

const fromLabels = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }))

export const FORM_GROUPS = ['Sales', 'Customers', 'Billing', 'Delivery', 'People', 'Documents']

// `ready`: the record can store custom field values today.
export const FORMS = [
  {
    code: 'revenue.lead',
    name: 'Lead',
    group: 'Sales',
    screens: 'New lead, lead pages',
    ready: true,
    inputs: [{ key: 'source', label: 'Source', options: fromLabels(LEAD_SOURCES) }],
  },
  { code: 'revenue.opportunity', name: 'Opportunity', group: 'Sales', screens: 'Opportunity pages' },
  { code: 'revenue.quotation', name: 'Quotation', group: 'Sales', screens: 'Quotation pages' },
  { code: 'revenue.contract', name: 'Contract', group: 'Sales', screens: 'Contract form and pages' },
  { code: 'revenue.amc_plan', name: 'AMC plan', group: 'Sales', screens: 'AMC plan form', ready: true },
  { code: 'revenue.amc', name: 'AMC', group: 'Customers', screens: 'AMC details and edit', ready: true },
  { code: 'revenue.client', name: 'Customer', group: 'Customers', screens: 'New customer, customer pages' },
  {
    code: 'revenue.client_service',
    name: 'Client subscription',
    group: 'Customers',
    screens: 'Client subscription form',
    ready: true,
    inputs: [
      {
        key: 'category_id',
        label: 'Category',
        options: (orgId, opts) => categoriesApi.list(orgId, opts).then((rows) => rows.map((c) => ({ value: c.id, label: c.name }))),
      },
      { key: 'managed_by', label: 'Managed', options: fromLabels(MANAGED_BY) },
      { key: 'billing_cycle', label: 'Billed', options: fromLabels(BILLING_CYCLES) },
    ],
  },
  { code: 'billing.invoice', name: 'Invoice', group: 'Billing', screens: 'New invoice, invoice pages' },
  { code: 'billing.payment', name: 'Payment', group: 'Billing', screens: 'Record payment, payment pages' },
  {
    code: 'work.work_unit',
    name: 'Project',
    group: 'Delivery',
    screens: 'New project, project pages',
    ready: true,
    inputs: [
      {
        key: 'work_unit_type_code',
        label: 'Kind of project',
        options: (orgId, opts) => setupApi.projectTypes(orgId, opts).then((types) => types.map((t) => ({ value: t.code, label: projectTypeName(t) }))),
      },
      { key: 'priority', label: 'Priority', options: fromLabels(PROJECT_PRIORITY_LABELS) },
    ],
  },
  {
    code: 'task.task',
    name: 'Task',
    group: 'Delivery',
    screens: 'New task, requests to other teams, task pages',
    ready: true,
    inputs: [
      {
        key: 'task_type_code',
        label: 'Task type',
        options: (orgId, opts) => setupApi.taskTypes(orgId, opts).then((types) => types.map((t) => ({ value: t.code, label: t.name }))),
      },
      { key: 'priority', label: 'Priority', options: fromLabels(TASK_PRIORITY_LABELS) },
    ],
  },
  { code: 'identity.org_unit', name: 'Company unit', group: 'People', screens: 'Branches, departments and teams' },
  { code: 'identity.user', name: 'User', group: 'People', screens: 'Invite a user, user pages' },
  { code: 'document.document', name: 'Document', group: 'Documents', screens: 'Files attached to records' },
]

export const formByCode = (code) => FORMS.find((form) => form.code === code)

export async function loadInputOptions(form, orgId, { signal } = {}) {
  const inputs = form.inputs || []
  const entries = await Promise.all(
    inputs.map(async (input) => {
      if (typeof input.options !== 'function') return [input.key, input.options]
      const options = await input.options(orgId, { signal }).catch(() => [])
      return [input.key, options]
    }),
  )
  return Object.fromEntries(entries)
}
