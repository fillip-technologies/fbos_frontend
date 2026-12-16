// Shared task-status, lateness and sorting helpers used across delivery reports and project home
// (no React, tested in tests/team_dashboard.test.mjs).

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

export const isLate = (task, now = new Date()) =>
  Boolean(task.due_at) && columnOf(task) !== null && new Date(task.due_at) < now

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

// Latest task changes, newest first.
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
