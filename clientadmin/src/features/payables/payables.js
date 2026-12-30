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

export const CREDIT_STATUS_LABELS = {
  open: 'Open',
  partially_applied: 'Partially applied',
  applied: 'Applied',
  void: 'Void',
}

export const PAYMENT_MODE_LABELS = {
  bank_transfer: 'Bank transfer',
  neft: 'NEFT',
  rtgs: 'RTGS',
  imps: 'IMPS',
  upi: 'UPI',
  cheque: 'Cheque',
  cash: 'Cash',
}

export const VENDOR_TYPE_LABELS = {
  supplier: 'Supplier',
  service_provider: 'Service provider',
  saas: 'SaaS / Cloud',
  oem: 'Hardware / OEM',
  telecom: 'Telecom',
  contractor: 'Contractor',
  maintenance: 'Maintenance',
}

export const STATUTORY_KINDS = [
  { value: 'tds', label: 'TDS (Challan 281)' },
  { value: 'pf', label: 'Provident fund (PF)' },
  { value: 'esi', label: 'ESI' },
  { value: 'pt', label: 'Professional tax (PT)' },
  { value: 'gst', label: 'GST (after set-off)' },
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

export function validateAdvanceAllocation(advanceAvailable, bills, allocMap) {
  const availPaise = toPaise(advanceAvailable)
  if (availPaise <= 0) {
    return { ok: false, error: 'No advance balance is available to apply.', allocated: '0.00', remaining: '0.00' }
  }
  let allocPaise = 0
  for (const bill of bills || []) {
    const raw = allocMap?.[bill.id]
    if (raw === undefined || raw === null || raw === '') continue
    const amt = toPaise(raw)
    if (amt < 0) return { ok: false, error: `Negative amount on ${bill.bill_no}.`, allocated: '0.00', remaining: fromPaise(availPaise) }
    if (amt > toPaise(bill.balance_due)) {
      return {
        ok: false,
        error: `Amount on ${bill.bill_no} exceeds balance due (${bill.balance_due}).`,
        allocated: '0.00',
        remaining: fromPaise(availPaise),
      }
    }
    allocPaise += amt
  }
  if (allocPaise <= 0) {
    return { ok: false, error: 'Enter an amount to apply on at least one bill.', allocated: '0.00', remaining: fromPaise(availPaise) }
  }
  if (allocPaise > availPaise) {
    return {
      ok: false,
      error: `Total allocated exceeds the advance available (${fromPaise(availPaise)}).`,
      allocated: fromPaise(allocPaise),
      remaining: '0.00',
    }
  }
  return { ok: true, error: null, allocated: fromPaise(allocPaise), remaining: fromPaise(availPaise - allocPaise) }
}

export function validateCreditApplication(creditAvailable, billBalance, amount) {
  const creditPaise = toPaise(creditAvailable)
  const balancePaise = toPaise(billBalance)
  const amtPaise = toPaise(amount)
  if (amtPaise <= 0) return { ok: false, error: 'Enter an amount greater than zero.', amount: '0.00' }
  if (amtPaise > creditPaise) {
    return { ok: false, error: `Amount exceeds credit available (${fromPaise(creditPaise)}).`, amount: fromPaise(amtPaise) }
  }
  if (amtPaise > balancePaise) {
    return { ok: false, error: `Amount exceeds bill balance due (${fromPaise(balancePaise)}).`, amount: fromPaise(amtPaise) }
  }
  return { ok: true, error: null, amount: fromPaise(amtPaise) }
}

export function billStatusLabel(status) {
  return BILL_STATUS_LABELS[status] || status
}

function humanizeCode(value) {
  if (!value) return '—'
  const spaced = String(value).replace(/_/g, ' ').trim()
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : '—'
}

export function creditStatusLabel(status) {
  return CREDIT_STATUS_LABELS[status] || humanizeCode(status)
}

export function paymentModeLabel(mode) {
  return PAYMENT_MODE_LABELS[mode] || humanizeCode(mode)
}

export function vendorTypeLabel(type) {
  return VENDOR_TYPE_LABELS[type] || humanizeCode(type)
}

export function statutoryKindLabel(kind) {
  const match = STATUTORY_KINDS.find((k) => k.value === kind)
  return match ? match.label : (kind ? String(kind).toUpperCase() : '—')
}

export function tdsSectionLabel(section) {
  if (!section) return ''
  const match = TDS_SECTIONS.find((s) => s.value === section)
  return match ? match.label : humanizeCode(section)
}

// Build display rows for a bill's right-aligned totals block (detail page and form preview).
export function billTotalsRows(bill, { includeBalance = false } = {}) {
  if (!bill) return []
  const rows = [
    { key: 'taxable', label: 'Taxable', amount: bill.taxable_total ?? '0.00' },
  ]
  const gstLines = [
    ['cgst', 'CGST', bill.cgst_total],
    ['sgst', 'SGST', bill.sgst_total],
    ['igst', 'IGST', bill.igst_total],
  ]
  for (const [key, label, amount] of gstLines) {
    if (toPaise(amount) !== 0) {
      rows.push({
        key,
        label: bill.reverse_charge ? `${label} (reverse charge)` : label,
        amount,
      })
    }
  }
  if (toPaise(bill.tds_amount) !== 0) {
    rows.push({
      key: 'tds',
      label: bill.tds_section ? `TDS (${tdsSectionLabel(bill.tds_section).split(' — ')[0]})` : 'TDS',
      amount: bill.tds_amount,
      negative: true,
    })
  }
  rows.push({ key: 'net', label: 'Net payable', amount: bill.net_payable ?? '0.00', strong: true })
  if (includeBalance) {
    if (toPaise(bill.paid_amount) !== 0) {
      rows.push({ key: 'paid', label: 'Paid', amount: bill.paid_amount, negative: true })
    }
    if (toPaise(bill.credit_applied) !== 0) {
      rows.push({ key: 'credit', label: 'Credit applied', amount: bill.credit_applied, negative: true })
    }
    rows.push({ key: 'balance', label: 'Balance due', amount: bill.balance_due ?? '0.00', strong: true })
  }
  return rows
}
