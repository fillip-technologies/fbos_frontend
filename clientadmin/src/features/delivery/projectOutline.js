// Pure helpers for the project's Work tab plan (tested in tests/projectOutline.test.mjs).
import { isFinishedTaskStatus } from './projectTasks.js'

/** Tasks grouped by who holds them. Biggest pile of open work first; the team's queue last.
 *  Finished tasks are left out unless `withDone`. Without `inProject`, tasks of a project are left out too. */
export function groupByAssignee(tasks, { inProject = false, withDone = false } = {}) {
  const groups = new Map()
  for (const task of tasks ?? []) {
    if (!task || (!withDone && isFinishedTaskStatus(task.status)) || (!inProject && task.work_unit_id)) continue
    const key = task.assignee?.id ?? 'unassigned'
    if (!groups.has(key)) groups.set(key, { key, person: task.assignee ?? null, tasks: [] })
    groups.get(key).tasks.push(task)
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      tasks: [...g.tasks].sort(byDue),
      open: g.tasks.filter((t) => !isFinishedTaskStatus(t.status)).length,
      late: g.tasks.filter((t) => isLate(t)).length,
    }))
    .sort((a, b) => (a.key === 'unassigned') - (b.key === 'unassigned') || b.open - a.open)
}

// Nearest due first, undated after, finished last.
function byDue(a, b) {
  const fa = isFinishedTaskStatus(a.status)
  const fb = isFinishedTaskStatus(b.status)
  if (fa !== fb) return fa ? 1 : -1
  if (!a.due_at !== !b.due_at) return a.due_at ? -1 : 1
  return String(a.due_at ?? '').localeCompare(String(b.due_at ?? ''))
}

const DUE_GROUPS = [
  ['late', 'Late'],
  ['today', 'Due today'],
  ['week', 'Due in the next 7 days'],
  ['later', 'Due later'],
  ['none', 'No due date'],
  ['done', 'Done'],
]

/** Tasks grouped by when they are due: late, today, the next 7 days, later, no date, then done
 *  (cancelled tasks count as done). Empty groups are left out. */
export function groupByDue(tasks, now = Date.now()) {
  const buckets = new Map(DUE_GROUPS.map(([key]) => [key, []]))
  for (const task of tasks ?? []) {
    if (!task) continue
    let key
    if (isFinishedTaskStatus(task.status)) key = 'done'
    else if (!task.due_at) key = 'none'
    else {
      const days = daysFrom(task.due_at, now)
      key = days < 0 ? 'late' : days === 0 ? 'today' : days <= 7 ? 'week' : 'later'
    }
    buckets.get(key).push(task)
  }
  return DUE_GROUPS.map(([key, label]) => ({ key, label, tasks: buckets.get(key).sort(byDue) })).filter((g) => g.tasks.length > 0)
}

export function isLate(task, now = Date.now()) {
  return Boolean(task?.due_at) && !isFinishedTaskStatus(task.status) && new Date(task.due_at).getTime() < now
}

/** The project's open tasks the plan does not place in a stage: those of a milestone (by its id),
 *  and those of no milestone (or of one the plan does not know). */
export function splitUnplaced(tasks, milestones) {
  const known = new Set((milestones ?? []).map((m) => m.id))
  const placed = new Set((milestones ?? []).flatMap((m) => (m.columns ?? []).flatMap((c) => (c.tasks ?? []).map((t) => t.id))))
  const byMilestone = new Map()
  const noMilestone = []
  for (const task of tasks ?? []) {
    if (!task || placed.has(task.id)) continue
    if (task.milestone_id && known.has(task.milestone_id)) {
      if (!byMilestone.has(task.milestone_id)) byMilestone.set(task.milestone_id, [])
      byMilestone.get(task.milestone_id).push(task)
    } else {
      noMilestone.push(task)
    }
  }
  return { byMilestone, noMilestone }
}

/** Counts for a stage's tasks: how many are done, and how many are under way. */
export function stageCounts(tasks) {
  const list = tasks ?? []
  return {
    total: list.length,
    done: list.filter((t) => t.status === 'done').length,
    active: list.filter((t) => ['in_progress', 'in_review', 'submitted', 'rework'].includes(t.status)).length,
  }
}

const DAY = 86400000
const dayOf = (iso) => {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}
const startOfToday = (now) => {
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Whole days from today to a date (negative: past). null without a date. */
export function daysFrom(iso, now = Date.now()) {
  if (!iso) return null
  return Math.round((dayOf(iso) - startOfToday(now)) / DAY)
}

/** "today", "tomorrow", "in 3 days", "2 days late". */
export function dueNote(iso, now = Date.now()) {
  const days = daysFrom(iso, now)
  if (days === null) return ''
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days > 1) return `in ${days} days`
  return `${-days} ${days === -1 ? 'day' : 'days'} late`
}

/** Where a milestone stands, in plain words, with the tone to show it in and whether it can be submitted.
 *  `status` is the milestone's sign-off status; the tasks say how far the work is. */
export function milestoneState(m, now = Date.now()) {
  if (m.ongoing) return { key: 'ongoing', label: 'Ongoing', tone: 'blue' }
  if (['accepted', 'completed'].includes(m.status)) return { key: 'signed', label: m.requires_client_acceptance ? 'Signed off' : 'Complete', tone: 'green' }
  if (m.status === 'submitted') return { key: 'waiting', label: 'Waiting for sign-off', tone: 'violet' }
  const allDone = m.tasks_total > 0 && m.tasks_done >= m.tasks_total
  if (m.status === 'rejected') return { key: 'rejected', label: 'Sent back', tone: 'red', canSubmit: allDone }
  if (allDone) return { key: 'ready', label: 'Ready to submit', tone: 'blue', canSubmit: true }
  const days = daysFrom(m.planned_date, now)
  if (days !== null && days < 0) return { key: 'late', label: `Late by ${-days} ${days === -1 ? 'day' : 'days'}`, tone: 'red' }
  if (m.tasks_done > 0 || m.status === 'in_progress') return { key: 'active', label: 'In progress', tone: 'amber' }
  return { key: 'todo', label: 'Not started', tone: 'gray' }
}

const OPEN = (t) => !isFinishedTaskStatus(t.status)

/** The plan in a few figures: tasks done, the milestone that matters now, and what needs someone. */
export function planSummary(milestones, now = Date.now()) {
  const list = milestones ?? []
  const cards = list.flatMap((m) => (m.columns ?? []).flatMap((c) => c.tasks ?? []))
  const states = list.map((m) => ({ m, state: milestoneState(m, now) }))
  const current = states.find(({ state }) => !['signed', 'waiting'].includes(state.key) && state.key !== 'ready')?.m ?? null
  return {
    done: list.reduce((n, m) => n + (m.tasks_done || 0), 0),
    total: list.reduce((n, m) => n + (m.tasks_total || 0), 0),
    late: cards.filter((t) => isLate(t, now)).length,
    unassigned: cards.filter((t) => OPEN(t) && !t.assignee).length,
    ready: states.filter(({ state }) => state.canSubmit).length,
    current,
  }
}

/** "21 Dec", with the year only when it is not this year. */
export function shortDate(iso, now = Date.now()) {
  if (!iso) return ''
  const d = new Date(dayOf(iso))
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
}
