export const PERIOD_LABELS = {
  month: 'Monthly',
  quarter: 'Quarterly',
  half_year: 'Half-yearly',
  year: 'Yearly',
  one_time: 'One-time',
  other: 'Other',
}

export const PERIOD_MONTHS = {
  month: 1,
  quarter: 3,
  half_year: 6,
  year: 12,
}

export const SOURCE_LABELS = {
  manual: 'Manual',
  client_service: 'Client service',
  contract_term: 'Contract',
}

export const BILLING_LABELS = {
  invoice: 'Invoiced here',
  contract: 'Billed by contract',
  none: 'Tracked only',
}

export const STATUS_LABELS = {
  active: 'Active',
  paused: 'Paused',
  cancelled: 'Cancelled',
  expired: 'Expired',
  ended: 'Ended',
}

export const MANAGED_BY_LABELS = {
  us: 'Us',
  client: 'Customer',
  third_party: 'Third party',
}

export const BILL_TIMING_LABELS = {
  advance: 'Advance',
  arrears: 'Arrears',
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function billTimingLabel(timing) {
  return BILL_TIMING_LABELS[timing] || (timing ? timing.charAt(0).toUpperCase() + timing.slice(1) : '—')
}

// "2026-12" (or "2026-12-01") -> "Dec 2026"
export function monthLabel(monthStr) {
  if (!monthStr) return '—'
  const m = /^(\d{4})-(\d{2})/.exec(String(monthStr).trim())
  if (!m) return String(monthStr)
  const name = SHORT_MONTHS[Number(m[2]) - 1]
  return name ? `${name} ${m[1]}` : String(monthStr)
}

export function periodLabel(period) {
  return PERIOD_LABELS[period] || period || '—'
}

export function sourceLabel(source) {
  return SOURCE_LABELS[source] || source || '—'
}

export function billingLabel(billing) {
  return BILLING_LABELS[billing] || billing || '—'
}

export function monthlyValue(amount, period) {
  const months = PERIOD_MONTHS[period]
  if (!months || amount == null || amount === '') return 0
  const num = Number(amount)
  if (!Number.isFinite(num)) return 0
  return num / months
}

export function daysUntil(dateStr, todayStr) {
  if (!dateStr) return null
  const target = new Date(`${String(dateStr).slice(0, 10)}T00:00:00Z`)
  const base = todayStr
    ? new Date(`${String(todayStr).slice(0, 10)}T00:00:00Z`)
    : (() => {
        const now = new Date()
        return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
      })()
  if (Number.isNaN(target.getTime()) || Number.isNaN(base.getTime())) return null
  return Math.round((target.getTime() - base.getTime()) / 86400000)
}

export function renewalBadge(dateStr, todayStr) {
  const days = daysUntil(dateStr, todayStr)
  if (days === null) return null
  if (days < 0) return { days, tone: 'bad', label: `${Math.abs(days)}d overdue` }
  if (days === 0) return { days, tone: 'bad', label: 'Due today' }
  if (days <= 7) return { days, tone: 'warn', label: `In ${days}d` }
  if (days <= 30) return { days, tone: 'info', label: `In ${days}d` }
  return { days, tone: 'muted', label: `In ${days}d` }
}

// Maps renewalBadge() tones to existing .badge.<cls> tokens in app/styles.css.
export function renewalBadgeClass(tone) {
  if (tone === 'bad') return 'red'
  if (tone === 'warn') return 'amber'
  if (tone === 'info') return 'open'
  return 'inactive'
}
