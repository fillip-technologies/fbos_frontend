// Pure rules for leave plans, balances, day parts, short leave and cancellation (no React, no @/).
// Missing day_part is treated as 'full_day' and missing is_unlimited as false so the site works
// cleanly before the backend changes are deployed.

export const DAY_PART_OPTIONS = [
  { value: 'full_day', label: 'Full day(s)' },
  { value: 'first_half', label: 'First half' },
  { value: 'second_half', label: 'Second half' },
  { value: 'short_leave', label: 'Short leave' },
]

export const DAY_PART_LABELS = {
  full_day: 'Full day(s)',
  first_half: 'First half',
  second_half: 'Second half',
  short_leave: 'Short leave',
}

export const isUnlimited = (item) => Boolean(item?.is_unlimited)

export const isLimitedPlan = (plan) => !isUnlimited(plan)

export const dayPartOf = (request) => request?.day_part || 'full_day'

export const hasUnlimitedPlan = (balances = []) => balances.some(isUnlimited)

// "HH:MM:SS" or "HH:MM" -> "HH:MM"; anything else -> "".
export function formatTimeHHMM(value) {
  if (!value || typeof value !== 'string') return ''
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!match) return ''
  const h = Number(match[1])
  const m = Number(match[2])
  if (h < 0 || h > 23 || m < 0 || m > 59) return ''
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function parseMinutesOfDay(value) {
  const hhmm = formatTimeHHMM(value)
  if (!hhmm) return null
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

// Length in minutes between two "HH:MM" (or "HH:MM:SS") values; null if incomplete, invalid, or end <= start.
export function shortLeaveMinutes(startTime, endTime) {
  const start = parseMinutesOfDay(startTime)
  const end = parseMinutesOfDay(endTime)
  if (start === null || end === null || end <= start) return null
  return end - start
}

// 80 -> "1 h 20 min", 60 -> "1 h", 45 -> "45 min"; empty string for null/0/negative.
export function formatLeaveDuration(minutes) {
  const total = Number(minutes)
  if (!Number.isFinite(total) || total <= 0) return ''
  const whole = Math.round(total)
  const h = Math.floor(whole / 60)
  const m = whole % 60
  if (h > 0 && m > 0) return `${h} h ${m} min`
  if (h > 0) return `${h} h`
  return `${m} min`
}

// Optional half-day shift window returned by the backend when the company has a shift.
export function halfDayWindow(request) {
  const part = dayPartOf(request)
  if (part !== 'first_half' && part !== 'second_half') return ''
  const from = formatTimeHHMM(request?.start_time)
  const to = formatTimeHHMM(request?.end_time)
  return from && to ? `${from} to ${to}` : ''
}

// What the Requests list "Days" column displays.
export function formatRequestDays(request) {
  const part = dayPartOf(request)
  if (part === 'first_half') return 'First half'
  if (part === 'second_half') return 'Second half'
  if (part === 'short_leave') {
    const from = formatTimeHHMM(request?.start_time)
    const to = formatTimeHHMM(request?.end_time)
    const mins = request?.minutes != null ? Number(request.minutes) : shortLeaveMinutes(from, to)
    const length = formatLeaveDuration(mins)
    if (from && to && length) return `${from} to ${to} (${length})`
    if (from && to) return `${from} to ${to}`
    if (length) return `Short leave (${length})`
    return 'Short leave'
  }
  return request?.days_count != null ? String(request.days_count) : ''
}

// "Casual (no limit)" or "Earned (8 days left)".
export function planOptionLabel(balance) {
  if (isUnlimited(balance)) return `${balance.plan_name} (no limit)`
  return `${balance.plan_name} (${Number(balance.current_balance)} days left)`
}

// Short leave is allowed only on unlimited plans; other choices allow every plan.
export function eligibleBalances(balances = [], dayPart = 'full_day') {
  return dayPart === 'short_leave' ? balances.filter(isUnlimited) : balances
}

// Preselect the first unlimited plan when there is one.
export function defaultLeavePlanId(balances = [], dayPart = 'full_day') {
  const list = eligibleBalances(balances, dayPart)
  const unlimited = list.find(isUnlimited)
  return unlimited ? unlimited.leave_plan_id : ''
}

// "3 days taken this year" / "1 day taken this year"
export function formatTakenThisYear(balance) {
  const days = Number(balance?.taken_this_year ?? 0)
  return `${days} ${days === 1 ? 'day' : 'days'} taken this year`
}

// Formatted short leave total when over 0, else "".
export function formatShortLeaveThisYear(balance) {
  const mins = Number(balance?.short_leave_minutes_this_year ?? 0)
  return mins > 0 ? `${formatLeaveDuration(mins)} short leave` : ''
}

// Build the POST /leaves/requests body with only the fields that belong to the chosen day_part.
export function buildLeaveRequestBody({
  workerId,
  dayPart = 'full_day',
  leavePlanId,
  startDate,
  endDate,
  days,
  span,
  startTime,
  endTime,
  reason = '',
}) {
  const base = {
    worker_id: workerId,
    leave_plan_id: leavePlanId,
    day_part: dayPart,
    reason: reason.trim(),
  }
  if (dayPart === 'first_half' || dayPart === 'second_half') {
    return {
      ...base,
      start_date: startDate,
      end_date: startDate,
    }
  }
  if (dayPart === 'short_leave') {
    return {
      ...base,
      start_date: startDate,
      end_date: startDate,
      start_time: formatTimeHHMM(startTime) || startTime,
      end_time: formatTimeHHMM(endTime) || endTime,
    }
  }
  return {
    ...base,
    start_date: startDate,
    end_date: endDate,
    days_count: Number(days || span),
  }
}

// Build the create/PATCH body for a leave plan. Unlimited plans always send is_encashable: false
// and safe placeholder values for the hidden quota/accrual/carry-forward fields.
export function buildLeavePlanBody(form, { editing = false } = {}) {
  const unlimited = Boolean(form.is_unlimited)
  const isPaid = Boolean(form.is_paid)
  const body = unlimited
    ? {
        name: form.name.trim(),
        is_unlimited: true,
        annual_quota: 0,
        accrual_frequency: 'annual',
        carryforward_max: 0,
        is_encashable: false,
        is_paid: isPaid,
      }
    : {
        name: form.name.trim(),
        is_unlimited: false,
        annual_quota: Number(form.annual_quota),
        accrual_frequency: form.accrual_frequency,
        carryforward_max: Number(form.carryforward_max),
        is_encashable: Boolean(form.is_encashable),
        is_paid: isPaid,
      }
  if (!editing) {
    body.code = form.code.trim().toUpperCase()
  }
  return body
}

// Whether a leave request can be cancelled by the caller.
// Pending requests can always be cancelled; approved ones before their start date, or on the
// start date for a part-day leave whose start_time is later than `now` ("HH:MM").
// Allowed for the requester's own request, or for whoever holds people.leave.approve (`canApprove`).
export function canCancelLeaveRequest(request, { myWorkerId, canApprove = false, today, now }) {
  if (!request) return false
  const allowed = Boolean(canApprove) || Boolean(myWorkerId && request.worker_id === myWorkerId)
  if (!allowed) return false
  if (request.status === 'pending') return true
  if (request.status === 'approved') {
    if (!request.start_date || !today) return false
    if (request.start_date > today) return true
    if (request.start_date === today && dayPartOf(request) !== 'full_day') {
      const start = parseMinutesOfDay(request.start_time)
      const current = parseMinutesOfDay(now)
      return start !== null && current !== null && start > current
    }
    return false
  }
  return false
}
