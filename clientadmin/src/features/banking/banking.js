// Pure banking rules without React (tested in tests/banking.test.mjs).
// All arithmetic uses integer paise so split totals and BRS differences avoid float drift.

export const MONEY_KIND_LABELS = {
  bank: 'Bank account',
  cash: 'Cash',
  card: 'Credit card',
  gateway: 'Payment gateway',
}

export const TXN_STATUS_LABELS = {
  unreviewed: 'To review',
  categorized: 'Categorized',
  matched: 'Matched',
  transfer: 'Transfer',
  excluded: 'Excluded',
}

export const TXN_STATUS_BADGE = {
  unreviewed: 'pending',
  categorized: 'completed',
  matched: 'paid',
  transfer: 'active',
  excluded: 'closed',
}

export const RECORD_TYPE_LABELS = {
  payment: 'Payment',
  expense: 'Expense',
  income: 'Other income',
  investment: 'Investment',
  transfer: 'Transfer',
  journal_entry: 'Journal entry',
  vendor_payment: 'Vendor payment',
  statutory_payment: 'Statutory payment',
}

export const RECON_STATUS_LABELS = {
  in_progress: 'In progress',
  finished: 'Finished',
  undone: 'Undone',
}

export const RECON_STATUS_BADGE = {
  in_progress: 'pending',
  finished: 'paid',
  undone: 'closed',
}

export const BANK_ONLY_REASONS = {
  unreviewed: 'Not reviewed yet',
  waiting_for_approval: 'Waiting for approval',
  in_books_after_statement_date: 'Recorded after statement date',
}

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/

export function toPaise(value) {
  if (value === null || value === undefined || value === '') return 0
  const cleaned = String(value).replace(/,/g, '').replace(/₹/g, '').trim()
  if (!cleaned) return 0
  const negative = cleaned.startsWith('-')
  const abs = negative || cleaned.startsWith('+') ? cleaned.slice(1).trim() : cleaned
  if (!/^\d+(?:\.\d{0,2})?$/.test(abs)) return NaN
  const [whole, frac = ''] = abs.split('.')
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return negative ? -paise : paise
}

export function fromPaise(paise) {
  if (!Number.isFinite(paise)) return '0.00'
  const sign = paise < 0 ? '-' : ''
  const abs = Math.abs(Math.round(paise))
  const whole = Math.floor(abs / 100)
  const frac = String(abs % 100).padStart(2, '0')
  return `${sign}${whole}.${frac}`
}

export function splitTotalPaise(splits) {
  let total = 0
  for (const s of splits || []) {
    const p = toPaise(s?.amount)
    if (!Number.isFinite(p) || p <= 0) return NaN
    total += p
  }
  return total
}

export function splitsMatchLine(splits, lineAmount) {
  if (!Array.isArray(splits) || splits.length === 0) return false
  const target = toPaise(lineAmount)
  const total = splitTotalPaise(splits)
  return Number.isFinite(target) && Number.isFinite(total) && total === target
}

export function remainingSplitAmount(splits, lineAmount) {
  const target = toPaise(lineAmount)
  let used = 0
  for (const s of splits || []) {
    const p = toPaise(s?.amount)
    if (Number.isFinite(p) && p > 0) used += p
  }
  return fromPaise(target - used)
}

export function reconciliationDifference({
  statementBalance,
  booksBalance,
  booksOnly = [],
  bankOnly = [],
  accountType = 'asset',
}) {
  const stmt = toPaise(statementBalance)
  const books = toPaise(booksBalance)
  let booksOnlyNet = 0
  for (const item of booksOnly) {
    const amt = toPaise(item?.amount)
    if (Number.isFinite(amt)) booksOnlyNet += amt
  }
  let bankAfterNet = 0
  for (const item of bankOnly) {
    if (item?.reason !== 'in_books_after_statement_date') continue
    const amt = toPaise(item?.amount)
    if (!Number.isFinite(amt)) continue
    const isDebit = item.direction === 'in'
    const signed = accountType === 'liability' ? (isDebit ? -amt : amt) : (isDebit ? amt : -amt)
    bankAfterNet += signed
  }
  const adjusted = books - booksOnlyNet + bankAfterNet
  return {
    booksOnlyNet: fromPaise(booksOnlyNet),
    bankAfterNet: fromPaise(bankAfterNet),
    adjustedBooksBalance: fromPaise(adjusted),
    difference: fromPaise(stmt - adjusted),
  }
}

export function gstSplitForFee(grossAmount, gstRatePct = 18) {
  const gross = toPaise(grossAmount)
  if (!Number.isFinite(gross) || gross <= 0) return { fee: '0.00', gst: '0.00' }
  const rate = Number(gstRatePct)
  if (!Number.isFinite(rate) || rate <= 0) return { fee: fromPaise(gross), gst: '0.00' }
  const fee = Math.round((gross * 100) / (100 + rate))
  return { fee: fromPaise(fee), gst: fromPaise(gross - fee) }
}

export function rulePrefillFromTxn(txn) {
  if (!txn) return null
  const firstSplit = txn.splits?.[0]
  return {
    name: String(txn.description || '').slice(0, 60).trim(),
    money_account_id: txn.money_account_id || '',
    direction: txn.direction || '',
    text_contains: String(txn.description || '').slice(0, 80).trim(),
    ledger_account_id: firstSplit?.ledger_account_id || txn.rule?.ledger_account_id || '',
    memo: firstSplit?.memo || '',
    apply_automatically: false,
  }
}

export function isValidLast4(value) {
  if (value === null || value === undefined || String(value).trim() === '') return true
  return /^\d{4}$/.test(String(value).trim())
}

export function isValidIfsc(value) {
  if (value === null || value === undefined || String(value).trim() === '') return true
  return IFSC_RE.test(String(value).trim().toUpperCase())
}

export function latestBalanceOnOrBefore(account) {
  if (!account || account.last_statement_balance == null) return ''
  return String(account.last_statement_balance)
}
