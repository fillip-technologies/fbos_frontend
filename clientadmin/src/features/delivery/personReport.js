// A person's performance figures, worked out from their tasks (no React, tested in
// tests/person_report.test.mjs). A figure with nothing to measure is null, never zero.
import { isReviewTask } from './reviewTasks.js'
import { columnOf } from './teamDashboard.js'

const DAY = 864e5

export const finishedSince = (tasks, days, now = new Date()) =>
  tasks.filter((t) => t.status === 'done' && t.completed_at && now - new Date(t.completed_at) <= days * DAY)

const share = (part, whole) => (whole ? Math.round((part / whole) * 100) : null)

// onTimePct: of the finished tasks that had a due time, how many were finished by it.
// reworkPct: of the finished tasks, how many were sent back from review at least once.
// avgDays: from the task being added to it being finished.
export function measures(done) {
  const dated = done.filter((t) => t.due_at)
  const onTime = dated.filter((t) => new Date(t.completed_at) <= new Date(t.due_at))
  const spans = done.filter((t) => t.created_at).map((t) => (new Date(t.completed_at) - new Date(t.created_at)) / DAY)
  return {
    done: done.length,
    dated: dated.length,
    onTimePct: share(onTime.length, dated.length),
    reworkPct: share(done.filter((t) => t.review_round > 0).length, done.length),
    avgDays: spans.length ? Math.round((spans.reduce((a, b) => a + b, 0) / spans.length) * 10) / 10 : null,
  }
}

export const openTasks = (tasks) => tasks.filter((t) => columnOf(t))

// Counts of the person's work now, plus what they finished in the period.
// `toReview`: tasks they are the reviewer of; those waiting in review count under In Review even when held by someone else.
export function statusParts(tasks, done, toReview = []) {
  const count = (column) => tasks.filter((t) => columnOf(t) === column).length
  const own = new Set(tasks.map((t) => t.id))
  const reviewing = toReview.filter((t) => !own.has(t.id) && columnOf(t) === 'in_review').length
  return [
    { key: 'in_progress', label: 'In Progress', value: count('in_progress') },
    { key: 'todo', label: 'Not Started', value: count('todo') },
    { key: 'in_review', label: 'In Review', value: count('in_review') + reviewing },
    { key: 'blocked', label: 'Blocked', value: count('blocked') },
    { key: 'done', label: 'Completed', value: done.length },
  ]
}

export const priorityCounts = (tasks) =>
  ['p1', 'p2', 'p3', 'p4'].map((key) => ({ key, count: openTasks(tasks).filter((t) => t.priority === key).length }))

// The last `weeks` weeks (Monday first), oldest first: tasks added and tasks finished.
export function weeklyCounts(tasks, weeks = 8, now = new Date()) {
  const monday = new Date(now)
  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return Array.from({ length: weeks }, (_, i) => {
    const start = new Date(monday)
    start.setDate(start.getDate() - (weeks - 1 - i) * 7)
    const end = new Date(start)
    end.setDate(end.getDate() + 7)
    const within = (iso) => iso && new Date(iso) >= start && new Date(iso) < end
    return {
      start,
      added: tasks.filter((t) => within(t.created_at)).length,
      finished: tasks.filter((t) => t.status === 'done' && within(t.completed_at)).length,
    }
  })
}

// "Above" / "below" the team, in the direction that is good for the figure.
export function compare(mine, team, higherIsBetter = true) {
  if (mine === null || mine === undefined || team === null || team === undefined) return null
  if (mine === team) return 'same'
  return mine > team === higherIsBetter ? 'better' : 'worse'
}

// ---------- Figures from delivery's /tasks/performance and /tasks/performance/team-average ----------
// Delivery credits a task to whoever held it when it was finished and times it in working hours when the
// company counts them, so its figures are preferred; the ones above are the fallback when it can't be asked.

const pad = (n) => String(n).padStart(2, '0')
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// The last `days` days, today included, as the report's { from, to }.
export function periodDates(days, now = new Date()) {
  const from = new Date(now)
  from.setDate(from.getDate() - (days - 1))
  return { from: isoDay(from), to: isoDay(now) }
}

const whole = (v) => (v === null || v === undefined ? null : Math.round(v))
const oneDecimal = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10)

// One shape for the report from delivery's answer (a person's, a team's or a team average); null stays null.
export function fromPerformance(p) {
  if (!p) return null
  return {
    done: p.completed ?? null,
    perPerson: oneDecimal(p.completed_per_person),
    onTimePct: whole(p.on_time_pct),
    onTimeOriginalPct: whole(p.on_time_original_pct),
    reworkPct: whole(p.rework_rate_pct),
    avgHours: oneDecimal(p.avg_completion_hours),
    rating: oneDecimal(p.average_rating),
    ratingCount: p.rating_count ?? null,
    people: p.people_counted ?? null,
    tooFewPeople: p.reason === 'too_few_people',
  }
}

// The browser's own figures (measures) in the same shape, hours instead of days.
export const fromMeasures = (m) => ({
  done: m.done,
  perPerson: null,
  onTimePct: m.onTimePct,
  onTimeOriginalPct: null,
  reworkPct: m.reworkPct,
  avgHours: m.avgDays === null ? null : oneDecimal(m.avgDays * 24),
  rating: null,
  ratingCount: null,
  people: null,
  tooFewPeople: false,
})

export function hoursText(h) {
  if (h === null || h === undefined) return '—'
  return h >= 48 ? `${oneDecimal(h / 24)} d` : `${h} h`
}

// ---------- The tasks behind each card, for the side panel ----------

// Hours from a task being added to it being finished, or null.
export const tookHours = (t) =>
  t.created_at && t.completed_at ? oneDecimal((new Date(t.completed_at) - new Date(t.created_at)) / 36e5) : null

const finishedLate = (t) => new Date(t.completed_at) > new Date(t.due_at)
const wasSentBack = (t) => t.review_round > 0

// The groups ({ key, label, rows }) a card opens: finished work newest first, unless the card is about
// something else. 'open' answers null: the panel groups open work by stage itself.
export function cardGroups(card, { done = [] } = {}) {
  const finished = [...done].sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at))
  const group = (key, label, rows) => ({ key, label, rows })
  if (card === 'completed') return [group('done', 'Finished', finished)]
  if (card === 'reviews') {
    const reviews = finished.filter(isReviewTask)
    const sentBack = (t) => t.attributes?.outcome === 'sent_back'
    return [group('sent_back', 'Sent back', reviews.filter(sentBack)), group('passed', 'Passed', reviews.filter((t) => !sentBack(t)))]
  }
  if (card === 'rating') return [group('reviewed', 'Checked by a reviewer', finished.filter((t) => t.reviewer && !isReviewTask(t)))]
  if (card === 'on_time') {
    const dated = finished.filter((t) => t.due_at)
    return [group('late', 'Finished late', dated.filter(finishedLate)), group('on_time', 'Finished on time', dated.filter((t) => !finishedLate(t)))]
  }
  if (card === 'duration') {
    const timed = finished.filter((t) => tookHours(t) !== null).sort((a, b) => tookHours(b) - tookHours(a))
    return [group('took', 'Longest first', timed)]
  }
  if (card === 'rework') return [group('sent_back', 'Sent back at least once', finished.filter(wasSentBack)), group('first_time', 'Done first time', finished.filter((t) => !wasSentBack(t)))]
  return null
}

// One line of the activity feed: "<who> <did what> “<task>”".
const DID = {
  created: 'added',
  assigned: 'assigned',
  started: 'started',
  submitted: 'sent for review',
  completed: 'finished',
  sent_back: 'sent back',
  cancelled: 'cancelled',
  commented: 'commented on',
}
export function activityText(item, nameOf = (ref) => ref?.name, statusLabel = (s) => s) {
  const who = item.actor ? nameOf(item.actor) || 'Someone' : 'Growth Management'
  const title = item.task?.title ? `“${item.task.title}”` : 'a task'
  if (item.kind === 'assigned' && item.assignee) return `${who} assigned ${title} to ${nameOf(item.assignee) || 'someone'}`
  if (item.kind === 'status_changed') return `${who} moved ${title} to ${String(statusLabel(item.to_status) ?? item.to_status).toLowerCase()}`
  return `${who} ${DID[item.kind] ?? 'changed'} ${title}`
}
