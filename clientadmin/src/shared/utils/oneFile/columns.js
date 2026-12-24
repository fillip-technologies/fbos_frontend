// "Everything in one file": the columns of the one file, and where each one goes in each kind's own import.
//
// One row of the file is one thing (a customer, a project, a payment, team cost or another cost). The same
// file column can mean different things for different kinds (`amount` is what reached the bank for a payment,
// the cost before GST for a cost), so this module holds the one table that says, for each file column, which
// key of each kind's own import it fills. Nothing else maps columns. What is required, allowed or a date is
// never written here: it comes from each service's own /format.
import { columnKey } from '../csvImport.js'

// The order the kinds are checked and imported in.
export const KIND_ORDER = ['customers', 'projects', 'payments', 'team', 'costs']

export const KINDS = {
  customers: { label: 'Customers', one: 'customer', many: 'customers', rowKind: 'clients', typeName: 'customer' },
  projects: { label: 'Projects', one: 'project', many: 'projects', rowKind: 'projects', typeName: 'project' },
  payments: { label: 'Payments', one: 'payment', many: 'payments', rowKind: 'payments', typeName: 'payment' },
  team: { label: 'Team cost', one: 'team cost line', many: 'team cost lines', rowKind: 'team', typeName: 'team' },
  costs: { label: 'Other costs', one: 'other cost', many: 'other costs', rowKind: 'expenses', typeName: 'cost' },
}

// What a person may write in the `type` column (capitals, spaces, - and _ do not matter; plurals are fine).
const TYPE_WORDS = {
  customer: 'customers',
  customers: 'customers',
  project: 'projects',
  projects: 'projects',
  payment: 'payments',
  payments: 'payments',
  team: 'team',
  teams: 'team',
  team_cost: 'team',
  team_costs: 'team',
  cost: 'costs',
  costs: 'costs',
  other_cost: 'costs',
  other_costs: 'costs',
}

// 'Customers ' -> 'customers'; anything else -> null.
export function parseType(value) {
  const word = columnKey(value)
  return Object.prototype.hasOwnProperty.call(TYPE_WORDS, word) ? TYPE_WORDS[word] : null
}

// `kinds` says, for each kind that uses the column, the key of that kind's own import it fills.
// `about` is one plain sentence for the explanation; a kind may have its own wording.
export const COLUMNS = [
  { key: 'type', label: 'Type', main: true, kinds: {}, about: 'What the row is: customer, project, payment, team or cost.' },
  { key: 'customer_code', label: 'Customer code', main: true, kinds: { customers: 'code', projects: 'customer_code' }, about: 'Your own short code for the customer. A project row uses it to say whose project it is.' },
  { key: 'customer_name', label: 'Customer name', main: true, kinds: { customers: 'name' }, about: 'The customer’s name.' },
  { key: 'gstin', label: 'GSTIN', main: true, kinds: { customers: 'gstin' }, about: 'The customer’s GST number.' },
  { key: 'project_code', label: 'Project code', main: true, kinds: { projects: 'code', payments: 'project_code', team: 'project_code', costs: 'project_code' }, about: 'Your own short code for the project. Payments, team cost and other costs use it to say which project they belong to.' },
  { key: 'project_name', label: 'Project name', main: true, kinds: { projects: 'name' }, about: 'The project’s name.' },
  { key: 'agreed_price', label: 'Agreed price', main: true, kinds: { projects: 'agreed_price' }, about: 'What the customer agreed to pay for the project, before GST.' },
  { key: 'gst_pct', label: 'GST %', main: true, kinds: { projects: 'agreed_gst_pct' }, about: 'The GST percentage on the agreed price.' },
  { key: 'reference', label: 'Reference', main: true, kinds: { payments: 'reference', costs: 'reference' }, about: 'Your own number for the payment or cost, such as a receipt or bill number. It must not repeat.' },
  { key: 'date', label: 'Date', main: true, kinds: { payments: 'date', costs: 'date' }, about: 'The day the money came in (payment) or was paid out (cost).' },
  {
    key: 'amount',
    label: 'Amount',
    main: true,
    kinds: { payments: 'amount_received', costs: 'amount', team: 'amount' },
    about: 'Payment: the money that reached the bank, after any TDS was held back. Other cost: the cost before GST. Team cost: the cost of the whole period; leave it blank to work it out from salaries.',
    aboutBy: {
      payments: 'The money that reached the bank, after any TDS was held back.',
      costs: 'The cost before GST.',
      team: 'The cost of the whole period. Leave it blank to work it out from salaries.',
    },
  },
  { key: 'gst', label: 'GST', main: true, kinds: { costs: 'gst' }, about: 'The GST charged on the cost, in rupees.' },
  { key: 'tds', label: 'TDS', main: true, kinds: { payments: 'tds' }, about: 'Tax the customer held back before paying.' },
  { key: 'category', label: 'Category', main: true, kinds: { costs: 'category' }, about: 'The kind of cost, as named in your cost categories.' },
  { key: 'description', label: 'Description', main: true, kinds: { costs: 'description' }, about: 'What the cost was for.' },
  { key: 'employee_code', label: 'Employee code', main: true, kinds: { team: 'employee_code' }, about: 'The code of the person who worked on the project.' },
  { key: 'from', label: 'From', main: true, kinds: { team: 'from' }, about: 'The first day the person worked on the project.' },
  { key: 'to', label: 'To', main: true, kinds: { team: 'to' }, about: 'The last day. Blank means they are still on it.' },
  { key: 'share_pct', label: 'Share of time %', main: true, kinds: { team: 'share_pct' }, about: 'How much of their working time went to this project.' },

  { key: 'contact_name', label: 'Contact name', main: false, kinds: { customers: 'contact_name' }, about: 'A person to add as the customer’s contact.' },
  { key: 'contact_email', label: 'Contact email', main: false, kinds: { customers: 'contact_email' }, about: 'The contact’s email.' },
  { key: 'contact_phone', label: 'Contact phone', main: false, kinds: { customers: 'contact_phone' }, about: 'The contact’s phone number.' },
  { key: 'address', label: 'Address', main: false, kinds: { customers: 'billing_address' }, about: 'The customer’s billing address in one line.' },
  { key: 'city', label: 'City', main: false, kinds: { customers: 'billing_city' }, about: 'The customer’s city.' },
  { key: 'state', label: 'State', main: false, kinds: { customers: 'billing_state' }, about: 'The customer’s state.' },
  { key: 'postal_code', label: 'PIN code', main: false, kinds: { customers: 'billing_postal_code' }, about: 'The customer’s PIN code.' },
  { key: 'status', label: 'Status', main: false, kinds: { customers: 'status', projects: 'status' }, about: 'The customer’s or the project’s status.' },
  { key: 'planned_start', label: 'Project start', main: false, kinds: { projects: 'planned_start' }, about: 'The day the project is planned to start.' },
  { key: 'planned_end', label: 'Project end', main: false, kinds: { projects: 'planned_end' }, about: 'The day the project is planned to end.' },
  { key: 'manager_email', label: 'Manager email', main: false, kinds: { projects: 'manager_email' }, about: 'The work email of the project’s manager.' },
  { key: 'unit_code', label: 'Team code', main: false, kinds: { projects: 'owning_unit_code' }, about: 'The code of the team that owns the project.' },
  { key: 'method', label: 'Method', main: false, kinds: { payments: 'method' }, about: 'How the payment was made, such as bank transfer.' },
  { key: 'bank_reference', label: 'Bank reference', main: false, kinds: { payments: 'bank_reference' }, about: 'The bank’s reference, such as a UTR or cheque number.' },
  { key: 'account', label: 'Account', main: false, kinds: { payments: 'account', costs: 'account' }, about: 'The bank or cash account the money came into or was paid from.' },
]

export const COLUMN_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c]))

export const columnsOf = (kind) => COLUMNS.filter((c) => c.kinds[kind])

// The key of `kind`'s own import that file column `key` fills, or null when the kind does not use it.
export const targetOf = (key, kind) => COLUMN_BY_KEY[key]?.kinds[kind] ?? null

// The file column that fills `target` of `kind` (to name a problem by its column in the file).
export function columnForTarget(kind, target) {
  return COLUMNS.find((c) => c.kinds[kind] === target) || null
}

// Which kinds use a column, in order.
export const kindsUsing = (key) => KIND_ORDER.filter((k) => COLUMN_BY_KEY[key]?.kinds[k])

// Header -> file column, by its name or its label ("Customer Code" is customer_code). One header per column;
// an unmatched header is left out (this file has no "keep as extra details").
export function guessColumns(headers) {
  const byName = new Map()
  for (const col of COLUMNS) {
    byName.set(col.key, col.key)
    const labelKey = columnKey(col.label)
    if (labelKey && !byName.has(labelKey)) byName.set(labelKey, col.key)
  }
  const taken = new Set()
  const mapping = {}
  headers.forEach((header, index) => {
    const found = byName.get(columnKey(header))
    if (found && !taken.has(found)) {
      mapping[index] = found
      taken.add(found)
    } else {
      mapping[index] = '__skip'
    }
  })
  return mapping
}

export const LEFT_OUT = '__skip'

// A required target of a kind with no file column matched to the column that fills it, or a column matched twice.
export function mappingProblems(mapping, headers, kindsInFile, formats) {
  const problems = []
  const used = new Map()
  Object.entries(mapping).forEach(([index, key]) => {
    if (key === LEFT_OUT || !key) return
    ;(used.get(key) || used.set(key, []).get(key)).push(headers[index] || `Column ${Number(index) + 1}`)
  })
  for (const [key, names] of used) {
    if (names.length > 1) problems.push(`${names.join(' and ')} are both matched to “${COLUMN_BY_KEY[key].label}”. Match one of them only.`)
  }
  if (!used.has('type')) problems.push('Match a column to “Type”: every row must say whether it is a customer, project, payment, team or cost.')
  for (const kind of kindsInFile) {
    for (const format of formats?.[kind]?.columns || []) {
      if (format.required !== 'yes') continue
      const column = columnForTarget(kind, format.key)
      if (!column) continue
      if (!used.has(column.key)) {
        problems.push(`Match a column to “${column.label}”: it is needed for ${KINDS[kind].many}.`)
      }
    }
  }
  return problems
}

// Every target this module fills must be a key of the owning service's own column list (its /format).
// A key the service does not list would be dropped or refused, so the file is not sent at all.
export function unknownTargets(formats, kinds = KIND_ORDER) {
  const found = []
  for (const kind of kinds) {
    const known = new Set((formats?.[kind]?.columns || []).map((c) => c.key))
    if (!known.size) continue
    for (const col of columnsOf(kind)) {
      if (!known.has(col.kinds[kind])) found.push({ kind, column: col.key, target: col.kinds[kind] })
    }
  }
  return found
}

export function unknownTargetProblems(formats, kinds = KIND_ORDER) {
  return unknownTargets(formats, kinds).map(
    (t) => `Growth Management cannot take the “${COLUMN_BY_KEY[t.column].label}” column for ${KINDS[t.kind].many} right now. Tell your administrator.`,
  )
}
