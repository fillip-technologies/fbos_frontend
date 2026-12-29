// The work report: what someone finished in a period, what is still pending, what is planned for the week
// after and the time they logged (the PDF's 12.3 Daily Work Reporting). It is handed in on Fridays, so the
// period is this week's Monday to today unless other days are picked. Work done on a Saturday or Sunday
// shows only when there is some. Everything here is
// worked out from tasks and time entries delivery already answers; nothing is stored. Pure: tested in
// tests/work_report.test.mjs.
import { isReviewTask } from './reviewTasks.js'
import { columnOf, isLate } from './teamDashboard.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const SATURDAY = 6
const FRIDAY = 5
const WORK_DAYS = 5 // Monday to Friday

const pad = (n) => String(n).padStart(2, '0')
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseDay = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (d, n) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
// The local day a timestamp falls on, or null.
export const dayOfTime = (value) => (value ? isoDay(new Date(value)) : null)

// The week a day falls in: { from (Monday), to (Sunday), days: the seven days in order }.
export function weekOf(date = new Date()) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const start = addDays(day, -((day.getDay() + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => isoDay(addDays(start, i)))
  return { from: days[0], to: days[6], days }
}

export const shiftWeek = (week, n) => weekOf(addDays(parseDay(week.from), n * 7))

// The week an address names (?week=, any day of it), else the week today falls in.
export function weekFromParam(value, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return weekOf(now)
  const day = parseDay(value)
  return isoDay(day) === value ? weekOf(day) : weekOf(now)
}

// The longest period a report covers: a year (the time summary takes no more).
const MAX_DAYS = 366
// Above this many days, days with nothing recorded are left out of the log.
const EMPTY_DAYS_UP_TO = 14
export const EARLIEST_DAY = '2000-01-01'

const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && isoDay(parseDay(value)) === value
// A day a report may start or end on: a real one, not in the future.
export const canReportOn = (value, now = new Date()) => isDay(value) && value >= EARLIEST_DAY && value <= isoDay(now)

function periodOf(from, to, extra) {
  const days = []
  for (let d = parseDay(from); isoDay(d) <= to; d = addDays(d, 1)) days.push(isoDay(d))
  return { from, to, days, ...extra }
}

// The days a report covers, from its address: ?from=&to=, or ?week= (any day of a week), else this week's
// Monday to today. Days in the future are never covered. `kind`: 'current' (Monday to today), 'week' (a
// whole past week) or 'custom'.
export function periodFromParams({ from, to, week } = {}, now = new Date()) {
  const today = isoDay(now)
  const thisWeek = weekOf(now)
  const current = () => periodOf(thisWeek.from, today, { kind: 'current' })
  const start = canReportOn(from, now) ? from : null
  const end = canReportOn(to, now) ? to : null
  if (start || end) {
    let last = end ?? today
    let first = start ?? weekOf(parseDay(last)).from
    if (first > last) [first, last] = [last, first]
    const earliest = isoDay(addDays(parseDay(last), 1 - MAX_DAYS))
    if (first < earliest) first = earliest
    if (first === thisWeek.from && last === today) return current()
    return periodOf(first, last, { kind: 'custom' })
  }
  const asked = weekFromParam(week, now)
  return asked.to < today ? { ...asked, kind: 'week' } : current()
}

// The two days after picking one of them. The other moves only when it has to: not before the start, and
// never more than a year apart.
export function pickDay(period, end, day) {
  const picked = { from: period.from, to: period.to, [end]: day }
  if (picked.from > picked.to) return { from: day, to: day }
  if (end === 'from') {
    const latest = isoDay(addDays(parseDay(day), MAX_DAYS - 1))
    if (picked.to > latest) picked.to = latest
  } else {
    const earliest = isoDay(addDays(parseDay(day), 1 - MAX_DAYS))
    if (picked.from < earliest) picked.from = earliest
  }
  return picked
}

// What a person's own notes are kept under: the week (its Monday) for a report that starts on Monday and
// stays in that week, so they are still there as the week goes on; else both days.
export function periodKey(period) {
  const week = weekOf(parseDay(period.from))
  return period.from === week.from && period.to <= week.to ? period.from : `${period.from}_${period.to}`
}

// Monday to Friday, short: "21–25 Dec 2026", "30 Nov – 4 Dec 2026", "28 Dec 2026 – 1 Jan 2027".
export function weekLabel(week) {
  const a = parseDay(week.from)
  const b = parseDay(week.days[WORK_DAYS - 1])
  const end = `${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()} – ${end}`
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTHS[a.getMonth()]} – ${end}`
  return `${a.getDate()}–${end}`
}

// The week the home page asks people to report on: on Friday, and on Saturday for whoever missed
// Friday, the week they are in; on any other day none.
export function reportDueWeek(now = new Date()) {
  return now.getDay() === FRIDAY || now.getDay() === SATURDAY ? weekOf(now) : null
}

// First of the current month through today (local time).
export function thisMonthRange(now = new Date()) {
  return {
    from: isoDay(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: isoDay(now),
  }
}

// Which quick period preset matches `period`: first match in order wins.
export function presetOf(period, now = new Date()) {
  if (!period?.from || !period?.to) return 'custom'
  const today = isoDay(now)
  const thisWeek = weekOf(now)
  if (period.from === thisWeek.from && period.to === today) return 'this_week'
  const lastWeek = shiftWeek(thisWeek, -1)
  if (period.from === lastWeek.from && period.to === lastWeek.to) return 'last_week'
  const month = thisMonthRange(now)
  if (period.from === month.from && period.to === month.to) return 'this_month'
  return 'custom'
}

export const DEFAULT_REPORT_SECTIONS = { time: true, pending: true, plan: true }

// Safely read saved section visibility toggles (defaulting missing/invalid values to true).
export function parseReportSections(raw) {
  let obj = raw
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw)
    } catch {
      return { ...DEFAULT_REPORT_SECTIONS }
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ...DEFAULT_REPORT_SECTIONS }
  }
  return {
    time: typeof obj.time === 'boolean' ? obj.time : true,
    pending: typeof obj.pending === 'boolean' ? obj.pending : true,
    plan: typeof obj.plan === 'boolean' ? obj.plan : true,
  }
}

// "14 December 2026".
export function longDate(day) {
  const d = parseDay(day)
  return `${d.getDate()} ${LONG_MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

// "Monday".
export const weekdayName = (day) => WEEKDAYS[parseDay(day).getDay()]

const isWeekend = (day) => [0, SATURDAY].includes(parseDay(day).getDay())

// The reporting period in words. Picked days, and this week so far, as they are; a whole past week is
// Monday to Friday, or to the Saturday or Sunday if any work is logged on it. days: dayLog's answer.
export function reportPeriod(week, days = []) {
  if (week.kind === 'custom' || week.kind === 'current') {
    return week.from === week.to ? longDate(week.from) : `${longDate(week.from)} – ${longDate(week.to)}`
  }
  const weekendWork = days.filter((d) => d.items.length && isWeekend(d.day)).map((d) => d.day)
  const end = weekendWork.length ? weekendWork[weekendWork.length - 1] : week.days[WORK_DAYS - 1]
  return `${longDate(week.from)} – ${longDate(end)}`
}

// What someone did each day of the period, as a log: a task finished that day, or a task still open that they
// logged time on (shown once, on the last day they worked on it, as in progress). Cancelled tasks are left
// out. Monday to Friday always (only the days with work when the period is longer than two weeks);
// Saturday and Sunday only when something happened on them.
export function dayLog(tasks, entries, week) {
  const inWeek = (day) => Boolean(day) && day >= week.from && day <= week.to
  const lastWorked = new Map()
  for (const e of entries ?? []) {
    if (inWeek(e.work_date) && (lastWorked.get(e.task_id) ?? '') < e.work_date) lastWorked.set(e.task_id, e.work_date)
  }
  const byDay = new Map(week.days.map((day) => [day, []]))
  for (const task of tasks) {
    if (task.status === 'cancelled') continue
    if (task.status === 'done') {
      const finished = dayOfTime(task.completed_at)
      if (inWeek(finished)) byDay.get(finished).push({ task, finished: true })
      continue
    }
    const worked = lastWorked.get(task.id)
    if (worked) byDay.get(worked).push({ task, finished: false })
  }
  const order = (a, b) =>
    a.finished === b.finished ? (a.finished ? new Date(a.task.completed_at) - new Date(b.task.completed_at) : 0) : a.finished ? -1 : 1
  const showEmpty = week.days.length <= EMPTY_DAYS_UP_TO
  return week.days
    .map((day) => ({ day, items: byDay.get(day).sort(order), weekend: isWeekend(day) }))
    .filter((d) => d.items.length || (showEmpty && !d.weekend))
}

const MEETING_TYPES = ['meeting', 'call']

// What a task was part of, to group a day's work under: a meeting or call, its project (its own or the
// project it is about), the customer or lead it is about, or other work.
export function workOf(task) {
  if (MEETING_TYPES.includes(task.task_type?.code)) return { key: 'meetings', kind: 'meetings' }
  const subject = task.subject
  const project = task.work_unit_id ?? (subject?.type === 'work.work_unit' ? subject.id : null)
  if (project) return { key: `project:${project}`, kind: 'project', id: project }
  if (subject && subject.type !== 'delivery.task' && (subject.label || ['revenue.client', 'revenue.lead'].includes(subject.type))) {
    return { key: `subject:${subject.type}:${subject.id}`, kind: 'subject', type: subject.type, id: subject.id, label: subject.label ?? null }
  }
  return { key: 'other', kind: 'other' }
}

// A day's items grouped by workOf, in the order they first appear; other work and meetings come last.
export function groupWork(items) {
  const groups = new Map()
  for (const item of items) {
    const work = workOf(item.task)
    if (!groups.has(work.key)) groups.set(work.key, { work, items: [] })
    groups.get(work.key).items.push(item)
  }
  const last = { other: 1, meetings: 2 }
  return [...groups.values()].sort((a, b) => (last[a.work.key] ?? 0) - (last[b.work.key] ?? 0))
}

// "45 m", "6 h", "41 h 30 m".
export function minutesText(minutes) {
  const m = Math.max(0, Math.round(minutes ?? 0))
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (!h) return `${rest} m`
  return rest ? `${h} h ${rest} m` : `${h} h`
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const finishedLate = (task) => Boolean(task.due_at && task.completed_at) && new Date(task.completed_at) > new Date(task.due_at)

// Late open work first, then by due time, undated last.
function byUrgency(now) {
  return (a, b) => {
    const lateA = isLate(a, now) ? 0 : 1
    const lateB = isLate(b, now) ? 0 : 1
    if (lateA !== lateB) return lateA - lateB
    if (!a.due_at || !b.due_at) return (a.due_at ? 0 : 1) - (b.due_at ? 0 : 1)
    return new Date(a.due_at) - new Date(b.due_at)
  }
}

// One person's period from their tasks and time entries.
// - completed: tasks finished in the period, grouped by the day they were finished (every day of it, in order).
// - Open work is split once, so no task shows twice:
//   pending: started (anything past To do), worked on in the period (time logged), or due by the end of
//   the week the period ends in;
//   plan: the rest that is due in the week after that one;
//   later: how many are left (due after that, or with no due day).
// - minutes: time logged in the period (null when the entries could not be read), by day and by project
//   (a task's work_unit_id; null = no project; 'other' = a task no longer theirs).
export function personWeek(tasks, entries, week, now = new Date()) {
  const inWeek = (day) => Boolean(day) && day >= week.from && day <= week.to
  const done = tasks
    .filter((t) => t.status === 'done' && inWeek(dayOfTime(t.completed_at)))
    .sort((a, b) => new Date(a.completed_at) - new Date(b.completed_at))
  const completed = week.days.map((day) => ({ day, tasks: done.filter((t) => dayOfTime(t.completed_at) === day) }))

  const knownTime = Array.isArray(entries)
  const weekEntries = knownTime ? entries.filter((e) => inWeek(e.work_date)) : []
  const minutesByDay = Object.fromEntries(week.days.map((day) => [day, 0]))
  const minutesByTask = new Map()
  for (const e of weekEntries) {
    minutesByDay[e.work_date] += e.minutes
    minutesByTask.set(e.task_id, (minutesByTask.get(e.task_id) ?? 0) + e.minutes)
  }
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const perProject = new Map()
  for (const [taskId, minutes] of minutesByTask) {
    const task = taskById.get(taskId)
    const key = task ? task.work_unit_id ?? null : 'other'
    perProject.set(key, (perProject.get(key) ?? 0) + minutes)
  }
  const byProject = [...perProject].map(([id, minutes]) => ({ id, minutes })).sort((a, b) => b.minutes - a.minutes)

  const lastWeek = weekOf(parseDay(week.to))
  const nextWeek = shiftWeek(lastWeek, 1)
  const pending = []
  const plan = []
  let later = 0
  for (const task of tasks) {
    const column = columnOf(task)
    if (!column) continue
    const due = dayOfTime(task.due_at)
    if (column !== 'todo' || minutesByTask.has(task.id) || (due && due <= lastWeek.to)) pending.push(task)
    else if (due && due <= nextWeek.to) plan.push(task)
    else later += 1
  }
  pending.sort(byUrgency(now))
  plan.sort(byUrgency(now))

  return {
    completed,
    finished: done.length,
    finishedLate: done.filter(finishedLate).length,
    reviews: done.filter(isReviewTask).length,
    pending,
    lateNow: pending.filter((t) => isLate(t, now)).length,
    plan,
    later,
    minutes: knownTime ? weekEntries.reduce((sum, e) => sum + e.minutes, 0) : null,
    minutesByDay: knownTime ? minutesByDay : null,
    minutesByTask,
    byProject,
    finishedByDay: Object.fromEntries(completed.map((g) => [g.day, g.tasks.length])),
  }
}

// The report's opening lines, in plain words, from personWeek (minutes may be given for a team row).
export function summaryLines(report, minutes = report.minutes) {
  const lines = []
  let first = report.finished
    ? `Finished ${plural(report.finished, 'task')}${report.finishedLate ? ` (${report.finishedLate} after the due time)` : ''}`
    : 'Nothing finished this week'
  if (minutes === 0) first += ', with no time logged'
  else if (minutes) first += ` and logged ${minutesText(minutes)}`
  lines.push(`${first}.`)
  lines.push(
    report.pending.length
      ? `${plural(report.pending.length, 'task')} pending${report.lateNow ? `, ${report.lateNow} of them late` : ''}.`
      : 'Nothing pending.',
  )
  if (report.plan.length) lines.push(`${plural(report.plan.length, 'task')} planned for next week.`)
  return lines
}

// A team's week, one row per person: everyone named in `people` (its members) plus anyone holding a task
// of the team, each with their own personWeek. Minutes come from the company's time summary
// (minutesByUser: Map user id -> minutes; null when it can't be read). Tasks nobody holds are counted
// as the team's queue.
export function teamWeek(tasks, people, minutesByUser, week, now = new Date()) {
  const mine = new Map((people ?? []).map((id) => [id, []]))
  let queue = 0
  for (const task of tasks) {
    const id = task.assignee?.id
    if (!id) {
      if (columnOf(task)) queue += 1
      continue
    }
    if (!mine.has(id)) mine.set(id, [])
    mine.get(id).push(task)
  }
  const rows = [...mine].map(([userId, theirs]) => {
    const report = personWeek(theirs, null, week, now)
    return { userId, report, minutes: minutesByUser ? minutesByUser.get(userId) ?? 0 : null }
  })
  const sum = (pick) => rows.reduce((total, row) => total + pick(row), 0)
  return {
    rows,
    queue,
    totals: {
      finished: sum((r) => r.report.finished),
      finishedLate: sum((r) => r.report.finishedLate),
      pending: sum((r) => r.report.pending.length),
      lateNow: sum((r) => r.report.lateNow),
      plan: sum((r) => r.report.plan.length),
      minutes: minutesByUser ? sum((r) => r.minutes ?? 0) : null,
    },
  }
}
