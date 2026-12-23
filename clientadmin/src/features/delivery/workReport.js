// The weekly work report, made each Friday: what someone finished in the week, what is still pending, what
// is planned for next week and the time they logged (the PDF's 12.3 Daily Work Reporting, kept weekly).
// A week runs Monday to Friday; work done on its Saturday or Sunday is added to it. Everything here is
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

// Monday to Friday, short: "21–25 Dec 2026", "30 Nov – 4 Dec 2026", "28 Dec 2026 – 1 Jan 2027".
export function weekLabel(week) {
  const a = parseDay(week.from)
  const b = parseDay(week.days[WORK_DAYS - 1])
  const end = `${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()} – ${end}`
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTHS[a.getMonth()]} – ${end}`
  return `${a.getDate()}–${end}`
}

// 'past', 'current' or 'future' against today.
export function weekState(week, now = new Date()) {
  const today = isoDay(now)
  if (today > week.to) return 'past'
  if (today < week.from) return 'future'
  return 'current'
}

// The week the home page asks people to report on: on Friday, and on Saturday for whoever missed
// Friday, the week they are in; on any other day none.
export function reportDueWeek(now = new Date()) {
  return now.getDay() === FRIDAY || now.getDay() === SATURDAY ? weekOf(now) : null
}

// "14 December 2026".
export function longDate(day) {
  const d = parseDay(day)
  return `${d.getDate()} ${LONG_MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

// "Monday".
export const weekdayName = (day) => WEEKDAYS[parseDay(day).getDay()]

// The reporting period: Monday to Friday, or to the Saturday or Sunday if any work is logged on it.
// days: dayLog's answer.
export function reportPeriod(week, days = []) {
  const weekendWork = days.filter((d) => d.items.length && week.days.indexOf(d.day) >= WORK_DAYS).map((d) => d.day)
  const end = weekendWork.length ? weekendWork[weekendWork.length - 1] : week.days[WORK_DAYS - 1]
  return `${longDate(week.from)} – ${longDate(end)}`
}

// What someone did each day of the week, as a log: a task finished that day, or a task still open that they
// logged time on (shown once, on the last day they worked on it, as in progress). Cancelled tasks are left
// out. Monday to Friday always; Saturday and Sunday only when something happened on them.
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
  return week.days
    .map((day, i) => ({ day, items: byDay.get(day).sort(order), weekend: i >= WORK_DAYS }))
    .filter((d) => !d.weekend || d.items.length)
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

// One person's week from their tasks and time entries.
// - completed: tasks finished in the week, grouped by the day they were finished (every day of the week, in order).
// - Open work is split once, so no task shows twice:
//   pending: started (anything past To do), worked on in the week (time logged), or due by the week's end;
//   plan: the rest that is due in the week after;
//   later: how many are left (due after that, or with no due day).
// - minutes: time logged in the week (null when the entries could not be read), by day and by project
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

  const nextWeek = shiftWeek(week, 1)
  const pending = []
  const plan = []
  let later = 0
  for (const task of tasks) {
    const column = columnOf(task)
    if (!column) continue
    const due = dayOfTime(task.due_at)
    if (column !== 'todo' || minutesByTask.has(task.id) || (due && due <= week.to)) pending.push(task)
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
