// Retainers (ongoing contracts) in words. No React: tested in tests/retainers.test.mjs.

export const MOVEMENT_LABELS = { new: 'New', lost: 'Ended', more: 'Fee raised', less: 'Fee lowered', none: '' }

// "YYYY-MM" of a date, and the month before / after it.
export const monthOf = (day = new Date()) => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}`

export function shiftMonth(month, by) {
  const [y, m] = String(month).split('-').map(Number)
  const index = y * 12 + (m - 1) + by
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

export function monthLabel(month) {
  const [y, m] = String(month).split('-').map(Number)
  if (!y || !m) return month
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

// The month's billing in words: "Billed · paid", "Billed · ₹47,200 unpaid", "Draft waiting", "Not billed yet".
export function billingState(billing, format = (n) => String(n)) {
  if (!billing) return 'Not billed yet'
  const billed = (billing.fees_billed ?? 0) + (billing.spend_rebilled ?? 0)
  if (billed > 0) return billing.balance_due > 0 ? `Billed · ${format(billing.balance_due)} unpaid` : 'Billed · paid'
  if ((billing.drafted ?? 0) > 0) return 'Draft waiting to be issued'
  return 'Not billed yet'
}

// A project's month in words: "9 of 12 done · 1 carried over"; "" when the month has no period.
export function deliveryLine(tasks) {
  if (!tasks) return ''
  const counted = (tasks.total ?? 0) - (tasks.cancelled ?? 0)
  const parts = [`${tasks.done ?? 0} of ${counted} done`]
  if (tasks.missed) parts.push(`${tasks.missed} missed`)
  if (tasks.carried_over) parts.push(`${tasks.carried_over} carried over`)
  return parts.join(' · ')
}

// MRR change in words: "+₹30,000 new · −₹20,000 ended".
export function mrrMoves(summary, format = (n) => String(n)) {
  if (!summary) return ''
  const added = (summary.new?.mrr ?? 0) + (summary.more?.mrr ?? 0)
  const removed = (summary.lost?.mrr ?? 0) + (summary.less?.mrr ?? 0)
  const parts = []
  if (added) parts.push(`+${format(added)} new or raised`)
  if (removed) parts.push(`−${format(removed)} ended or lowered`)
  return parts.join(' · ') || 'No change'
}

// ---------- Changing and ending (B7) ----------

const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// The first day of next month: where a fee change starts by default.
export const firstOfNextMonth = (today = new Date()) => isoDay(new Date(today.getFullYear(), today.getMonth() + 1, 1))

// The recurring fees that may still change: running today or later, and not ad spend billed back
// (it has no fee). A term that ended before `today` was replaced by a later one.
export function changeableFees(contract, today = new Date()) {
  const day = isoDay(today)
  return (contract?.payment_terms || []).filter(
    (t) => t.trigger_type === 'recurring' && t.fee_type !== 'spend_rebill' && (!t.end_date || t.end_date >= day),
  )
}

// Whether a contract can be changed or ended as a retainer: running, with a monthly fee.
export const isRunningRetainer = (contract) =>
  contract?.status === 'active' && (contract.payment_terms || []).some((t) => t.trigger_type === 'recurring')

// A recurring term's dates in words: "from 1 Feb 2027", "until 31 Jan 2027", both or "".
export function termDates(term, format = (d) => d) {
  const parts = []
  if (term.start_date) parts.push(`from ${format(term.start_date)}`)
  if (term.end_date) parts.push(`until ${format(term.end_date)}`)
  return parts.join(' ')
}

// What the fee change form sends: an amount for a fixed fee, the percentage and / or minimum for
// a fee on spend. Blank values are left out (they stay as they were).
export function feeChangeBody(term, form, currency) {
  const body = { payment_term_seq: term.seq, effective_from: form.effective_from }
  if (form.reason?.trim()) body.reason = form.reason.trim()
  if (term.fee_type === 'percent_of_spend') {
    if (form.fee_percent !== '' && form.fee_percent != null) body.fee_percent = Number(form.fee_percent)
    if (form.minimum_fee !== '' && form.minimum_fee != null) body.minimum_fee = { amount: Number(form.minimum_fee), currency }
  } else {
    body.amount = { amount: Number(form.amount), currency }
  }
  return body
}
