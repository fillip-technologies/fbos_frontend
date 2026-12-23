// Opening a past import job: turn the rows the import services return into what the screen shows,
// filter them by result, follow their records, and write them out as a safe CSV.
import Papa from 'papaparse'

export const RESULT_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'added', label: 'Added' },
  { key: 'updated', label: 'Updated' },
  { key: 'left_out', label: 'Left out' },
  { key: 'error', label: 'Error' },
]

const SAVED_LABELS = { added: 'Added', updated: 'Updated', left_out: 'Left out', error: 'Error' }
const CHECKED_LABELS = { added: 'Would be added', updated: 'Would be updated', left_out: 'Would be left out', error: 'Error' }

// Only an imported job saved anything. A job that was only checked, or that failed, saved nothing.
export const jobWasSaved = (job) => job?.status === 'imported'

export function notSavedNote(job) {
  if (!job || jobWasSaved(job)) return ''
  if (job.status === 'failed') return 'Nothing was saved from this job: it failed and everything was undone. The results below are what the check found.'
  return 'Nothing was saved from this job: it was only checked and never imported. The results below are what the check found.'
}

// One of added | updated | left_out | error. A saved job reports what happened (outcome); an unsaved one what the check expects (action).
export function rowResult(row, saved) {
  if (row?.action === 'error') return 'error'
  const key = saved ? row?.outcome : row?.action
  if (key === 'created' || key === 'create') return 'added'
  if (key === 'updated' || key === 'update') return 'updated'
  return 'left_out'
}

export function resultLabel(result, saved) {
  return (saved ? SAVED_LABELS : CHECKED_LABELS)[result] || ''
}

export const filterRows = (rows, filter, saved) =>
  filter === 'all' ? rows : rows.filter((row) => rowResult(row, saved) === filter)

export function resultCounts(rows, saved) {
  const counts = { all: rows.length, added: 0, updated: 0, left_out: 0, error: 0 }
  for (const row of rows) counts[rowResult(row, saved)] += 1
  return counts
}

// What each kind of row is called. Pay is not shown: a salary row gets its name and code only.
export function rowTitle(row, kind) {
  switch (kind) {
    case 'org_units':
      return { title: row.name || '', ref: row.code || '' }
    case 'leads':
      return { title: row.contact_name || '', ref: row.external_ref || '' }
    case 'clients':
    case 'projects':
    case 'milestones':
      return { title: row.name || '', ref: row.code || row.external_ref || '' }
    case 'people':
    case 'leave_balances':
    case 'bank_details':
      return { title: row.display_name || row.summary || '', ref: row.worker_code || row.external_ref || '' }
    case 'salary_structures':
      return { title: row.display_name || '', ref: row.worker_code || row.external_ref || '' }
    case 'payments':
    case 'expenses':
      return { title: row.project_name || row.project_code || '', ref: row.reference || '' }
    // A team cost line shows who and which project; never an amount (the service sends none).
    case 'team':
      return { title: row.employee_name || row.employee_code || '', ref: row.project_code || '' }
    default:
      return { title: '', ref: '' }
  }
}

// The page of the record a row made or matched, or null when the row has none or no such page exists.
// A milestone or a team cost line has no page of its own: it opens its project.
export function recordPath(kind, row) {
  if (!row || row.action === 'error') return null
  const to = (base, id) => (id ? `${base}/${id}` : null)
  switch (kind) {
    case 'org_units':
      return to('/org-units', row.org_unit_id)
    case 'leads':
      return to('/leads', row.lead_id)
    case 'clients':
      return to('/customers', row.client_id)
    case 'projects':
      return to('/projects', row.work_unit_id)
    case 'milestones':
      return to('/projects', row.work_unit_id)
    case 'payments':
      return to('/payments', row.payment_id)
    case 'expenses':
      return to('/expenses', row.expense_id)
    case 'team':
      return to('/projects', row.work_unit_id)
    case 'people':
    case 'leave_balances':
    case 'salary_structures':
    case 'bank_details':
      return to('/people/employees', row.worker_id)
    default:
      return null
  }
}

export const recordLinkLabel = (kind) => (kind === 'milestones' || kind === 'team' ? 'Open project' : 'Open')

// Every message about a row, errors first, as one sentence-style text.
export function rowReason(row) {
  const parts = []
  for (const p of row?.errors || []) parts.push(p.message)
  for (const p of row?.warnings || []) parts.push(p.message)
  return parts.join(' ')
}

// The rows of one job as the screen holds them: the rows so far, where the next page starts
// (`after`, null once the last page is in) and whether that was the last page. These three always
// change together, through the functions below, so they can never disagree.
export const FIRST_AFTER = 1 // file rows start at 2 (row 1 is the header); leads refuse an after_row below 1

export const emptyRows = () => ({ rows: [], after: FIRST_AFTER, complete: false })

// Add the page fetched from `fetchedAfter`. A page that was not fetched from the current cursor
// (a late or repeated answer) changes nothing, so rows are never added twice.
export function applyPage(state, fetchedAfter, page) {
  if (fetchedAfter !== state.after) return state
  const next = page?.next_after_row ?? null
  if (next != null && next <= fetchedAfter) {
    // A page that does not move forward would loop for ever: keep what came, and stay incomplete.
    return { rows: [...state.rows, ...(page?.data || [])], after: fetchedAfter, complete: false, stuck: true }
  }
  return { rows: [...state.rows, ...(page?.data || [])], after: next, complete: next == null }
}

// Load every remaining page from the current cursor. `onState(state)` runs after each page, so a
// page that fails leaves everything loaded so far in place, and a retry carries on from the cursor.
export async function loadRemaining(state, fetchPage, { onState, shouldStop, maxPages = 200 } = {}) {
  let current = state
  for (let pages = 0; pages < maxPages && !current.complete; pages += 1) {
    if (shouldStop?.()) return current
    const fetchedAfter = current.after
    current = applyPage(current, fetchedAfter, await fetchPage(fetchedAfter))
    onState?.(current)
    if (current.stuck) throw new Error('Could not load every row. Try again.')
  }
  if (!current.complete) throw new Error('Could not load every row. Try again.')
  return current
}

// One load at a time: filter, CSV and "show more" all start through this.
export const canStartLoad = (busy) => !busy

// What the table should say when no row is shown. While a filter is on and not every row is in,
// the answer is "not known yet", never "none".
export function emptyNote(state, filter) {
  if (state.rows.length === 0 && state.complete) return 'This job has no rows.'
  if (filter !== 'all' && !state.complete) return 'Not every row is loaded yet, so this result cannot be counted. Load all rows to see it.'
  if (state.rows.length === 0) return ''
  return 'No rows with this result.'
}

// What retrying repeats: the load that failed, from where it stopped.
export const retryKind = (failedKind) => failedKind || 'first'

// A cell starting with = + - @ (or a tab or line break, even after spaces) would run as a formula in a spreadsheet.
const FORMULA_START = /^[\t\r\n ]*[=+\-@]|^[\t\r\n]/

export const csvCell = (value) => {
  const text = value == null ? '' : String(value)
  return FORMULA_START.test(text) ? `'${text}` : text
}

// All the rows of a job as CSV text (without the byte-order mark that Excel wants; the caller adds it).
export function rowsCsv(rows, { kind, saved }) {
  const lines = rows.map((row) => {
    const { title, ref } = rowTitle(row, kind)
    return {
      row: row.row_no,
      result: resultLabel(rowResult(row, saved), saved),
      name: csvCell(title),
      reference: csvCell(ref),
      reason: csvCell(rowReason(row)),
    }
  })
  return Papa.unparse(lines, { columns: ['row', 'result', 'name', 'reference', 'reason'] })
}
