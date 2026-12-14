// Months of ongoing work (a retainer), as GET /work-units/{id}/periods gives them. No React:
// tested in tests/project_periods.test.mjs.

export const PERIOD_STATUS_LABELS = {
  in_progress: 'This month',
  paused: 'Paused',
  completed: 'Completed',
  incomplete: 'Incomplete',
}

export const PERIOD_STATUS_TONES = {
  in_progress: 'in_progress',
  paused: 'paused',
  completed: 'completed',
  incomplete: 'amber',
}

export function periodStatusDisplay(period) {
  const ds = period?.delivery_status
  if (ds && PERIOD_STATUS_LABELS[ds]) {
    return { tone: PERIOD_STATUS_TONES[ds] ?? 'closed', label: PERIOD_STATUS_LABELS[ds] }
  }
  return {
    tone: period?.status === 'open' ? 'active' : 'closed',
    label: period?.status === 'open' ? 'This month' : 'Over',
  }
}

export function periodProgressPct(period) {
  const tasks = period?.tasks ?? {}
  const counted = (tasks.total ?? 0) - (tasks.cancelled ?? 0)
  if (counted <= 0) return 0
  return Math.round(((tasks.done ?? 0) / counted) * 100)
}

export function periodScheduledLeft(period) {
  const tasks = period?.tasks ?? {}
  const counted = (tasks.total ?? 0) - (tasks.cancelled ?? 0)
  return Math.max(0, (tasks.expected_total ?? 0) - counted)
}

export function currentPeriodFrom(periods = [], todayIso) {
  if (!periods.length) return null
  const day = todayIso || new Date().toLocaleDateString('en-CA')
  return periods.find((p) => p.starts_on && p.ends_on && p.starts_on <= day && day <= p.ends_on) ?? periods[0]
}

// The month open now, and the last one that is over.
export const openPeriod = (periods = []) => periods.find((p) => p.status === 'open') ?? null
export const lastClosedPeriod = (periods = []) => periods.find((p) => p.status === 'closed') ?? null

// "9 of 12 done" for one repeating rule in a month.
export function ruleProgress(rule) {
  const expected = Math.max(rule.expected ?? 0, rule.made ?? 0)
  return `${rule.done ?? 0} of ${expected} done`
}

// A month's tasks in words: "8 of 10 done · 2 carried over" (open) or "9 of 12 done · 3 missed" (over).
export function periodLine(period) {
  const tasks = period?.tasks ?? {}
  const counted = (tasks.total ?? 0) - (tasks.cancelled ?? 0)
  const parts = [`${tasks.done ?? 0} of ${counted} done`]
  if (period?.status === 'closed' && tasks.missed) parts.push(`${tasks.missed} missed`)
  if (period?.status === 'open' && tasks.carried_over) parts.push(`${tasks.carried_over} carried over`)
  return parts.join(' · ')
}

// Ad spend per month from GET /campaigns/monthly-spend, keyed "YYYY-MM" (a project may run
// campaigns in more than one currency: each currency is its own entry).
export function spendByMonth(months = []) {
  const byMonth = {}
  for (const m of months) (byMonth[m.month] ??= []).push(m)
  return byMonth
}

// The month key of a period ("2026-12" for December 2026).
export const periodMonth = (period) => String(period?.starts_on ?? '').slice(0, 7)

// The months to ask spend for: the oldest and newest period shown.
export function periodMonthRange(periods = []) {
  const months = periods.map(periodMonth).filter(Boolean).sort()
  return months.length ? { from: months[0], to: months[months.length - 1] } : null
}

// The profit screen's months keyed "YYYY-MM" (GET /screens/projects/{id}/profit).
export function profitByMonth(months = []) {
  return Object.fromEntries(months.map((m) => [m.month, m]))
}

const PART_NAMES = { fees: 'fees', ad_spend: 'ad spend', cost_entries: 'project costs', expenses: 'expenses' }

// Why profit can't be worked out, in words: "Can't see expenses; ad spend can't be read right now." Empty when it can.
export function profitGaps(sources = {}) {
  const hidden = Object.keys(PART_NAMES).filter((k) => sources[k] === 'no_access').map((k) => PART_NAMES[k])
  const down = Object.keys(PART_NAMES).filter((k) => sources[k] === 'unavailable').map((k) => PART_NAMES[k])
  const parts = []
  if (hidden.length) parts.push(`You can't see ${hidden.join(', ')}`)
  if (down.length) parts.push(`${down.join(', ')} can't be read right now`)
  return parts.length ? `${parts.join('; ')}, so profit isn't shown.` : ''
}

// A month's repeating work against what the contract includes each month (retainer plan O4, Q-R18):
// an inclusion whose `task_key` names a rule's template task is counted by it ("Instagram posts:
// 9 of 12 done", the target being its quantity); rules no inclusion names are shown as before,
// and inclusions with no task are only listed ("Also included: Monthly report").
export function monthWork(period, inclusions = []) {
  const rules = period?.rules ?? []
  const counted = new Set()
  const lines = []
  for (const inc of inclusions) {
    const rule = inc.task_key ? rules.find((r) => r.task_key === inc.task_key) : null
    if (!rule) continue
    counted.add(rule.rule_id)
    const target = inc.quantity ?? Math.max(rule.expected ?? 0, rule.made ?? 0)
    lines.push({ key: rule.rule_id, text: `${inc.label}: ${rule.done ?? 0} of ${target} done`, short: (rule.done ?? 0) < target && period?.status === 'closed' })
  }
  for (const r of rules) {
    if (!counted.has(r.rule_id)) lines.push({ key: r.rule_id, text: `${r.title || 'Repeating task'}: ${ruleProgress(r)}`, short: false })
  }
  const printed = inclusions.filter((inc) => !inc.task_key || !rules.some((r) => r.task_key === inc.task_key))
  return {
    lines,
    alsoIncluded: printed.map((inc) => (inc.quantity ? `${inc.quantity} × ${inc.label}` : inc.label)),
  }
}
