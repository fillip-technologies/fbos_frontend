// Pure payroll review helpers: status labels, issue wording, day wording, payslip line math,
// and accounts posting messages. Zero React / `@/` imports so Node tests run directly.

import { asUtc } from './selfService.js'

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function formatPeriod(year, month) {
  const m = Number(month)
  const label = MONTHS[m - 1] || String(month || '')
  return [label, year].filter(Boolean).join(' ')
}

export const RUN_STATUS_LABELS = {
  calculated: 'Calculated',
  approved: 'Approved',
  disbursed: 'Paid',
}

export function runStatusLabel(status) {
  if (!status) return 'Unknown'
  return RUN_STATUS_LABELS[status] || String(status).replace(/_/g, ' ')
}

export const RUN_STEPS = [
  { key: 'calculated', label: 'Calculated' },
  { key: 'approved', label: 'Approved' },
  { key: 'disbursed', label: 'Paid' },
]

export function runStepState(currentStatus, stepKey) {
  const currentIdx = RUN_STEPS.findIndex((s) => s.key === currentStatus)
  const stepIdx = RUN_STEPS.findIndex((s) => s.key === stepKey)
  if (currentIdx === -1 || stepIdx === -1) return 'upcoming'
  if (stepIdx < currentIdx) return 'done'
  if (stepIdx === currentIdx) return 'here'
  return 'upcoming'
}

export function payrollPostingMessage(rawError) {
  const text = String(rawError || '')
  if (text.includes('PERIOD_CLOSED')) return 'The month is closed in the books; reopen it or ask the accountant.'
  if (text.includes('ENTRY_NOT_BALANCED')) return 'The payroll totals did not balance; check deductions and try again.'
  if (text.includes('PERMISSION_DENIED') || text.includes('HTTP 403')) return 'Missing access to post payroll to the books.'
  return 'The books refused this payroll posting.'
}

export const ISSUE_LABELS = {
  no_salary: 'No salary structure',
  missing_attendance: 'Missing attendance',
  pending_bonus: 'Pending bonus',
  pending_claim: 'Pending claim',
  pending_overtime: 'Pending overtime',
  unpaid_leave: 'Unpaid leave',
}

function sentenceCase(text) {
  const clean = String(text || '').replace(/_/g, ' ').trim()
  if (!clean) return ''
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

export function issueLabel(code) {
  if (!code) return ''
  return ISSUE_LABELS[code] || sentenceCase(code)
}

export function workerAttentionReasons(worker) {
  const raw = Array.isArray(worker?.issues) ? worker.issues : []
  const labels = raw.map(issueLabel).filter(Boolean)
  if (!worker?.payslip && !raw.includes('no_salary')) {
    labels.unshift('No payslip')
  }
  return labels
}

export function workerNeedsAttention(worker) {
  return workerAttentionReasons(worker).length > 0
}

export function noPayslipReason(worker, salary) {
  const raw = Array.isArray(worker?.issues) ? worker.issues : []
  if (raw.includes('no_salary') || !salary) return 'No salary structure on file'
  return 'Not included in this run'
}

export function filterReviewWorkers(workers, { filter = 'all', query = '' } = {}) {
  const list = Array.isArray(workers) ? workers : []
  const trimmed = String(query || '').trim().toLowerCase()
  return list.filter((w) => {
    if (filter === 'attention' && !workerNeedsAttention(w)) return false
    if (!trimmed) return true
    const haystack = [
      w.name,
      w.code,
      ...workerAttentionReasons(w),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return haystack.includes(trimmed)
  })
}

export function neighborWorkers(workers, workerId) {
  const list = Array.isArray(workers) ? workers : []
  const idx = list.findIndex((w) => w.worker_id === workerId)
  if (idx === -1) return { prev: null, next: null, index: -1, total: list.length }
  return {
    prev: idx > 0 ? list[idx - 1] : null,
    next: idx < list.length - 1 ? list[idx + 1] : null,
    index: idx,
    total: list.length,
  }
}

// ---------------------------------------------------------
// Attendance day helpers
// ---------------------------------------------------------
export const DAY_KIND_LABELS = {
  present: 'Present',
  regularized: 'Corrected',
  half_day: 'Half day',
  absent: 'Absent',
  leave: 'On leave',
  half_leave: 'Half-day leave',
  holiday: 'Holiday',
  weekly_off: 'Weekly off',
  missing: 'Not marked',
  on_leave: 'On leave',
}

export function dayKindLabel(kind) {
  if (!kind) return 'Unknown'
  return DAY_KIND_LABELS[kind] || sentenceCase(kind)
}

export const LEAVE_PART_LABELS = {
  full_day: 'Full day',
  first_half: 'First half',
  second_half: 'Second half',
  short_leave: 'Short leave',
}

export function leavePartLabel(part) {
  if (!part) return 'Full day'
  return LEAVE_PART_LABELS[part] || sentenceCase(part)
}

export const LATE_STATUS_LABELS = {
  counted: 'Counted',
  allowed: 'Allowed',
  free: 'Free late',
}

export function lateStatusLabel(status) {
  if (!status) return ''
  return LATE_STATUS_LABELS[status] || sentenceCase(status)
}

export function isOffDay(day) {
  return day?.kind === 'holiday' || day?.kind === 'weekly_off'
}

export function dayNeedsLook(day) {
  if (!day || isOffDay(day)) return false
  if (day.missing) return true
  if (['absent', 'half_day', 'leave', 'half_leave', 'missing'].includes(day.kind)) return true
  if (day.late) return true
  if (Number(day.cut_days) > 0) return true
  if (Array.isArray(day.leave) && day.leave.length > 0) return true
  return false
}

export function dayPayImpact(day) {
  if (!day) return 'No cut'
  const cut = Number(day.cut_days || 0)
  if (cut > 0) {
    return `${cut} ${cut <= 1 ? 'day' : 'days'} cut`
  }
  if (day.late === 'counted') return 'Late counted'
  if (day.late === 'allowed') return 'Late allowed'
  if (day.late === 'free') return 'Free late'
  if (day.missing) return 'No cut (not marked)'
  return 'No cut'
}

export function canDecideLate(day) {
  return Boolean(day?.late || day?.decision?.late_decision)
}

export function canDecideLeave(day) {
  const hasFullOrHalf = Array.isArray(day?.leave) && day.leave.some((l) => (l.part || 'full_day') !== 'short_leave')
  const hasExisting = day?.decision?.leave_paid !== null && day?.decision?.leave_paid !== undefined
  // Weekly offs and holidays inside a leave are never cut, so there is nothing to decide.
  return (hasFullOrHalf && !isOffDay(day)) || hasExisting
}

function validZone(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') return 'UTC'
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone }).format(new Date(0))
    return timeZone
  } catch {
    return 'UTC'
  }
}

// Formats a plain YYYY-MM-DD date as { date: 'DD-MM-YYYY', weekday: 'Mon' } with no timezone shift.
export function formatWorkDay(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''))
  if (!match) return { date: String(isoDate || '-'), weekday: '' }
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(d)
  return {
    date: `${match[3]}-${match[2]}-${match[1]}`,
    weekday,
  }
}

// Formats a clock timestamp (stored in UTC, often without 'Z') in the organization's time zone.
export function formatClockTime(value, timeZone) {
  if (!value) return '—'
  const d = new Date(asUtc(String(value)))
  if (Number.isNaN(d.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: validZone(timeZone),
  }).format(d)
}

export function formatRunTimestamp(value, timeZone) {
  if (!value) return '—'
  const d = new Date(asUtc(String(value)))
  if (Number.isNaN(d.getTime())) return '—'
  const zone = validZone(timeZone)
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: zone,
  }).formatToParts(d)
  const map = Object.fromEntries(parts.filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]))
  const time = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  }).format(d)
  return `${map.day}-${map.month}-${map.year} ${time}`
}

export function policySummaryText(policy) {
  if (!policy || !policy.late_method || policy.late_method === 'none') {
    return 'Late deductions are turned off.'
  }
  const free = Number(policy.free_lates_per_month || 0)
  const freeNote = free > 0 ? ` First ${free} ${free === 1 ? 'late is' : 'lates are'} free each month.` : ''
  if (policy.late_method === 'per_count') {
    const per = Number(policy.lates_per_deduction || 3)
    const frac = Number(policy.deduction_day_fraction || 0.5)
    return `Deducts ${frac} ${frac === 1 ? 'day' : 'days'} of pay for every ${per} counted ${per === 1 ? 'late' : 'lates'}.${freeNote}`
  }
  if (policy.late_method === 'fixed') {
    return `Deducts a fixed amount per counted late.${freeNote}`
  }
  if (policy.late_method === 'minutes') {
    return `Deducts pay by late minutes on counted days.${freeNote}`
  }
  return 'Late rules apply.'
}

// ---------------------------------------------------------
// Payslip line breakdown (integer cents/paise math to avoid float drift)
// ---------------------------------------------------------
function toCents(value) {
  const num = Number(value || 0)
  if (!Number.isFinite(num)) return 0
  return Math.round(num * 100)
}

function fromCents(cents) {
  return (cents / 100).toFixed(2)
}

export function buildPayslipLines(payslip, adjustments = []) {
  if (!payslip) {
    return {
      earningLines: [],
      grossEarned: '0.00',
      deductionLines: [],
      totalDeductions: '0.00',
      netPayable: '0.00',
      adjustmentCapped: false,
      grossMatches: true,
      deductionsMatches: true,
      netMatches: true,
    }
  }

  const basic = toCents(payslip.basic_earned)
  const allowances = toCents(payslip.allowances_earned)
  const postAllowance = toCents(payslip.post_allowance_pay)
  const overtime = toCents(payslip.overtime_pay)
  const bonus = toCents(payslip.bonus_pay)
  const reimbursements = toCents(payslip.reimbursements_pay)
  const adjEarnings = toCents(payslip.adjustment_earnings)
  const attendanceCut = toCents(payslip.attendance_cut)
  const lateDeduction = toCents(payslip.late_deduction)
  const adjDeductions = toCents(payslip.adjustment_deductions)

  const earningLines = [
    { key: 'basic', label: 'Basic pay', amount: fromCents(basic) },
    { key: 'allowances', label: 'Allowances', amount: fromCents(allowances) },
  ]

  if (attendanceCut > 0) {
    earningLines.push({
      key: 'attendance_cut',
      label: 'Unpaid days impact',
      amount: fromCents(attendanceCut),
      note: 'Already taken off above',
      isInfoOnly: true,
    })
  }

  if (postAllowance > 0) {
    earningLines.push({ key: 'post_allowance', label: 'Post allowance', amount: fromCents(postAllowance) })
  }
  if (overtime > 0) {
    earningLines.push({ key: 'overtime', label: 'Overtime', amount: fromCents(overtime) })
  }
  if (bonus > 0) {
    earningLines.push({ key: 'bonus', label: 'Bonus', amount: fromCents(bonus) })
  }
  if (reimbursements > 0) {
    earningLines.push({ key: 'reimbursements', label: 'Reimbursements', amount: fromCents(reimbursements) })
  }
  if (adjEarnings > 0) {
    earningLines.push({ key: 'adjustment_earnings', label: 'One-off earnings', amount: fromCents(adjEarnings) })
  }
  if (lateDeduction > 0) {
    earningLines.push({
      key: 'late_deduction',
      label: 'Late deduction',
      amount: fromCents(lateDeduction),
      isReduction: true,
    })
  }

  const rawAdjDeductions = (Array.isArray(adjustments) ? adjustments : [])
    .filter((a) => a.kind === 'deduction')
    .reduce((sum, a) => sum + toCents(a.amount), 0)
  const adjustmentCapped = rawAdjDeductions > adjDeductions && adjDeductions >= 0

  if (adjDeductions > 0) {
    earningLines.push({
      key: 'adjustment_deductions',
      label: 'One-off deductions',
      amount: fromCents(adjDeductions),
      note: adjustmentCapped ? 'Reduced so pay does not go below zero' : undefined,
      isReduction: true,
    })
  }

  const computedGross =
    basic +
    allowances +
    postAllowance +
    overtime +
    bonus +
    reimbursements +
    adjEarnings -
    lateDeduction -
    adjDeductions
  const grossEarned = toCents(payslip.gross_earned)

  const pf = toCents(payslip.pf_amount)
  const pt = toCents(payslip.pt_amount)
  const tds = toCents(payslip.tds_amount)
  const totalDeductions = toCents(payslip.total_deductions)

  const deductionLines = []
  if (pf > 0 || pt > 0 || tds > 0) {
    if (pf > 0) deductionLines.push({ key: 'pf', label: 'PF', amount: fromCents(pf) })
    if (pt > 0) deductionLines.push({ key: 'pt', label: 'PT', amount: fromCents(pt) })
    if (tds > 0) deductionLines.push({ key: 'tds', label: 'TDS', amount: fromCents(tds) })
  } else if (totalDeductions > 0) {
    deductionLines.push({ key: 'statutory', label: 'Statutory deductions', amount: fromCents(totalDeductions) })
  }

  const computedDeductions = pf + pt + tds > 0 ? pf + pt + tds : totalDeductions
  const netPayable = toCents(payslip.net_payable)

  return {
    earningLines,
    grossEarned: fromCents(grossEarned),
    deductionLines,
    totalDeductions: fromCents(totalDeductions),
    netPayable: fromCents(netPayable),
    adjustmentCapped,
    grossMatches: computedGross === grossEarned,
    deductionsMatches: computedDeductions === totalDeductions,
    netMatches: grossEarned - totalDeductions === netPayable,
  }
}

export function bonusTypeLabel(bonusType) {
  if (!bonusType) return 'Bonus'
  return sentenceCase(bonusType)
}
