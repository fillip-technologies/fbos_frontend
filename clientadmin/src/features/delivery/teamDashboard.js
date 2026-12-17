// The team dashboard's numbers, worked out from what delivery already answers (no React, tested in
// tests/team_dashboard.test.mjs). Nothing is estimated: a figure delivery can't give is not made up.

import { isReviewTask } from './reviewTasks.js'

export const OPEN_COLUMNS = [
  ['in_progress', 'In progress'],
  ['todo', 'To do'],
  ['in_review', 'In review'],
  ['blocked', 'Blocked'],
  ['on_hold', 'On hold'],
]

const COLUMN_OF_STATUS = {
  draft: 'todo', open: 'todo', assigned: 'todo', rework: 'in_progress', in_progress: 'in_progress',
  submitted: 'in_review', in_review: 'in_review', blocked: 'blocked', on_hold: 'on_hold',
}
export const columnOf = (task) => COLUMN_OF_STATUS[task.status] ?? null
// The task statuses a column takes in (for a link to the same tasks on the Tasks page).
export const statusesOfColumn = (column) => Object.keys(COLUMN_OF_STATUS).filter((status) => COLUMN_OF_STATUS[status] === column)

export const isLate = (task, now = new Date()) =>
  Boolean(task.due_at) && columnOf(task) !== null && new Date(task.due_at) < now

// Due today or already late, nearest first: what the team should look at today.
export function dueToday(tasks, now = new Date()) {
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)
  return tasks
    .filter((t) => columnOf(t) && t.due_at && new Date(t.due_at) <= end)
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at))
}

// A task waiting for review is the reviewer's work too. Once delivery has made them a "Review: ..." task
// that one is counted, so the checked task is not counted a second time.
export function reviewerOf(task, openTasks) {
  if (columnOf(task) !== 'in_review' || !task.reviewer?.id) return null
  const covered = openTasks.some((r) => r.attributes?.review_of === task.id && r.assignee?.id === task.reviewer.id)
  return covered ? null : task.reviewer.id
}

// One row per person of the team: counts from delivery's stats (exact over every task), what they are
// working on now from the open tasks listed (the first one in progress), and a booked % when capacity says.
export function workloadRows(members, statsPeople = [], openTasks = [], utilization = []) {
  const counts = new Map(statsPeople.filter((p) => p.user_id).map((p) => [p.user_id, p]))
  const ids = new Map(members.map((m) => [m.id, m.name]))
  for (const p of statsPeople) if (p.user_id && !ids.has(p.user_id)) ids.set(p.user_id, null)
  const booked = new Map(utilization.filter((u) => u.user?.id).map((u) => [u.user.id, u.planned_pct]))
  return [...ids].map(([id, name]) => {
    const c = counts.get(id)
    return {
      id,
      name,
      open: c?.open ?? 0,
      overdue: c?.overdue ?? 0,
      inProgress: c?.in_progress ?? 0,
      inReview: c?.in_review ?? 0,
      done: c?.done_recent ?? 0,
      reviews: c?.reviews_done ?? 0,
      now: openTasks.find((t) => t.assignee?.id === id && columnOf(t) === 'in_progress') ?? null,
      booked: booked.get(id) ?? null,
    }
  }).sort((a, b) => b.open - a.open || b.overdue - a.overdue || b.done + b.reviews - (a.done + a.reviews))
}

// A booked share of working time in words; nothing when capacity isn't set up.
export function loadLevel(pct) {
  if (pct === null || pct === undefined) return null
  if (pct > 90) return { key: 'over', label: 'Overloaded' }
  if (pct > 75) return { key: 'high', label: 'High' }
  return { key: 'normal', label: 'Normal' }
}

// Open tasks per workflow stage; tasks without a workflow are left out.
export function stageCounts(tasks) {
  const counts = new Map()
  for (const t of tasks) {
    const stage = t.governing_workflow?.stage?.name
    if (stage && columnOf(t)) counts.set(stage, (counts.get(stage) ?? 0) + 1)
  }
  return [...counts].map(([label, value]) => ({ key: label, label, value })).sort((a, b) => b.value - a.value)
}

// The tasks a card or a person opens.
export function pickTasks(tasks, filter, now = new Date()) {
  const open = tasks.filter((t) => columnOf(t))
  switch (filter?.kind) {
    case 'person': return open.filter((t) => t.assignee?.id === filter.id || reviewerOf(t, open) === filter.id)
    case 'overdue': return open.filter((t) => isLate(t, now))
    case 'review': return open.filter((t) => columnOf(t) === 'in_review')
    case 'blocked': return open.filter((t) => columnOf(t) === 'blocked')
    case 'unassigned': return open.filter((t) => !t.assignee)
    case 'alerts': return teamAlerts(open, now).map((a) => a.task)
    default: return open
  }
}

// Urgent tasks for Alerts & Blockers, deduplicated once per task: blocked first, then most overdue, then unassigned.
export function teamAlerts(tasks, now = new Date()) {
  const open = tasks.filter((t) => columnOf(t))
  const seen = new Set()
  const out = []
  const push = (t, kind, tone, tag) => {
    if (seen.has(t.id)) return
    seen.add(t.id)
    out.push({ task: t, kind, tone, tag })
  }
  for (const t of open) if (columnOf(t) === 'blocked') push(t, 'blocked', 'critical', 'Blocked')
  const due = (t) => (t.due_at ? new Date(t.due_at).getTime() : Number.MAX_SAFE_INTEGER)
  for (const t of open.filter((x) => isLate(x, now)).sort((a, b) => due(a) - due(b))) {
    push(t, 'overdue', 'critical', 'Overdue')
  }
  for (const t of open) if (!t.assignee) push(t, 'unassigned', 'warn', 'Unassigned')
  return out
}

// Every open task that has an owner, the ones needing attention first: late, then by due day, then
// priority; tasks with no due day last. `view`: 'all' | 'today' (due today or late) | 'late'.
export function assignedWork(tasks, view = 'all', now = new Date()) {
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)
  const due = (t) => (t.due_at ? new Date(t.due_at).getTime() : Number.MAX_SAFE_INTEGER)
  return tasks
    .filter((t) => columnOf(t) && t.assignee)
    .filter((t) => (view === 'late' ? isLate(t, now) : view === 'today' ? t.due_at && new Date(t.due_at) <= end : true))
    .sort((a, b) => Number(isLate(b, now)) - Number(isLate(a, now)) || due(a) - due(b) || String(a.priority).localeCompare(String(b.priority)))
}

// The team's latest task changes, newest first (what delivery can say today: when a task last changed).
export function recentChanges(tasks, limit = 7) {
  return tasks.filter((t) => t.updated_at).sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)).slice(0, limit)
}

export function timeAgo(iso, now = new Date()) {
  const mins = Math.max(0, Math.round((now - new Date(iso)) / 60000))
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? '' : 's'} ago`
}

// A unit and every unit under it: choosing a branch means all its departments and teams.
export function subtreeIds(units, id) {
  const ids = [id]
  for (let i = 0; i < ids.length; i += 1) {
    for (const u of units) if (u.parent_id === ids[i] && !ids.includes(u.id)) ids.push(u.id)
  }
  return ids
}

// The headline counts over a team's open and finished tasks (delivery's own stats take one unit only).
export function teamStats(open, finished, now = new Date()) {
  const tasks = open.filter((t) => columnOf(t))
  const week = new Date(now.getTime() + 7 * 864e5)
  const people = new Map()
  for (const t of tasks) {
    if (!t.assignee) continue
    const p = people.get(t.assignee.id) ?? { user_id: t.assignee.id, open: 0, overdue: 0, in_progress: 0, in_review: 0, done_recent: 0 }
    p.open += 1
    // Handed in and waiting for a reviewer: if it's late, that's the reviewer's to answer for now.
    const waitsOnReviewer = columnOf(t) === 'in_review' && t.reviewer?.id && t.reviewer.id !== t.assignee.id
    if (isLate(t, now) && !waitsOnReviewer) p.overdue += 1
    if (columnOf(t) === 'in_progress') p.in_progress += 1
    if (columnOf(t) === 'in_review') p.in_review += 1
    people.set(t.assignee.id, p)
  }
  for (const t of tasks) {
    const id = reviewerOf(t, tasks)
    if (!id) continue
    const p = people.get(id) ?? { user_id: id, open: 0, overdue: 0, in_progress: 0, in_review: 0, done_recent: 0 }
    p.open += 1
    p.in_review += 1
    if (isLate(t, now)) p.overdue += 1
    people.set(id, p)
  }
  // Every finished task counts for whoever did it, even with nothing open now. A review (delivery's
  // "Review: ..." task) is counted apart, so checking a piece of work doesn't count it as done twice.
  const work = finished.filter((t) => !isReviewTask(t))
  const reviews = finished.filter((t) => isReviewTask(t))
  for (const t of finished) {
    if (!t.assignee) continue
    const p = people.get(t.assignee.id) ?? { user_id: t.assignee.id, open: 0, overdue: 0, in_progress: 0, in_review: 0, done_recent: 0 }
    if (isReviewTask(t)) p.reviews_done = (p.reviews_done ?? 0) + 1
    else p.done_recent += 1
    people.set(t.assignee.id, p)
  }
  // Work that passed review with no review task for it (made before delivery had them, or with them
  // switched off): the reviewer is credited from the task itself.
  const reviewed = new Set(reviews.map((r) => r.attributes?.review_of).filter(Boolean))
  for (const t of work) {
    const id = t.reviewer?.id
    if (!id || id === t.assignee?.id || reviewed.has(t.id)) continue
    const p = people.get(id) ?? { user_id: id, open: 0, overdue: 0, in_progress: 0, in_review: 0, done_recent: 0 }
    p.reviews_done = (p.reviews_done ?? 0) + 1
    people.set(id, p)
  }
  return {
    open: tasks.length,
    overdue: tasks.filter((t) => isLate(t, now)).length,
    due_next_7_days: tasks.filter((t) => t.due_at && new Date(t.due_at) >= now && new Date(t.due_at) <= week).length,
    unassigned: tasks.filter((t) => !t.assignee).length,
    by_column: [
      ...OPEN_COLUMNS.map(([key]) => ({ key, count: tasks.filter((t) => columnOf(t) === key).length })),
      { key: 'done', count: work.length },
    ],
    reviews_done: reviews.length,
    by_priority: ['p1', 'p2', 'p3', 'p4'].map((key) => ({ key, count: tasks.filter((t) => t.priority === key).length })),
    people: [...people.values()],
  }
}
