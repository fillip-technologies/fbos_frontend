// A person's performance figures, worked out from their tasks (no React, tested in
// tests/person_report.test.mjs). A figure with nothing to measure is null, never zero.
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
export function statusParts(tasks, done) {
  const count = (column) => tasks.filter((t) => columnOf(t) === column).length
  return [
    { key: 'in_progress', label: 'In Progress', value: count('in_progress') },
    { key: 'todo', label: 'Not Started', value: count('todo') },
    { key: 'in_review', label: 'In Review', value: count('in_review') },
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
