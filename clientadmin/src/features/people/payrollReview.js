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
  paid: 'Paid',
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
  const freeNote = free > 0 ? ` The first ${free === 1 ? 'late' : `${free} lates`} each month ${free === 1 ? 'is' : 'are'} free.` : ''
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

// ---------------------------------------------------------
// Late rules policy, worked example & late permissions
// ---------------------------------------------------------
export const LATE_METHOD_OPTIONS = [
  { value: 'none', label: 'No deduction', description: 'Lates are recorded, with no pay cut.' },
  {
    value: 'per_count',
    label: "Part of a day's pay for every N lates",
    description: 'Only whole groups count. Leftover lates below N are ignored.',
  },
  {
    value: 'fixed',
    label: 'Fixed amount per late',
    description: 'Deducts the same amount for each counted late.',
  },
  {
    value: 'minutes',
    label: 'Pay for the minutes late',
    description: 'Deducts pay for the minutes late on counted days, using shift hours (or 8 hours).',
  },
]

export const LATE_PERMISSION_SCOPE_OPTIONS = [
  { value: 'company', label: 'Everyone' },
  { value: 'unit', label: 'Department' },
  { value: 'worker', label: 'Employee' },
]

export const DEFAULT_POLICY = {
  late_method: 'none',
  free_lates_per_month: 0,
  lates_per_deduction: 3,
  deduction_day_fraction: 0.5,
  fixed_amount_per_late: 0,
  half_day_cut: false,
}

export function roundMoneyHalfUp(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  const sign = num < 0 ? -1 : 1
  const scaled = Math.abs(num) * 100
  // Add a tiny epsilon only to counter binary float representations like 1.005 * 100 = 100.49999999999999.
  return (sign * Math.floor(scaled + 0.5 + 1e-9)) / 100
}

export function policyToForm(policy) {
  const p = policy || {}
  return {
    late_method: ['none', 'per_count', 'fixed', 'minutes'].includes(p.late_method) ? p.late_method : 'none',
    free_lates_per_month: String(p.free_lates_per_month ?? DEFAULT_POLICY.free_lates_per_month),
    lates_per_deduction: String(p.lates_per_deduction ?? DEFAULT_POLICY.lates_per_deduction),
    deduction_day_fraction: String(Number(p.deduction_day_fraction ?? DEFAULT_POLICY.deduction_day_fraction)),
    fixed_amount_per_late: String(Number(p.fixed_amount_per_late ?? DEFAULT_POLICY.fixed_amount_per_late)),
    half_day_cut: Boolean(p.half_day_cut),
  }
}

export function policyFormSignature(form) {
  if (!form) return ''
  const normNum = (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? String(n) : String(v ?? '').trim()
  }
  return JSON.stringify({
    late_method: form.late_method || 'none',
    free_lates_per_month: normNum(form.free_lates_per_month),
    lates_per_deduction: normNum(form.lates_per_deduction),
    deduction_day_fraction: normNum(form.deduction_day_fraction),
    fixed_amount_per_late: normNum(form.fixed_amount_per_late),
    half_day_cut: Boolean(form.half_day_cut),
  })
}

function isWholeNumberInRange(raw, min, max) {
  const s = String(raw ?? '').trim()
  if (s === '' || !/^\d+$/.test(s)) return false
  const n = Number(s)
  return Number.isInteger(n) && n >= min && n <= max
}

export function validatePolicyForm(form) {
  const errors = {}
  const method = form?.late_method || 'none'

  if (method !== 'none') {
    if (!isWholeNumberInRange(form?.free_lates_per_month, 0, 31)) {
      errors.free_lates_per_month = 'Enter a whole number from 0 to 31.'
    }
  }

  if (method === 'per_count') {
    if (!isWholeNumberInRange(form?.lates_per_deduction, 1, 31)) {
      errors.lates_per_deduction = 'Enter a whole number from 1 to 31.'
    }
    const rawFrac = String(form?.deduction_day_fraction ?? '').trim()
    const frac = Number(rawFrac)
    if (rawFrac === '' || !Number.isFinite(frac) || frac < 0.01 || frac > 5) {
      errors.deduction_day_fraction = 'Enter a number from 0.01 to 5.'
    }
  }

  if (method === 'fixed') {
    const rawAmt = String(form?.fixed_amount_per_late ?? '').trim()
    const amt = Number(rawAmt)
    if (rawAmt === '' || !Number.isFinite(amt) || amt < 0.01) {
      errors.fixed_amount_per_late = 'Enter an amount of at least 0.01.'
    }
  }

  return { errors, valid: Object.keys(errors).length === 0 }
}

// PUT /payroll/policy accepts the whole policy, so hidden fields keep their last valid value or a safe default.
export function buildPolicyPayload(form, savedPolicy = DEFAULT_POLICY) {
  const method = form?.late_method || 'none'
  const fallback = savedPolicy || DEFAULT_POLICY

  const safeFree = () => {
    if (method !== 'none' && isWholeNumberInRange(form?.free_lates_per_month, 0, 31)) {
      return Number(form.free_lates_per_month)
    }
    const prev = Number(fallback.free_lates_per_month)
    return Number.isInteger(prev) && prev >= 0 && prev <= 31 ? prev : 0
  }

  const safePer = () => {
    if (method === 'per_count' && isWholeNumberInRange(form?.lates_per_deduction, 1, 31)) {
      return Number(form.lates_per_deduction)
    }
    const prev = Number(fallback.lates_per_deduction)
    return Number.isInteger(prev) && prev >= 1 && prev <= 31 ? prev : 3
  }

  const safeFraction = () => {
    const cur = Number(form?.deduction_day_fraction)
    if (method === 'per_count' && Number.isFinite(cur) && cur > 0 && cur <= 5) {
      return cur.toFixed(2)
    }
    const prev = Number(fallback.deduction_day_fraction)
    return Number.isFinite(prev) && prev > 0 && prev <= 5 ? prev.toFixed(2) : '0.50'
  }

  const safeFixed = () => {
    const cur = Number(form?.fixed_amount_per_late)
    if (method === 'fixed' && Number.isFinite(cur) && cur > 0) {
      return cur.toFixed(2)
    }
    const prev = Number(fallback.fixed_amount_per_late)
    return Number.isFinite(prev) && prev >= 0 ? prev.toFixed(2) : '0.00'
  }

  return {
    late_method: method,
    free_lates_per_month: safeFree(),
    lates_per_deduction: safePer(),
    deduction_day_fraction: safeFraction(),
    fixed_amount_per_late: safeFixed(),
    half_day_cut: Boolean(form?.half_day_cut),
  }
}

// Worked example matching services/payroll_rules.py (calculate_late_deduction):
// day_rate = monthlyPay / daysInMonth
// per_count: floor(counted / lates_per_deduction) * deduction_day_fraction * day_rate
// fixed: counted * fixed_amount_per_late
// minutes: countedMinutes * day_rate / (shiftHours * 60)
export function calculateLateExample(
  form,
  {
    salary = 30000,
    daysInMonth = 30,
    totalLates = 7,
    minutesPerLate = 20,
    shiftHours = 8,
  } = {},
) {
  const method = form?.late_method || 'none'
  const monthlyPay = Math.max(0, Number(salary) || 0)
  const monthDays = Math.max(1, Math.floor(Number(daysInMonth) || 30))
  const lates = Math.max(0, Math.floor(Number(totalLates) || 0))
  const minsEach = Math.max(0, Math.floor(Number(minutesPerLate) || 0))
  const hours = Number(shiftHours) > 0 ? Number(shiftHours) : 8

  const dayRateExact = monthlyPay / monthDays
  const dayRate = roundMoneyHalfUp(dayRateExact)
  const halfDayDeduction = form?.half_day_cut ? roundMoneyHalfUp(dayRateExact * 0.5) : 0

  if (method === 'none') {
    return {
      method,
      monthlyPay,
      daysInMonth: monthDays,
      dayRate,
      totalLates: lates,
      freeLates: 0,
      freeUsed: 0,
      counted: 0,
      groups: 0,
      leftover: 0,
      countedMinutes: 0,
      shiftHours: hours,
      deduction: 0,
      halfDayDeduction,
      valid: true,
    }
  }

  const rawFree = Number(form?.free_lates_per_month)
  const freeLates = Number.isFinite(rawFree) && rawFree >= 0 ? Math.min(31, Math.floor(rawFree)) : 0
  const freeUsed = Math.min(lates, freeLates)
  const counted = Math.max(0, lates - freeLates)

  if (method === 'per_count') {
    const rawPer = Number(form?.lates_per_deduction)
    const per = Number.isFinite(rawPer) && rawPer >= 1 ? Math.floor(rawPer) : 0
    const rawFrac = Number(form?.deduction_day_fraction)
    const frac = Number.isFinite(rawFrac) && rawFrac > 0 && rawFrac <= 5 ? rawFrac : 0
    const valid = per >= 1 && frac > 0
    const groups = valid ? Math.floor(counted / per) : 0
    const leftover = valid ? counted % per : 0
    const deduction = valid ? roundMoneyHalfUp(groups * frac * dayRateExact) : 0
    return {
      method,
      monthlyPay,
      daysInMonth: monthDays,
      dayRate,
      totalLates: lates,
      freeLates,
      freeUsed,
      counted,
      latesPerDeduction: per,
      dayFraction: frac,
      groups,
      leftover,
      countedMinutes: 0,
      shiftHours: hours,
      deduction,
      halfDayDeduction,
      valid,
    }
  }

  if (method === 'fixed') {
    const rawAmt = Number(form?.fixed_amount_per_late)
    const amt = Number.isFinite(rawAmt) && rawAmt > 0 ? rawAmt : 0
    const valid = amt > 0
    const deduction = valid ? roundMoneyHalfUp(counted * amt) : 0
    return {
      method,
      monthlyPay,
      daysInMonth: monthDays,
      dayRate,
      totalLates: lates,
      freeLates,
      freeUsed,
      counted,
      fixedAmount: amt,
      groups: 0,
      leftover: 0,
      countedMinutes: 0,
      shiftHours: hours,
      deduction,
      halfDayDeduction,
      valid,
    }
  }

  if (method === 'minutes') {
    const countedMinutes = counted * minsEach
    const deduction = countedMinutes > 0 ? roundMoneyHalfUp((countedMinutes * dayRateExact) / (hours * 60)) : 0
    return {
      method,
      monthlyPay,
      daysInMonth: monthDays,
      dayRate,
      totalLates: lates,
      freeLates,
      freeUsed,
      counted,
      minutesPerLate: minsEach,
      countedMinutes,
      shiftHours: hours,
      groups: 0,
      leftover: 0,
      deduction,
      halfDayDeduction,
      valid: true,
    }
  }

  return {
    method,
    monthlyPay,
    daysInMonth: monthDays,
    dayRate,
    totalLates: lates,
    freeLates,
    freeUsed,
    counted,
    groups: 0,
    leftover: 0,
    countedMinutes: 0,
    shiftHours: hours,
    deduction: 0,
    halfDayDeduction,
    valid: false,
  }
}

export function permissionSpanDays(startDate, endDate) {
  const s = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startDate || ''))
  const e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(endDate || ''))
  if (!s || !e) return null
  const startUtc = Date.UTC(Number(s[1]), Number(s[2]) - 1, Number(s[3]))
  const endUtc = Date.UTC(Number(e[1]), Number(e[2]) - 1, Number(e[3]))
  return Math.round((endUtc - startUtc) / 86400000) + 1
}

export function validateLatePermissionForm(form, { myWorkerId } = {}) {
  const errors = {}
  const scope = form?.scope || 'company'

  if (scope === 'unit' && !form?.unit_id) {
    errors.unit_id = 'Choose a department.'
  }
  if (scope === 'worker') {
    if (!form?.worker_id) {
      errors.worker_id = 'Choose an employee.'
    } else if (myWorkerId && form.worker_id === myWorkerId) {
      errors.worker_id = 'You cannot give a late permission to yourself.'
    }
  }
  if (!form?.start_date) {
    errors.start_date = 'Choose a start date.'
  }
  if (!form?.end_date) {
    errors.end_date = 'Choose an end date.'
  }
  if (form?.start_date && form?.end_date) {
    const span = permissionSpanDays(form.start_date, form.end_date)
    if (span === null) {
      errors.end_date = 'Enter valid dates.'
    } else if (span < 1) {
      errors.end_date = 'End date cannot be earlier than start date.'
    } else if (span > 366) {
      errors.end_date = 'A late permission can cover at most 366 days.'
    }
  }
  if (!String(form?.reason || '').trim()) {
    errors.reason = 'Enter a reason.'
  }

  return { errors, valid: Object.keys(errors).length === 0 }
}

export function buildLatePermissionPayload(form) {
  const scope = form?.scope || 'company'
  return {
    scope,
    unit_id: scope === 'unit' ? form.unit_id || null : null,
    worker_id: scope === 'worker' ? form.worker_id || null : null,
    start_date: form.start_date,
    end_date: form.end_date,
    reason: String(form.reason || '').trim(),
  }
}

export function latePermissionScopeLabel(permission, { unitName, workerName } = {}) {
  if (!permission) return '—'
  if (permission.scope === 'company') return 'Everyone'
  if (permission.scope === 'unit') {
    return (unitName && unitName(permission.unit_id)) || 'Department'
  }
  if (permission.scope === 'worker') {
    return permission.worker_name || (workerName && workerName(permission.worker_id)) || 'Employee'
  }
  return sentenceCase(permission.scope)
}

export function daysAffectingPay(dayLines) {
  if (!Array.isArray(dayLines)) return []
  return dayLines.filter((day) => {
    if (!day || isOffDay(day)) return false
    if (Number(day.cut_days) > 0) return true
    if (day.late) return true
    if (Array.isArray(day.leave) && day.leave.length > 0) return true
    if (day.missing) return true
    return false
  })
}
