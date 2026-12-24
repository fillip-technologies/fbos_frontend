// "Everything in one file": what the check found, put together from the answers of each kind's own check.
import Papa from 'papaparse'
import { csvCell, rowTitle } from '../importRows.js'
import { KIND_ORDER, KINDS, columnForTarget } from './columns.js'

// The name of the answer that holds the job, in each kind's check response.
export const JOB_KEY = {
  customers: 'client_import',
  projects: 'project_import',
  payments: 'payment_import',
  team: 'project_import',
  costs: 'expense_import',
}

const n = (value) => Number(value ?? 0)

// One kind's counts from its job: new, already there, wrong.
export function partCounts(job) {
  return {
    total: n(job?.total_rows),
    checked: n(job?.checked_rows),
    isNew: n(job?.to_create) + n(job?.to_update),
    already: n(job?.to_skip),
    wrong: n(job?.error_rows),
  }
}

// After the import: what each kind did.
export function savedCounts(job) {
  return { added: n(job?.created) + n(job?.updated), already: n(job?.skipped) }
}

// The rows with problems of one kind, by row number in the file. A row checked again replaces its old answer.
export function applyCheckedRows(store, rows) {
  const next = { ...store }
  for (const row of rows || []) {
    if (row.errors?.length || row.warnings?.length) next[row.row_no] = row
    else delete next[row.row_no]
  }
  return next
}

// Everything to look at, in one list: what the services said about each kind, and what the file itself shows.
// `labels` turns a service's key into the file column's label (so no one reads `amount_received`).
export function collectProblems(storesByKind, fileProblems = []) {
  const list = [...fileProblems]
  for (const kind of KIND_ORDER) {
    for (const row of Object.values(storesByKind?.[kind] || {})) {
      const { title, ref } = rowTitle(row, KINDS[kind].rowKind)
      for (const [level, items] of [['error', row.errors], ['warning', row.warnings]]) {
        for (const item of items || []) {
          list.push({
            rowNo: row.row_no,
            kind,
            level,
            column: columnLabel(kind, item.column),
            message: item.message,
            title,
            ref,
            source: 'service',
          })
        }
      }
    }
  }
  return list.sort(
    (a, b) => a.rowNo - b.rowNo || (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1) || String(a.message).localeCompare(String(b.message)),
  )
}

// A service names a column by its own key; the file's name for it reads better.
function columnLabel(kind, key) {
  if (!key) return ''
  return columnForTarget(kind, key)?.label || ''
}

export const KIND_FILTERS = [{ key: 'all', label: 'All' }, ...KIND_ORDER.map((kind) => ({ key: kind, label: KINDS[kind].label })), { key: 'none', label: 'No type' }]
export const LEVEL_FILTERS = [
  { key: 'all', label: 'Errors and warnings' },
  { key: 'error', label: 'Errors' },
  { key: 'warning', label: 'Warnings' },
]

export function filterProblems(list, { kind = 'all', level = 'all' } = {}) {
  return list.filter(
    (p) => (kind === 'all' || (kind === 'none' ? p.kind === null : p.kind === kind)) && (level === 'all' || p.level === level),
  )
}

export const countLevel = (list, level) => list.filter((p) => p.level === level).length

// Kinds with something to look at, for the filter.
export const kindsWithProblems = (list) => new Set(list.map((p) => p.kind))

// What the problems download holds. Text from the file is made safe against spreadsheet formulas.
export function problemsCsv(list) {
  const lines = list.map((p) => ({
    row: p.rowNo,
    type: p.kind ? KINDS[p.kind].label : 'No type',
    result: p.level === 'error' ? 'Error' : 'Warning',
    column: csvCell(p.column || ''),
    name: csvCell(p.title || ''),
    reference: csvCell(p.ref || ''),
    reason: csvCell(p.message),
  }))
  return Papa.unparse(lines, { columns: ['row', 'type', 'result', 'column', 'name', 'reference', 'reason'] })
}

// Whether the whole file is checked and what that means for the import button.
export function checkOutcome({ plan, parts, problems }) {
  const kinds = plan.presentKinds
  const allChecked = kinds.every((kind) => {
    const c = partCounts(parts[kind]?.job)
    return parts[kind]?.complete && c.checked >= c.total && c.total === plan.counts[kind]
  })
  const errors = countLevel(problems, 'error')
  const serverErrors = kinds.reduce((sum, kind) => sum + partCounts(parts[kind]?.job).wrong, 0)
  const warnings = countLevel(problems, 'warning')
  return {
    allChecked,
    errors: serverErrors + plan.unknownRows || errors, // rows, not messages: one row can have several
    warnings,
    canImport: allChecked && errors === 0 && serverErrors === 0 && plan.unknownRows === 0 && kinds.length > 0,
  }
}

// The table of counts, one line per kind that is in the file.
export function countRows(plan, parts) {
  const lines = plan.presentKinds.map((kind) => ({ kind, label: KINDS[kind].label, inFile: plan.counts[kind], ...partCounts(parts[kind]?.job) }))
  if (plan.unknownRows > 0) lines.push({ kind: null, label: 'No known type', inFile: plan.unknownRows, checked: plan.unknownRows, isNew: 0, already: 0, wrong: plan.unknownRows })
  return lines
}

// How many rows were checked so far, of all that will be sent.
export function checkProgress(plan, parts) {
  const total = plan.presentKinds.reduce((sum, kind) => sum + plan.counts[kind], 0)
  const done = plan.presentKinds.reduce((sum, kind) => sum + Math.min(plan.counts[kind], partCounts(parts[kind]?.job).checked), 0)
  return { done, total }
}
