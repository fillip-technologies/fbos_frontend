// Rules for the appraisal pages, kept free of imports so the Node test runner can load them.
// An appraisal moves self → manager → review (head of unit) → hr → done; ratings are 1 to 5.

export const RATINGS = [
  [1, 'Unsatisfactory'],
  [2, 'Needs improvement'],
  [3, 'Meets expectations'],
  [4, 'Exceeds expectations'],
  [5, 'Outstanding'],
]
export const RATING_LABEL = Object.fromEntries(RATINGS)

export const STAGE_LABEL = {
  self: 'Self review',
  manager: 'Manager review',
  review: 'Head of unit review',
  hr: 'HR review',
  done: 'Finished',
  cancelled: 'Cancelled',
}
export const STAGE_BADGE = { self: 'pending', manager: 'pending', review: 'pending', hr: 'pending', done: 'done', cancelled: 'cancelled' }
export const OPEN_STAGES = ['self', 'manager', 'review', 'hr']

export const CYCLE_STATUS_LABEL = { draft: 'Draft', open: 'Open', closed: 'Closed' }

// What the caller's step is called on the button that hands it in.
export const PART_ACTION = {
  self: 'Hand in my self review',
  manager: 'Hand in my ratings',
  review: 'Agree and pass to HR',
  hr: 'Finish the appraisal',
}

// The line field the caller rates at their step: the employee their own, the manager theirs; others rate nothing.
export function ratingPrefix(part) {
  if (part === 'self') return 'self'
  if (part === 'manager') return 'manager'
  return null
}

export function splitLines(lines = []) {
  return { duties: lines.filter((l) => l.kind === 'duty'), kpis: lines.filter((l) => l.kind === 'kpi') }
}

// The rating each line will have once saved: what the caller typed, else what is stored.
export function ratingOf(line, prefix, draft = {}) {
  if (!prefix) return null
  const typed = draft[line.id]?.rating
  if (typed !== undefined) return typed
  return line[`${prefix}_rating`] ?? null
}

export function unrated(lines = [], prefix, draft = {}) {
  if (!prefix) return 0
  return lines.filter((line) => !ratingOf(line, prefix, draft)).length
}

// The score the backend will compute from the manager's ratings (D-A4): duties by their weights and KPIs
// equally, each part's average weighted by the cycle's share; a part with no rated lines gives its share away.
export function weightedScore(lines = [], dutiesWeightPct = 60, ratingFor = (line) => line.manager_rating) {
  const parts = []
  for (const kind of ['duty', 'kpi']) {
    const rated = lines.filter((l) => l.kind === kind && ratingFor(l))
    const total = rated.reduce((sum, l) => sum + Number(l.weight || 0), 0)
    if (total > 0) {
      const share = kind === 'duty' ? Number(dutiesWeightPct) : 100 - Number(dutiesWeightPct)
      parts.push([share, rated.reduce((sum, l) => sum + Number(l.weight) * ratingFor(l), 0) / total])
    }
  }
  if (!parts.length) return null
  const shares = parts.reduce((sum, [share]) => sum + share, 0)
  const value = shares === 0
    ? parts.reduce((sum, [, avg]) => sum + avg, 0) / parts.length
    : parts.reduce((sum, [share, avg]) => sum + share * avg, 0) / shares
  return Math.round(value * 100) / 100
}

// The whole rating a score rounds to (3.5 → 4, half up as the backend does).
export function ratingFromScore(score) {
  if (score === null || score === undefined) return null
  return Math.floor(Number(score) + 0.5 + 1e-9)
}

// The rating that stands: HR's final one once finished, else the computed one.
export function standingRating(appraisal) {
  return appraisal?.final_rating ?? appraisal?.computed_rating ?? null
}

// Whether the caller's step can go back one: manager → self (when the person has a login), review → manager, hr → back.
export function canSendBack(appraisal) {
  if (!appraisal?.my_part) return false
  if (appraisal.stage === 'manager') return Boolean(appraisal.employee_user_id)
  return appraisal.stage === 'review' || appraisal.stage === 'hr'
}

// --- Cycle form ---------------------------------------------------------------------------------

export const EMPTY_CYCLE = {
  name: '', period_start: '', period_end: '', self_due: '', manager_due: '', review_due: '', final_due: '',
  duties_weight_pct: '60', unit_ids: [],
}

export function cycleToForm(cycle) {
  if (!cycle) return { ...EMPTY_CYCLE }
  return {
    name: cycle.name || '', period_start: cycle.period_start || '', period_end: cycle.period_end || '',
    self_due: cycle.self_due || '', manager_due: cycle.manager_due || '', review_due: cycle.review_due || '',
    final_due: cycle.final_due || '', duties_weight_pct: String(cycle.duties_weight_pct ?? 60), unit_ids: cycle.unit_ids || [],
  }
}

const DUE_ORDER = [['self_due', 'Self review'], ['manager_due', 'Manager review'], ['review_due', 'Head of unit review'], ['final_due', 'HR review']]

export function cycleProblem(form) {
  if (!form.name.trim()) return 'Give the cycle a name.'
  if (!form.period_start || !form.period_end) return 'Say which period is reviewed.'
  if (form.period_end < form.period_start) return 'The period must end on or after it starts.'
  const weight = Number(form.duties_weight_pct)
  if (form.duties_weight_pct === '' || Number.isNaN(weight) || weight < 0 || weight > 100) return 'The duties\' share must be 0 to 100.'
  const given = DUE_ORDER.filter(([key]) => form[key])
  for (let i = 1; i < given.length; i += 1) {
    if (form[given[i][0]] < form[given[i - 1][0]]) return `${given[i][1]} must be due on or after ${given[i - 1][1].toLowerCase()}.`
  }
  return null
}

// The body to send: everything for a new cycle; for an existing one only what changed (an open cycle takes
// only its name and due dates).
export function cycleBody(form, cycle) {
  const full = {
    name: form.name.trim(), period_start: form.period_start, period_end: form.period_end,
    self_due: form.self_due || null, manager_due: form.manager_due || null, review_due: form.review_due || null,
    final_due: form.final_due || null, duties_weight_pct: Number(form.duties_weight_pct), unit_ids: form.unit_ids,
  }
  if (!cycle) return full
  const base = cycleToForm(cycle)
  const allowed = cycle.status === 'open' ? ['name', 'self_due', 'manager_due', 'review_due', 'final_due'] : Object.keys(full)
  const body = {}
  for (const key of allowed) {
    const before = key === 'duties_weight_pct' ? Number(base[key]) : key === 'unit_ids' ? [...base[key]].sort().join() : base[key] || null
    const after = key === 'unit_ids' ? [...full[key]].sort().join() : full[key]
    if (before !== after) body[key] = full[key]
  }
  return body
}

// --- Department view --------------------------------------------------------------------------

export function summaryRows(summary, unitName = (id) => id) {
  if (!summary) return []
  return (summary.units || [])
    .map((group) => ({ ...group, name: group.unit_id ? unitName(group.unit_id) : 'No unit' }))
    .sort((a, b) => (a.unit_id ? 0 : 1) - (b.unit_id ? 0 : 1) || a.name.localeCompare(b.name))
}

export const openCount = (stages = {}) => OPEN_STAGES.reduce((sum, stage) => sum + (stages[stage] || 0), 0)

// Each rating's share of those rated, for the bar of a unit's row.
export function ratingShares(ratings = {}) {
  const total = RATINGS.reduce((sum, [r]) => sum + (ratings[String(r)] || 0), 0)
  return RATINGS.map(([r, label]) => ({ rating: r, label, count: ratings[String(r)] || 0, pct: total ? Math.round(((ratings[String(r)] || 0) * 100) / total) : 0 }))
}

// --- Link to pay -----------------------------------------------------------------------------

const STANDING_CHANGE = ['pending', 'approved', 'applied']
const STANDING_BONUS = ['pending', 'approved', 'paid']

export function payState(appraisal) {
  const done = appraisal?.stage === 'done'
  return {
    canRaise: done && !STANDING_CHANGE.includes(appraisal?.salary_change_status),
    canBonus: done && !STANDING_BONUS.includes(appraisal?.bonus_status),
  }
}

export const PAY_STATUS_LABEL = {
  pending: 'Waiting for approval', approved: 'Approved, not yet in effect', applied: 'In effect',
  rejected: 'Rejected', cancelled: 'Withdrawn', failed: 'Could not be applied', paid: 'Paid',
}

// One of: a percentage, a flat amount a year, or the new yearly salary.
export function raiseBody(form) {
  const amount = Number(form.amount)
  if (!form.amount || Number.isNaN(amount) || amount <= 0) return { problem: 'Enter the raise.' }
  if (!form.effective_date) return { problem: 'Say from when it applies.' }
  const key = { pct: 'increment_pct', flat: 'increment_flat_amount', ctc: 'new_annual_ctc' }[form.mode]
  if (!key) return { problem: 'Choose how the raise is given.' }
  const body = { revision_type: 'annual_hike', [key]: amount, effective_date: form.effective_date }
  if (form.notes?.trim()) body.notes = form.notes.trim()
  return { body }
}

export function bonusBody(form) {
  const amount = Number(form.amount)
  if (!form.amount || Number.isNaN(amount) || amount <= 0) return { problem: 'Enter the bonus amount.' }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(form.payout_month || '')) return { problem: 'Choose the month it is paid in.' }
  const body = { amount, payout_month: form.payout_month }
  if (form.reason?.trim()) body.reason = form.reason.trim()
  return { body }
}

// --- Facts beside the form ---------------------------------------------------------------------

// Attendance over the reviewed period: days present (a half day counts half), absent, on leave, and late.
export function attendanceFacts(rows = []) {
  const facts = { present: 0, absent: 0, leave: 0, late: 0, days: rows.length }
  for (const row of rows) {
    if (row.status === 'present' || row.status === 'regularized') facts.present += 1
    else if (row.status === 'half_day') facts.present += 0.5
    else if (row.status === 'absent') facts.absent += 1
    else if (row.status === 'on_leave') facts.leave += 1
    if (row.is_late) facts.late += 1
  }
  return facts
}
