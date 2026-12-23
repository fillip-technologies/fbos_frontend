// Rules for the books screens, without React (tested in tests/ledger.test.mjs).

export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense']

export const ACCOUNT_TYPE_LABELS = {
  asset: 'Assets',
  liability: 'Liabilities',
  equity: 'Equity',
  income: 'Income',
  expense: 'Expenses',
}

// One account type, for a form's select.
export const ACCOUNT_TYPE_SINGULAR = {
  asset: 'Asset (what the company has or is owed)',
  liability: 'Liability (what the company owes)',
  equity: 'Equity (the owners’ share)',
  income: 'Income',
  expense: 'Expense',
}

// What made a journal entry, in words.
export const SOURCE_LABELS = {
  expense: 'Expense',
  investment: 'Investment',
  income_entry: 'Other income',
  bill: 'Bill',
  vendor_payment: 'Vendor payment',
  vendor_credit: 'Vendor credit',
  statutory_payment: 'Statutory payment',
  payroll_run: 'Payroll run',
  manual_journal: 'Manual entry',
  opening_balance: 'Opening balances',
  gst_setoff: 'GST set-off',
  depreciation: 'Depreciation',
  fixed_asset: 'Moved to fixed assets',
  asset_disposal: 'Asset sold or scrapped',
  deferred_income: 'Advance billing earned',
}

export function sourceLabel(sourceType) {
  if (SOURCE_LABELS[sourceType]) return SOURCE_LABELS[sourceType]
  const words = String(sourceType ?? '').replace(/[_.]/g, ' ').trim()
  return words ? words[0].toUpperCase() + words.slice(1) : 'Entry'
}

// The page of the record an entry came from, or null when it has none of its own.
export function sourcePath(entry) {
  if (!entry || !entry.source_id) return null
  if (entry.source_service === 'people' && entry.source_type === 'payroll_run') {
    return '/people/payroll'
  }
  if (entry.source_service !== 'finance') return null
  switch (entry.source_type) {
    case 'expense': return `/expenses/${entry.source_id}`
    case 'investment': return `/investments/${entry.source_id}`
    case 'income_entry': return '/investments?tab=income'
    case 'opening_balance': return '/books?tab=opening'
    case 'bill': return `/bills/${entry.source_id}`
    case 'vendor_payment': return '/pay-bills'
    case 'vendor_credit': return '/vendor-credits'
    case 'statutory_payment': return '/statutory-payments'
    case 'gst_setoff': return '/tax-filing?tab=gstr3b'
    case 'fixed_asset':
    case 'asset_disposal': return '/fixed-assets'
    default: return null
  }
}

// Accounts grouped by type in chart order, each group with its accounts sorted by code
// and sub-accounts right under their parent (`depth` 1).
export function groupAccounts(accounts) {
  const list = [...(accounts ?? [])].sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }))
  const byParent = new Map()
  for (const a of list) {
    const key = a.parent_id ?? ''
    if (!byParent.has(key)) byParent.set(key, [])
    byParent.get(key).push(a)
  }
  const ids = new Set(list.map((a) => a.id))
  const ordered = []
  const visit = (account, depth) => {
    ordered.push({ ...account, depth })
    for (const child of byParent.get(account.id) ?? []) visit(child, Math.min(depth + 1, 3))
  }
  for (const a of list) if (!a.parent_id || !ids.has(a.parent_id)) visit(a, 0)
  return ACCOUNT_TYPES.map((type) => ({
    type,
    label: ACCOUNT_TYPE_LABELS[type],
    accounts: ordered.filter((a) => a.account_type === type),
  })).filter((group) => group.accounts.length > 0)
}

const cents = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

// Totals of a manual entry's lines in whole paise, and whether it can be posted.
export function entryTotals(lines) {
  let debit = 0
  let credit = 0
  let problem = null
  for (const line of lines ?? []) {
    const d = cents(line.debit)
    const c = cents(line.credit)
    if (d < 0 || c < 0) problem = 'Amounts cannot be negative.'
    if (d > 0 && c > 0) problem = 'A line is either a debit or a credit, not both.'
    if ((d > 0 || c > 0) && !line.account_id) problem = 'Pick an account on every line with an amount.'
    debit += d
    credit += c
  }
  const used = (lines ?? []).filter((l) => cents(l.debit) > 0 || cents(l.credit) > 0).length
  if (!problem && used < 2) problem = 'An entry needs at least two lines.'
  if (!problem && debit !== credit) problem = 'Debits and credits must be equal.'
  return { debit: debit / 100, credit: credit / 100, difference: (debit - credit) / 100, problem }
}

// The body for POST /journal-entries: only lines with an amount, money as strings.
export function manualEntryBody({ entry_date, memo, lines }) {
  return {
    entry_date,
    memo: String(memo ?? '').trim(),
    lines: (lines ?? [])
      .filter((l) => cents(l.debit) > 0 || cents(l.credit) > 0)
      .map((l) => {
        const out = { account_id: l.account_id }
        if (cents(l.debit) > 0) out.debit = String(l.debit).trim()
        if (cents(l.credit) > 0) out.credit = String(l.credit).trim()
        if (l.memo && String(l.memo).trim()) out.memo = String(l.memo).trim()
        return out
      }),
  }
}

// Opening balance rows as the form keeps them: { account_id → { debit, credit } } → PUT body.
export function openingBody(asOf, amounts) {
  const lines = Object.entries(amounts ?? {})
    .map(([account_id, v]) => ({ account_id, debit: cents(v?.debit), credit: cents(v?.credit) }))
    .filter((l) => l.debit > 0 || l.credit > 0)
    .map((l) => ({
      account_id: l.account_id,
      ...(l.debit > 0 ? { debit: (l.debit / 100).toFixed(2) } : {}),
      ...(l.credit > 0 ? { credit: (l.credit / 100).toFixed(2) } : {}),
    }))
  return { as_of: asOf, lines }
}

// The difference opening balances leave, which goes to "Opening balance adjustments" (+ debit).
export function openingDifference(amounts) {
  let net = 0
  for (const v of Object.values(amounts ?? {})) net += cents(v?.debit) - cents(v?.credit)
  return net / 100
}

// A month's name for the months list: "April 2026", or the two dates when it doesn't start on the 1st.
export function monthLabel(period) {
  if (!period?.starts_on) return ''
  const [y, m, d] = period.starts_on.split('-').map(Number)
  const name = new Date(Date.UTC(y, m - 1, d)).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return d === 1 ? name : `${period.starts_on} to ${period.ends_on}`
}

// ---------- Manual entries waiting for approval ----------

// Who may decide a waiting entry: an approver, and never its maker for an approval.
export function decisionRights(entry, userId, canApprove) {
  const waiting = entry?.status === 'pending' && canApprove
  return { approve: waiting && entry.created_by !== userId, reject: waiting, own: waiting && entry.created_by === userId }
}

// The entry's day can no longer be posted to: approving will keep failing until it is opened again.
export const isDayShut = (errorCode) => errorCode === 'BOOKS_LOCKED' || errorCode === 'PERIOD_CLOSED'

export function entryTitle(entry) {
  if (entry.entry_no) return entry.entry_no
  return entry.status === 'rejected' ? 'Rejected entry' : 'Entry waiting for approval'
}
