// "Everything in one file": split the rows of the file by kind, keep each row's number in the original
// file, and notice what would be lost (a value in a column its kind does not use, a row of no known kind).
import { batches } from '../csvImport.js'
import { COLUMN_BY_KEY, KIND_ORDER, KINDS, LEFT_OUT, parseType, targetOf } from './columns.js'

export const MAX_ROWS = 10000
export const MAX_PAYMENTS = 2000
export const MAX_COSTS = 2000
// The services take row numbers up to this (a file of 10,000 rows has its last row at line 10,001).
export const MAX_ROW_NUMBER = 10001

const text = (cell) => (cell == null ? '' : String(cell).trim())

// A message about one row of the file. `kind` is null for a row whose kind is not known.
const problem = (rowNo, kind, level, column, message) => ({ rowNo, kind, level, column, message, source: 'file' })

// Splits the file. `rows` come from readCsv ({ rowNo, cells }); `mapping` maps a header index to a file column key.
export function buildPlan({ headers, rows, mapping }) {
  const typeIndex = Object.keys(mapping).find((i) => mapping[i] === 'type')
  const columnIndexes = Object.entries(mapping)
    .filter(([, key]) => key && key !== LEFT_OUT && key !== 'type')
    .map(([index, key]) => ({ index: Number(index), key }))

  const kinds = Object.fromEntries(KIND_ORDER.map((kind) => [kind, []]))
  const problems = []
  let maxRowNo = 0

  for (const row of rows) {
    maxRowNo = Math.max(maxRowNo, row.rowNo)
    const typed = typeIndex === undefined ? '' : text(row.cells[Number(typeIndex)])
    const kind = parseType(typed)
    if (!kind) {
      problems.push(
        problem(
          row.rowNo,
          null,
          'error',
          'Type',
          typed
            ? `“${typed}” is not a type Growth Management knows. Use customer, project, payment, team or cost.`
            : 'This row has no type. Use customer, project, payment, team or cost.',
        ),
      )
      continue
    }
    const values = {}
    for (const { index, key } of columnIndexes) {
      const value = text(row.cells[index])
      if (!value) continue
      const target = targetOf(key, kind)
      if (target) values[target] = value
      else {
        problems.push(
          problem(
            row.rowNo,
            kind,
            'warning',
            COLUMN_BY_KEY[key].label,
            `“${COLUMN_BY_KEY[key].label}” is filled in, but it is not used for ${KINDS[kind].many}, so it is left out.`,
          ),
        )
      }
    }
    kinds[kind].push({ row_no: row.rowNo, values })
  }

  const presentKinds = KIND_ORDER.filter((kind) => kinds[kind].length > 0)
  const unknownRows = problems.filter((p) => p.kind === null).length
  const counts = Object.fromEntries(KIND_ORDER.map((kind) => [kind, kinds[kind].length]))
  const leftOut = headers
    .map((header, index) => ({ header, index }))
    .filter(({ index }) => !mapping[index] || mapping[index] === LEFT_OUT)
  return {
    kinds,
    counts,
    presentKinds,
    problems,
    unknownRows,
    totalRows: rows.length,
    maxRowNo,
    leftOut,
  }
}

// Each kind's rows in batches of the size its own /format allows.
export function batchesFor(plan, kind, size) {
  return batches(plan.kinds[kind], size > 0 ? size : 500)
}

// Columns matched to a file column that no row of the file uses (every kind in the file ignores it).
export function unusedMatches(plan, mapping) {
  const present = new Set(plan.presentKinds)
  return Object.values(mapping)
    .filter((key) => key && key !== LEFT_OUT && key !== 'type')
    .filter((key) => !Object.keys(COLUMN_BY_KEY[key].kinds).some((kind) => present.has(kind)))
    .map((key) => COLUMN_BY_KEY[key].label)
}

// What stops the file before anything is sent. `can` says which kinds the person may import,
// `booksStart` is the books start date: undefined when not known, null when not set.
export function limitProblems(plan) {
  const out = []
  if (plan.totalRows === 0) out.push('The file has column names but no rows.')
  if (plan.totalRows > MAX_ROWS) {
    out.push(`The file has ${plan.totalRows.toLocaleString('en-IN')} rows; at most ${MAX_ROWS.toLocaleString('en-IN')} can be imported at once. Split it into smaller files.`)
  }
  if (plan.counts.payments > MAX_PAYMENTS) {
    out.push(`The file has ${plan.counts.payments.toLocaleString('en-IN')} payments; at most ${MAX_PAYMENTS.toLocaleString('en-IN')} can be imported at once. Split them into smaller files.`)
  }
  if (plan.counts.costs > MAX_COSTS) {
    out.push(`The file has ${plan.counts.costs.toLocaleString('en-IN')} other costs; at most ${MAX_COSTS.toLocaleString('en-IN')} can be imported at once. Split them into smaller files.`)
  }
  if (plan.maxRowNo > MAX_ROW_NUMBER) {
    out.push(`A row sits at line ${plan.maxRowNo.toLocaleString('en-IN')} of the file; rows must be within the first ${MAX_ROW_NUMBER.toLocaleString('en-IN')} lines. Take out the blank lines.`)
  }
  return out
}

export function permissionProblems(plan, can) {
  return plan.presentKinds
    .filter((kind) => !can[kind])
    .map((kind) => `The file has ${KINDS[kind].many}, but you may not import ${KINDS[kind].many}. Ask an administrator, or take those rows out of the file.`)
}

export const BOOKS_START_LINK = { to: '/books?tab=months', label: 'Set the books start date' }

// Payments and other costs need the books start date. Returns { text, link } or null.
export function booksStartProblem(plan, booksStart) {
  const needs = plan.counts.payments > 0 || plan.counts.costs > 0
  if (!needs || booksStart !== null) return null
  return {
    text: 'The file has payments or other costs, and the books start date is not set. Set it first: it decides which of them are kept as history and which go into the accounts.',
    link: BOOKS_START_LINK,
  }
}
