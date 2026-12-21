// Pure payables helpers (no React, no @/ aliases) tested in tests/payables.test.mjs.

export const BILL_STATUS_LABELS = {
  draft: 'Draft',
  awaiting_approval: 'Waiting for approval',
  open: 'Open',
  partially_paid: 'Partially paid',
  paid: 'Paid',
  void: 'Void',
  rejected: 'Rejected',
}

export const STATUTORY_KINDS = [
  { value: 'tds', label: 'TDS (Challan 281)' },
  { value: 'pf', label: 'Provident fund (PF)' },
  { value: 'esi', label: 'ESI' },
  { value: 'pt', label: 'Professional tax (PT)' },
]

export const TDS_SECTIONS = [
  { value: 'PROFESSIONAL_FEES', label: '194J(b) — Professional fees (10%)' },
  { value: 'TECHNICAL_FEES', label: '194J(a) — Technical fees (2%)' },
  { value: 'CONTRACTOR', label: '194C — Contractors (1% / 2%)' },
  { value: 'COMMISSION', label: '194H — Commission & brokerage (2%)' },
  { value: 'RENT_PLANT_MACHINERY', label: '194I(a) — Rent: plant & machinery (2%)' },
  { value: 'RENT_LAND_BUILDING', label: '194I(b) — Rent: land & building (10%)' },
  { value: 'DIRECTOR_FEES', label: '194J(ba) — Director fees (10%)' },
  { value: 'SALARY', label: '192 — Salary TDS' },
]

export function toPaise(value) {
  if (value === null || value === undefined || value === '') return 0
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 100)
}

export function fromPaise(paise) {
  return (paise / 100).toFixed(2)
}

export function daysBetween(startIso, endIso) {
  if (!startIso || !endIso) return 0
  const a = new Date(`${startIso}T00:00:00Z`)
  const b = new Date(`${endIso}T00:00:00Z`)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0
  return Math.round((b - a) / 86400000)
}

export function hasMsmeWarning(isMsme, billDate, dueDate) {
  if (!isMsme) return false
  return daysBetween(billDate, dueDate) > 45
}

export function agingTotal(buckets) {
  const sum = (buckets || []).reduce((acc, b) => acc + toPaise(b.amount), 0)
  return fromPaise(sum)
}

export function validateAllocations(paymentAmount, bills, allocMap) {
  const totalPaise = toPaise(paymentAmount)
  if (totalPaise <= 0) return { ok: false, error: 'Enter a payment amount greater than zero.', allocated: '0.00', advance: '0.00' }
  let allocPaise = 0
  for (const bill of bills || []) {
    const raw = allocMap?.[bill.id]
    if (raw === undefined || raw === null || raw === '') continue
    const amt = toPaise(raw)
    if (amt < 0) return { ok: false, error: `Negative amount on ${bill.bill_no}.`, allocated: '0.00', advance: '0.00' }
    if (amt > toPaise(bill.balance_due)) {
      return { ok: false, error: `Amount on ${bill.bill_no} exceeds balance due (${bill.balance_due}).`, allocated: '0.00', advance: '0.00' }
    }
    allocPaise += amt
  }
  if (allocPaise > totalPaise) {
    return { ok: false, error: 'Total allocated exceeds the payment amount.', allocated: fromPaise(allocPaise), advance: '0.00' }
  }
  return { ok: true, error: null, allocated: fromPaise(allocPaise), advance: fromPaise(totalPaise - allocPaise) }
}

export function billStatusLabel(status) {
  return BILL_STATUS_LABELS[status] || status
}
