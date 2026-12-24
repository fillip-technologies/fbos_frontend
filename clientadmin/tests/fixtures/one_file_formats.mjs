// The columns each owning service lists in its /format (fbos_services, read 2026-12-24), with whether each is required.
// When the fbos_services folder sits beside this repo, `serviceFormats()` reads them from the services' own code instead,
// so a column that moves is noticed; the written list below is what the tests use otherwise.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const cols = (yes, no) => [...yes.map((key) => ({ key, required: 'yes' })), ...no.map((key) => ({ key, required: 'no' }))]
const dates = ['YYYY-MM-DD', 'DD/MM/YYYY']

export const WRITTEN = {
  customers: {
    columns: cols(['name'], ['external_ref', 'code', 'legal_name', 'client_type', 'status', 'gstin', 'pan', 'billing_line1', 'billing_line2', 'billing_city', 'billing_state', 'billing_state_code', 'billing_postal_code', 'billing_country', 'billing_address', 'owner_email', 'source', 'segment', 'created_on', 'contact_name', 'contact_designation', 'contact_email', 'contact_phone', 'is_primary']),
  },
  projects: {
    columns: cols(['name'], ['external_ref', 'code', 'objective', 'type_code', 'customer_code', 'contract_no', 'owning_unit_code', 'manager_email', 'planned_start', 'planned_end', 'actual_start', 'actual_end', 'status', 'priority', 'billable', 'currency', 'progress_pct', 'agreed_price', 'agreed_gst_pct']),
  },
  payments: { columns: cols(['reference', 'project_code', 'date', 'amount_received'], ['tds', 'method', 'bank_reference', 'account']) },
  team: { columns: cols(['project_code', 'employee_code', 'from', 'share_pct'], ['to', 'amount']) },
  costs: { columns: cols(['reference', 'project_code', 'date', 'amount', 'category', 'description'], ['gst', 'account']) },
}

const SERVICES = {
  customers: ['02_revenue/services/client_import.py', 'COLUMNS: list[ColumnFormat]', 'KNOWN_COLUMNS'],
  projects: ['03_delivery/services/project_import.py', 'PROJECT_COLUMNS: list[ColumnFormat]', 'PROJECT_KNOWN_COLUMNS'],
  team: ['03_delivery/services/team_cost_import.py', 'TEAM_COLUMNS: list[ColumnFormat]', 'TEAM_KNOWN_COLUMNS'],
  payments: ['11_finance/services/payment_import.py', 'PAYMENT_COLUMNS: list[ColumnFormat]', '_TEMPLATE_CSV'],
  costs: ['11_finance/services/expense_import.py', 'EXPENSE_COLUMNS: list[ColumnFormat]', '_TEMPLATE_CSV'],
}

// null when the services' code is not beside this repo.
export function serviceFormats() {
  const root = fileURLToPath(new URL('../../../../fbos_services/src/v1/', import.meta.url))
  const out = {}
  for (const [kind, [file, from, to]] of Object.entries(SERVICES)) {
    if (!existsSync(root + file)) return null
    const text = readFileSync(root + file, 'utf8')
    const start = text.indexOf(from)
    const block = text.slice(start, text.indexOf(to, start))
    const found = [...block.matchAll(/ColumnFormat\(\s*key="([^"]+)",\s*label="[^"]*",\s*required="([^"]+)"/g)]
    out[kind] = { columns: found.map(([, key, required]) => ({ key, required })), date_formats: dates }
  }
  return out
}

export const formats = () => Object.fromEntries(Object.entries(WRITTEN).map(([kind, f]) => [kind, { ...f, date_formats: dates, max_batch_rows: 500 }]))
