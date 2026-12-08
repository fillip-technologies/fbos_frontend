// Importing leads from a CSV file: reading the file, matching its columns to the lead format, and
// cutting it into batches for the check (no React; tested in tests/lead_import.test.mjs). The format
// itself comes from revenue (GET /lead-imports/format), so the columns are never listed twice.
import Papa from 'papaparse'

// A file column not matched to the format: kept with the lead's imported details, or left out.
export const KEEP = '__keep'
export const SKIP = '__skip'

// A column name as the format names it: `Owner Email`, `owner-email` and `OWNER_EMAIL` are `owner_email`
// (the same rule as revenue's column_key).
export const columnKey = (header) =>
  String(header ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')

const isBlank = (cells) => cells.every((cell) => String(cell ?? '').trim() === '')

// The file as { headers, rows: [{ rowNo, cells }] }. Row numbers are the spreadsheet's (the header is
// row 1), so blank rows, which are left out, leave gaps; a BOM before the first header is dropped.
export function readCsv(text) {
  const parsed = Papa.parse(String(text ?? '').replace(/^﻿/, ''), { skipEmptyLines: false })
  const [headerCells = [], ...lines] = parsed.data
  const headers = headerCells.map((h) => String(h ?? '').trim())
  const rows = []
  lines.forEach((cells, index) => {
    if (!Array.isArray(cells) || isBlank(cells)) return
    rows.push({ rowNo: index + 2, cells })
  })
  return { headers, rows, problems: parsed.errors.filter((e) => e.type === 'Quotes').map((e) => `Row ${e.row + 1}: ${e.message}`) }
}

// header → format column key, or KEEP for a column the format doesn't have. An empty header is left out.
export function guessMapping(headers, columns) {
  const known = new Set(columns.map((c) => c.key))
  const taken = new Set()
  const mapping = {}
  headers.forEach((header, index) => {
    const key = columnKey(header)
    if (!key) {
      mapping[index] = SKIP
    } else if (known.has(key) && !taken.has(key)) {
      mapping[index] = key
      taken.add(key)
    } else {
      mapping[index] = KEEP
    }
  })
  return mapping
}

// What stops the file going to the check: a format column matched twice, or no column for the name
// or for both the email and the phone.
export function mappingProblems(mapping, headers) {
  const problems = []
  const byKey = {}
  Object.entries(mapping).forEach(([index, key]) => {
    if (key === KEEP || key === SKIP) return
    ;(byKey[key] ||= []).push(headers[index] || `Column ${Number(index) + 1}`)
  })
  Object.entries(byKey).forEach(([key, names]) => {
    if (names.length > 1) problems.push(`${names.join(' and ')} are both matched to ${key}; match one of them only.`)
  })
  if (!byKey.contact_name) problems.push('Match a column to contact_name: every lead needs a name.')
  if (!byKey.contact_email && !byKey.contact_phone) problems.push('Match a column to contact_email or contact_phone: every lead needs one of them.')
  return problems
}

// One row as the check takes it: { row_no, values } keyed by format column, or by the file's own header
// for columns kept as imported details.
export function rowValues(row, headers, mapping) {
  const values = {}
  headers.forEach((header, index) => {
    const key = mapping[index]
    if (!key || key === SKIP) return
    const cell = row.cells[index]
    values[key === KEEP ? header : key] = cell == null ? null : String(cell)
  })
  return { row_no: row.rowNo, values }
}

export function batches(items, size) {
  const out = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

// The checked rows with an error or a warning, one line per problem, as a CSV to fix the file with.
export function problemsCsv(rows) {
  const lines = []
  for (const row of rows) {
    for (const [kind, list] of [['error', row.errors], ['warning', row.warnings]]) {
      for (const p of list || []) {
        lines.push({ row: row.row_no, kind, column: p.column || '', message: p.message, contact_name: row.contact_name || '', external_ref: row.external_ref || '' })
      }
    }
  }
  return Papa.unparse(lines, { columns: ['row', 'kind', 'column', 'message', 'contact_name', 'external_ref'] })
}

// What the check found, for the summary line.
export function checkSummary(job) {
  if (!job) return ''
  const parts = [`${job.to_create} new`]
  if (job.to_update) parts.push(`${job.to_update} to update`)
  if (job.to_skip) parts.push(`${job.to_skip} already imported`)
  if (job.error_rows) parts.push(`${job.error_rows} with errors`)
  return `${job.checked_rows} of ${job.total_rows} rows checked: ${parts.join(', ')}.`
}

export const REQUIRED_LABELS = {
  yes: 'Required',
  recommended: 'Recommended',
  email_or_phone: 'Email or phone',
  when_disqualified: 'If disqualified',
  no: 'Optional',
}
