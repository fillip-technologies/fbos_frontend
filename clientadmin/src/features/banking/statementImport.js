// Pure helpers for reading CSV / XLS / XLSX bank statements in the browser, guessing the
// header row, pre-filling column mapping (saved mapping -> preset -> generic aliases),
// validating amount styles, and exporting problem rows.
// Amounts are kept as strings so they never pass through JS floats.
import Papa from 'papaparse'
import { SKIP, columnKey, guessMapping } from '../../shared/utils/csvImport.js'
import { STATEMENT_PRESETS, matchStatementPreset } from './statementPresets.js'

const HEADER_SCAN_ROWS = 30

const DATE_HEADER_HINTS = new Set([
  'date',
  'txn_date',
  'transaction_date',
  'posting_date',
  'tran_date',
  'trans_date',
  'value_date',
  'value_dt',
])

const OTHER_HEADER_HINTS = new Set([
  'description',
  'narration',
  'particulars',
  'details',
  'remarks',
  'debit',
  'credit',
  'withdrawal',
  'withdrawal_amt',
  'deposit',
  'deposit_amt',
  'amount',
  'balance',
  'closing_balance',
  'reference',
  'ref',
  'utr',
  'dr_cr',
])

const GENERIC_ALIASES = {
  date: ['date', 'txn_date', 'transaction_date', 'tran_date', 'trans_date', 'posting_date'],
  value_date: ['value_date', 'value_dt', 'val_date'],
  description: ['description', 'narration', 'particulars', 'transaction_remarks', 'remarks', 'details'],
  reference: ['reference', 'ref', 'ref_no', 'reference_no', 'utr', 'chq_ref_no', 'cheque_no', 'chq_no', 'instrument_id'],
  debit: ['debit', 'debit_amount', 'debit_amt', 'withdrawal', 'withdrawal_amt', 'withdrawals', 'dr_amount'],
  credit: ['credit', 'credit_amount', 'credit_amt', 'deposit', 'deposit_amt', 'deposits', 'cr_amount'],
  amount: ['amount', 'txn_amount', 'transaction_amount', 'net_amount'],
  dr_cr: ['dr_cr', 'cr_dr', 'd_c', 'type', 'debit_credit', 'dr/cr', 'cr/dr'],
  balance: ['balance', 'closing_balance', 'running_balance', 'bal', 'closing_bal'],
}

const isRowBlank = (cells) => !Array.isArray(cells) || cells.every((cell) => String(cell ?? '').trim() === '')

export function extractCsvGrid(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '')
  const { delimiter } = Papa.parse(clean, { preview: 50, skipEmptyLines: 'greedy' }).meta
  const parsed = Papa.parse(clean, { delimiter, skipEmptyLines: false })
  return {
    grid: (parsed.data || []).map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : [])),
    problems: (parsed.errors || []).filter((e) => e.type === 'Quotes').map((e) => `Row ${e.row + 1}: ${e.message}`),
  }
}

function formatDateObjectDDMMYYYY(d) {
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = String(d.getFullYear())
  return `${day}/${month}/${year}`
}

export function extractWorkbookGrid(buffer, XLSX) {
  const workbook = XLSX.read(buffer, { type: 'array', cellNF: true })
  const firstSheetName = workbook.SheetNames?.[0]
  if (!firstSheetName) return { grid: [], problems: ['The workbook contains no sheets.'], dateCols: [] }
  const sheet = workbook.Sheets[firstSheetName]
  const ref = sheet?.['!ref']
  if (!ref) return { grid: [], problems: [], dateCols: [] }

  const range = XLSX.utils.decode_range(ref)
  const grid = []
  const dateColSet = new Set()

  // Read cells by value rather than display text (`raw: false` turns dates into US m/d/yy
  // and truncates decimals on `#,##0`-formatted amount cells).
  for (let r = 0; r <= range.e.r; r += 1) {
    const row = []
    for (let c = 0; c <= range.e.c; c += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })]
      if (!cell || cell.v === undefined || cell.v === null) {
        row.push('')
      } else if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) {
        row.push(XLSX.SSF.format('dd/mm/yyyy', cell.v))
        dateColSet.add(c)
      } else if (cell.t === 'd' && cell.v instanceof Date) {
        row.push(formatDateObjectDDMMYYYY(cell.v))
        dateColSet.add(c)
      } else if (cell.t === 'n') {
        row.push(String(cell.v))
      } else if (cell.t === 'b') {
        row.push(cell.v ? 'TRUE' : 'FALSE')
      } else {
        row.push(cell.w != null ? String(cell.w) : String(cell.v))
      }
    }
    grid.push(row)
  }

  return {
    grid,
    problems: [],
    dateCols: Array.from(dateColSet),
  }
}

// Guess the 0-based index of the statement's table header row.
export function guessHeaderRow(grid) {
  if (!Array.isArray(grid) || grid.length === 0) return 0
  const limit = Math.min(grid.length, HEADER_SCAN_ROWS)
  let firstDateOnly = -1
  for (let i = 0; i < limit; i += 1) {
    const keys = (grid[i] || []).map((cell) => columnKey(cell)).filter(Boolean)
    if (keys.length === 0) continue
    const hasDate = keys.some((k) => DATE_HEADER_HINTS.has(k) || k.endsWith('_date') || k === 'dt')
    const hasOther = keys.some((k) => OTHER_HEADER_HINTS.has(k) || k.includes('narration') || k.includes('particular') || k.includes('withdrawal') || k.includes('deposit') || k.includes('balance'))
    if (hasDate && hasOther) return i
    if (hasDate && firstDateOnly === -1) firstDateOnly = i
  }
  return firstDateOnly !== -1 ? firstDateOnly : 0
}

// Slice grid starting at headerRowIndex; preserves 1-based spreadsheet row numbers.
export function rowsFromGrid(grid, headerRowIndex) {
  const safeIndex = Math.max(0, Math.min(Number(headerRowIndex) || 0, Math.max(0, (grid?.length || 1) - 1)))
  const headerCells = grid?.[safeIndex] || []
  const headers = headerCells.map((cell) => String(cell ?? '').trim())
  const rows = []
  for (let i = safeIndex + 1; i < (grid?.length || 0); i += 1) {
    const cells = grid[i]
    if (isRowBlank(cells)) continue
    rows.push({ rowNo: i + 1, cells })
  }
  return { headers, rows }
}

// Convert index-keyed UI mapping ({ 0: 'date', 1: SKIP }) to backend field-keyed mapping ({ date: 'Txn Date' }).
export function toBackendMapping(uiMapping, headers) {
  const out = {}
  Object.entries(uiMapping || {}).forEach(([index, field]) => {
    if (!field || field === SKIP) return
    const header = headers[Number(index)]
    if (header) out[field] = header
  })
  return out
}

// Guess column mapping using: (1) account's saved mapping, (2) bank preset, (3) generic aliases.
export function guessStatementMapping(headers, fields, savedMapping = null, presets = STATEMENT_PRESETS) {
  const normalized = headers.map((h) => columnKey(h))
  const empty = Object.fromEntries(headers.map((_, idx) => [idx, SKIP]))

  // 1. Saved mapping from the account's previous import.
  const savedCols = savedMapping?.mapping
  if (savedCols && typeof savedCols === 'object') {
    const allowedFields = new Set((fields || []).map((f) => f.key))
    const byHeaderKey = new Map()
    Object.entries(savedCols).forEach(([field, colHeader]) => {
      if (!allowedFields.has(field) || !colHeader) return
      const key = columnKey(colHeader)
      if (key && !byHeaderKey.has(key)) byHeaderKey.set(key, field)
    })
    const uiMap = { ...empty }
    const taken = new Set()
    let matchedCount = 0
    normalized.forEach((hKey, idx) => {
      const field = hKey ? byHeaderKey.get(hKey) : null
      if (field && !taken.has(field)) {
        uiMap[idx] = field
        taken.add(field)
        matchedCount += 1
      }
    })
    if (matchedCount >= 2) {
      return { mapping: uiMap, dateFormat: savedMapping.date_format || null, source: 'saved' }
    }
  }

  // 2. Bank preset (populated only from user-supplied samples).
  const presetHit = matchStatementPreset(headers, presets)
  if (presetHit) {
    return {
      mapping: { ...empty, ...presetHit.mapping },
      dateFormat: presetHit.dateFormat,
      source: presetHit.preset.id,
    }
  }

  // 3. Generic field keys/labels + standard accounting aliases.
  const base = guessMapping(headers, fields, { allowExtra: false })
  const taken = new Set(Object.values(base).filter((v) => v && v !== SKIP))
  const allowedFields = new Set((fields || []).map((f) => f.key))
  normalized.forEach((hKey, idx) => {
    if (!hKey || base[idx] !== SKIP) return
    for (const [field, aliases] of Object.entries(GENERIC_ALIASES)) {
      if (!allowedFields.has(field) || taken.has(field)) continue
      if (aliases.includes(hKey) || aliases.some((a) => columnKey(a) === hKey)) {
        base[idx] = field
        taken.add(field)
        break
      }
    }
  })
  return { mapping: base, dateFormat: null, source: 'generic' }
}

// Validate duplicates, required fields (date, description), and exactly one amount style.
export function statementMappingProblems(uiMapping, headers) {
  const problems = []
  const byField = {}
  Object.entries(uiMapping || {}).forEach(([index, field]) => {
    if (!field || field === SKIP) return
    ;(byField[field] ||= []).push(headers[Number(index)] || `Column ${Number(index) + 1}`)
  })
  Object.entries(byField).forEach(([field, names]) => {
    if (names.length > 1) {
      problems.push(`${names.join(' and ')} are both mapped to ${field}; map one column only.`)
    }
  })
  if (!byField.date) problems.push('Map a column to Transaction date.')
  if (!byField.description) problems.push('Map a column to Description / narration.')

  const hasDebit = Boolean(byField.debit)
  const hasCredit = Boolean(byField.credit)
  const hasAmount = Boolean(byField.amount)
  const hasDrCr = Boolean(byField.dr_cr)

  const validDebitCredit = hasDebit && hasCredit && !hasAmount && !hasDrCr
  const validSignedAmount = hasAmount && !hasDebit && !hasCredit && !hasDrCr
  const validAmountDrCr = hasAmount && hasDrCr && !hasDebit && !hasCredit

  if (!validDebitCredit && !validSignedAmount && !validAmountDrCr) {
    problems.push('Map exactly one amount style: Debit + Credit, Amount, or Amount + Dr / Cr.')
  }
  return problems
}

// Convert one parsed row into { row_no, values } keyed by backend field name (strings only).
export function statementRowValues(row, headers, uiMapping) {
  const values = {}
  headers.forEach((_, index) => {
    const field = uiMapping[index]
    if (!field || field === SKIP) return
    const cell = row.cells[index]
    values[field] = cell == null ? '' : String(cell)
  })
  return { row_no: row.rowNo, values }
}

export function statementProblemsCsv(rows) {
  const lines = []
  for (const row of rows || []) {
    const baseDate = row.values?.date || ''
    const baseDesc = row.values?.description || ''
    for (const p of row.problems || []) {
      lines.push({
        row: row.row_no,
        severity: p.severity,
        field: p.field,
        issue: p.issue,
        date: baseDate,
        description: baseDesc,
      })
    }
  }
  return Papa.unparse(lines, { columns: ['row', 'severity', 'field', 'issue', 'date', 'description'] })
}
