// Shared CSV import helpers: reading CSV files in the browser, matching columns to a backend
// /format schema, batching rows for check-first validation, and exporting problem rows.
import Papa from 'papaparse'

// Unmatched file column: kept under its own header (when supported) or left out.
export const KEEP = '__keep'
export const SKIP = '__skip'

export const REQUIRED_LABELS = {
  yes: 'Required',
  recommended: 'Recommended',
  email_or_phone: 'Email or phone',
  when_disqualified: 'If disqualified',
  no: 'Optional',
}

// Normalizes a CSV column header into a snake_case format key.
export const columnKey = (header) =>
  String(header ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')

const isBlank = (cells) => cells.every((cell) => String(cell ?? '').trim() === '')

// A file's bytes as text. Excel's "CSV UTF-8" is UTF-8; its plain "CSV (Comma delimited)" is the
// Windows code page, which read as UTF-8 would turn "José" into "Jos�". `encoding` says which was used.
export function decodeCsv(bytes) {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' }
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' }
  }
}

// Parses CSV text into { headers, rows: [{ rowNo, cells }], problems }. Preserves spreadsheet row numbers.
export function readCsv(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '')
  // Blank lines (every Excel file ends with one) stop Papa guessing the separator, so a file saved
  // with semicolons would read as one column: guess it without them, then parse keeping them.
  const { delimiter } = Papa.parse(clean, { preview: 50, skipEmptyLines: 'greedy' }).meta
  const parsed = Papa.parse(clean, { delimiter, skipEmptyLines: false })
  const [headerCells = [], ...lines] = parsed.data
  const headers = headerCells.map((h) => String(h ?? '').trim())
  const rows = []
  lines.forEach((cells, index) => {
    if (!Array.isArray(cells) || isBlank(cells)) return
    rows.push({ rowNo: index + 2, cells })
  })
  return {
    headers,
    rows,
    problems: parsed.errors.filter((e) => e.type === 'Quotes').map((e) => `Row ${e.row + 1}: ${e.message}`),
  }
}

// Matches each header index to a format column key (or label alias, at most once per key), else KEEP or SKIP.
export function guessMapping(headers, columns, { allowExtra = true } = {}) {
  const byAlias = new Map()
  for (const col of columns || []) {
    byAlias.set(col.key, col.key)
    if (col.label) {
      const labelKey = columnKey(col.label)
      if (labelKey && !byAlias.has(labelKey)) byAlias.set(labelKey, col.key)
    }
  }
  const taken = new Set()
  const fallback = allowExtra ? KEEP : SKIP
  const mapping = {}
  headers.forEach((header, index) => {
    const key = columnKey(header)
    const matched = key ? byAlias.get(key) : null
    if (!key) {
      mapping[index] = SKIP
    } else if (matched && !taken.has(matched)) {
      mapping[index] = matched
      taken.add(matched)
    } else {
      mapping[index] = fallback
    }
  })
  return mapping
}

// Checks duplicate matches, required format columns, and any spec-specific rule.
export function mappingProblems(mapping, headers, columns = [], extraCheck = null) {
  const problems = []
  const byKey = {}
  Object.entries(mapping).forEach(([index, key]) => {
    if (key === KEEP || key === SKIP) return
    ;(byKey[key] ||= []).push(headers[index] || `Column ${Number(index) + 1}`)
  })
  Object.entries(byKey).forEach(([key, names]) => {
    if (names.length > 1) problems.push(`${names.join(' and ')} are both matched to ${key}; match one of them only.`)
  })
  Object.entries(mapping).forEach(([index, key]) => {
    const header = headers[index]
    if (key === KEEP && byKey[header]) {
      problems.push(`${header} and ${byKey[header].join(' and ')} would both fill ${header}; leave one of them out.`)
    }
  })
  for (const col of columns) {
    if (col.required === 'yes' && !byKey[col.key]) {
      problems.push(`Match a column to ${col.key}: ${col.label || col.key} is required.`)
    }
  }
  if (extraCheck) extraCheck(byKey, problems)
  return problems
}

// Converts one parsed row into { row_no, values } for POST /rows. A kept column goes under its own
// header, so a matched column wins when both name the same key (e.g. "Contact Name" and "contact_name").
export function rowValues(row, headers, mapping) {
  const matched = {}
  const kept = {}
  headers.forEach((header, index) => {
    const key = mapping[index]
    if (!key || key === SKIP) return
    const cell = row.cells[index]
    const value = cell == null ? null : String(cell)
    if (key === KEEP) kept[header] = value
    else matched[key] = value
  })
  return { row_no: row.rowNo, values: { ...kept, ...matched } }
}

export function batches(items, size) {
  const out = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

// Serializes checked rows with errors or warnings as a downloadable CSV.
export function problemsCsv(rows, { nameHeader = 'contact_name', refHeader = 'external_ref', labelOf } = {}) {
  const lines = []
  for (const row of rows) {
    const info = labelOf ? labelOf(row) : { title: row.contact_name || '', ref: row.external_ref || '' }
    for (const [kind, list] of [['error', row.errors], ['warning', row.warnings]]) {
      for (const p of list || []) {
        lines.push({
          row: row.row_no,
          kind,
          column: p.column || '',
          message: p.message,
          [nameHeader]: info.title || '',
          [refHeader]: info.ref || '',
        })
      }
    }
  }
  return Papa.unparse(lines, { columns: ['row', 'kind', 'column', 'message', nameHeader, refHeader] })
}

export function checkSummary(job) {
  if (!job) return ''
  const parts = [`${job.to_create} new`]
  if (job.to_update) parts.push(`${job.to_update} to update`)
  if (job.to_skip) parts.push(`${job.to_skip} already imported`)
  if (job.error_rows) parts.push(`${job.error_rows} with errors`)
  return `${job.checked_rows} of ${job.total_rows} rows checked: ${parts.join(', ')}.`
}
