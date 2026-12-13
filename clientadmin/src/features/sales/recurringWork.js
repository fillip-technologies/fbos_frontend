// An offering's repeating work (S-2/S-5): the tasks that repeat on a project made from a contract
// for it. Never billed. No React: tested in tests/offering_recurring_work.test.mjs.
//
// Each item keeps a plain RRULE (Delivery reads it in UTC). The picker here offers only what
// fits one: no custom dates, end dates or time zones. Tasks appear at 00:00 UTC on the day.

export const MAX_ITEMS = 20
export const MAX_DUE_DAYS = 30
const CODE_MAX = 60
const TIME = 'BYHOUR=0;BYMINUTE=0;BYSECOND=0'

export const REPEAT_KINDS = [
  ['daily', 'Every day'],
  ['weekly', 'Every week'],
  ['monthly', 'Every month'],
  ['quarterly', 'Every 3 months'],
  ['yearly', 'Every year'],
]

export const WEEKDAYS = [
  ['MO', 'Mon'],
  ['TU', 'Tue'],
  ['WE', 'Wed'],
  ['TH', 'Thu'],
  ['FR', 'Fri'],
  ['SA', 'Sat'],
  ['SU', 'Sun'],
]

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

// Who gets each task. `position` is not offered: its picker lives in Delivery (by route only).
export const GIVEN_TO = [
  ['team', 'The team’s normal way'],
  ['unit_head', 'The team head'],
  ['record_owner', 'The project owner'],
]

export const defaultRepeat = () => ({ kind: 'monthly', weekdays: ['MO'], monthDay: 1, month: 1 })

// A month day the rule can always keep: 1-28, or -1 for the last day.
const safeMonthDay = (day) => {
  const n = Number(day)
  if (n === -1) return -1
  return Math.min(28, Math.max(1, Number.isFinite(n) ? Math.trunc(n) : 1))
}

export function buildRrule(repeat) {
  const r = { ...defaultRepeat(), ...(repeat || {}) }
  const day = safeMonthDay(r.monthDay)
  switch (r.kind) {
    case 'daily':
      return `FREQ=DAILY;${TIME}`
    case 'weekly': {
      const order = WEEKDAYS.map(([code]) => code)
      const days = (r.weekdays || []).filter((d) => order.includes(d)).sort((a, b) => order.indexOf(a) - order.indexOf(b))
      return `FREQ=WEEKLY;BYDAY=${(days.length ? days : ['MO']).join(',')};${TIME}`
    }
    case 'quarterly':
      return `FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=${day};${TIME}`
    case 'yearly': {
      const month = Math.min(12, Math.max(1, Math.trunc(Number(r.month)) || 1))
      return `FREQ=YEARLY;BYMONTH=${month};BYMONTHDAY=${day};${TIME}`
    }
    default:
      return `FREQ=MONTHLY;BYMONTHDAY=${day};${TIME}`
  }
}

// Reads back a rule this file made; anything else is shown as it is (`kind: 'other'`) and kept.
export function parseRrule(rrule) {
  const parts = Object.fromEntries(
    String(rrule || '')
      .split(';')
      .map((p) => p.split('='))
      .filter(([k, v]) => k && v !== undefined)
  )
  const base = defaultRepeat()
  const monthDay = parts.BYMONTHDAY !== undefined ? Number(parts.BYMONTHDAY) : base.monthDay
  const interval = Number(parts.INTERVAL || 1)
  let parsed = null
  if (parts.FREQ === 'DAILY' && interval === 1) parsed = { ...base, kind: 'daily' }
  else if (parts.FREQ === 'WEEKLY' && interval === 1) parsed = { ...base, kind: 'weekly', weekdays: (parts.BYDAY || 'MO').split(',') }
  else if (parts.FREQ === 'MONTHLY' && interval === 1 && parts.BYMONTHDAY) parsed = { ...base, kind: 'monthly', monthDay }
  else if (parts.FREQ === 'MONTHLY' && interval === 3 && parts.BYMONTHDAY) parsed = { ...base, kind: 'quarterly', monthDay }
  else if (parts.FREQ === 'YEARLY' && parts.BYMONTH && parts.BYMONTHDAY) {
    parsed = { ...base, kind: 'yearly', month: Number(parts.BYMONTH), monthDay }
  }
  if (parsed && buildRrule(parsed) === rrule) return parsed
  return { ...base, kind: 'other', raw: rrule }
}

const dayName = (day) => (day === -1 ? 'the last day' : `day ${day}`)

export function describeRepeat(repeat) {
  const r = { ...defaultRepeat(), ...(repeat || {}) }
  const day = safeMonthDay(r.monthDay)
  switch (r.kind) {
    case 'daily':
      return 'Every day'
    case 'weekly': {
      const labels = Object.fromEntries(WEEKDAYS)
      return `Every ${(r.weekdays || ['MO']).map((d) => labels[d] || d).join(', ')}`
    }
    case 'monthly':
      return `Every month on ${dayName(day)}`
    case 'quarterly':
      return `Every 3 months on ${dayName(day)}`
    case 'yearly':
      return `Every year on ${dayName(day)} of ${MONTHS[(Number(r.month) || 1) - 1]}`
    default:
      return r.raw || 'Custom'
  }
}

// "Monthly social posts!" -> "monthly-social-posts"; made unique against `taken` with -2, -3...
export function codeFromTitle(title, taken = []) {
  const base =
    String(title || '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9_-]/g, '')
      .replace(/^[^a-z0-9]+/, '')
      .slice(0, CODE_MAX) || 'item'
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`
    const candidate = `${base.slice(0, CODE_MAX - suffix.length)}${suffix}`
    if (!used.has(candidate)) return candidate
  }
}

export function emptyRow() {
  return {
    code: '',
    saved: false,
    title: '',
    repeat: defaultRepeat(),
    dueInDays: '0',
    taskTypeCode: '',
    templateCode: '',
    unitId: '',
    givenTo: 'team',
  }
}

const givenToOf = (rule) => {
  const type = rule?.type || rule?.kind
  return type === 'unit_head' || type === 'record_owner' ? type : 'team'
}

// Stored items -> editor rows. A saved row keeps its code; a rule this editor can't show
// (e.g. a position) is kept as it is.
export function rowsFromRecurringWork(work) {
  return (work?.items || []).map((item) => ({
    code: item.code,
    saved: true,
    title: item.title,
    repeat: parseRrule(item.rrule),
    dueInDays: String(item.due_in_days ?? 0),
    taskTypeCode: item.task_type_code || '',
    templateCode: item.template_code || '',
    unitId: item.owning_unit_id || (givenToOf(item.assignee_rule) === 'unit_head' ? item.assignee_rule.unit_id : '') || '',
    givenTo: givenToOf(item.assignee_rule),
    keptRule: givenToOf(item.assignee_rule) === 'team' && item.assignee_rule ? item.assignee_rule : null,
  }))
}

// A code for each row: saved rows keep theirs, new ones follow their title.
export function withCodes(rows) {
  const taken = rows.filter((r) => r.saved && r.code).map((r) => r.code)
  return rows.map((row) => {
    if (row.saved && row.code) return row
    const code = codeFromTitle(row.title, taken)
    taken.push(code)
    return { ...row, code }
  })
}

// What's wrong with the rows, if anything: one message for the first problem.
export function rowsProblem(rows) {
  if (rows.length > MAX_ITEMS) return `At most ${MAX_ITEMS} repeating tasks.`
  for (const row of rows) {
    if (!row.title.trim()) return 'Each repeating task needs a title.'
    const due = Number(row.dueInDays)
    if (!Number.isInteger(due) || due < 0 || due > MAX_DUE_DAYS) return `“Due after” is 0 to ${MAX_DUE_DAYS} days.`
    if (row.givenTo === 'unit_head' && !row.unitId) return 'Choose a team for “The team head”.'
  }
  return null
}

// Editor rows -> the `recurring_work` body; null when there are none (it clears the setting).
export function recurringWorkPayload(rows) {
  const coded = withCodes(rows)
  if (coded.length === 0) return null
  return {
    items: coded.map((row) => {
      let assigneeRule = row.keptRule || null
      if (row.givenTo === 'unit_head') assigneeRule = { type: 'unit_head', unit_id: row.unitId }
      else if (row.givenTo === 'record_owner') assigneeRule = { type: 'record_owner' }
      return {
        code: row.code,
        title: row.title.trim(),
        rrule: row.repeat.kind === 'other' ? row.repeat.raw : buildRrule(row.repeat),
        due_in_days: Number(row.dueInDays) || 0,
        ...(row.taskTypeCode && !row.templateCode ? { task_type_code: row.taskTypeCode } : {}),
        ...(row.templateCode ? { template_code: row.templateCode } : {}),
        ...(row.unitId ? { owning_unit_id: row.unitId } : {}),
        assignee_rule: assigneeRule,
      }
    }),
  }
}
