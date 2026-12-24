// "Everything in one file": the template to download and the plain explanation of each type.
import Papa from 'papaparse'
import { COLUMN_BY_KEY, COLUMNS, KIND_ORDER, KINDS, columnsOf } from './columns.js'

// The columns of the template: the ones every file needs. The optional ones are listed in the explanation.
export const TEMPLATE_COLUMNS = COLUMNS.filter((c) => c.main).map((c) => c.key)

// One made-up example of each type. The codes link up: the project belongs to customer C-001, and the
// payment, the cost and the team line belong to project P-001. All dates are in the past.
export const TEMPLATE_EXAMPLES = [
  { type: 'customer', customer_code: 'C-001', customer_name: 'Sample Customer Pvt Ltd', gstin: '29AABCU9603R1ZJ' },
  { type: 'project', customer_code: 'C-001', project_code: 'P-001', project_name: 'Sample website', agreed_price: '150000', gst_pct: '18' },
  { type: 'payment', project_code: 'P-001', reference: 'PAY-001', date: '2025-06-10', amount: '59000', tds: '1000' },
  { type: 'cost', project_code: 'P-001', reference: 'BILL-001', date: '2025-06-15', amount: '12000', gst: '2160', category: 'software', description: 'Hosting for the sample website' },
  { type: 'team', project_code: 'P-001', employee_code: 'EMP-001', from: '2025-06-01', to: '2025-08-31', share_pct: '50' },
]

export function templateCsv() {
  const rows = TEMPLATE_EXAMPLES.map((row) => TEMPLATE_COLUMNS.map((key) => row[key] ?? ''))
  return Papa.unparse([TEMPLATE_COLUMNS, ...rows], { newline: '\r\n' }) + '\r\n'
}

export const TEMPLATE_FILE_NAME = 'everything-in-one-file-template.csv'

const DATE_COLUMNS = new Set(['date', 'planned_start', 'planned_end', 'from', 'to'])

const WHAT = {
  customers: 'One row for each customer. Customers that are already in Growth Management are left as they are.',
  projects: 'One row for each project. It names its customer with the customer code.',
  payments: 'One row for each payment received. It names its project with the project code.',
  team: 'One row for each person on a project for one period. It names its project with the project code.',
  costs: 'One row for each cost other than team cost, such as software or travel. It names its project with the project code.',
}

// What to tell about one type: what its row is, and each column it uses, with whether it is needed (from the
// service's own /format, so the rules are never copied here) and the values it accepts.
export function typeHelp(kind, formats) {
  const format = formats?.[kind]
  const byTarget = new Map((format?.columns || []).map((c) => [c.key, c]))
  const dates = format?.date_formats || null
  return {
    kind,
    title: `${KINDS[kind].typeName} — ${KINDS[kind].label.toLowerCase()}`,
    what: WHAT[kind],
    columns: columnsOf(kind).map((col) => {
      const rule = byTarget.get(col.kinds[kind])
      return {
        key: col.key,
        label: col.label,
        needed: rule ? rule.required === 'yes' : null,
        about: col.aboutBy?.[kind] || col.about,
        allowed: rule?.allowed || null,
        dates: dates && DATE_COLUMNS.has(col.key) ? dates : null,
      }
    }),
  }
}

export const allHelp = (formats) => KIND_ORDER.map((kind) => typeHelp(kind, formats))

// A short sentence naming the optional columns, for under the template button.
export const OPTIONAL_COLUMNS = COLUMNS.filter((c) => !c.main).map((c) => c.key)
export const labelOf = (key) => COLUMN_BY_KEY[key].label
