// Rules of the task board's flow line and lane (Tasks › Board, by status or by workflow stage).
// Pure: no imports, tested in tests/board_sections.test.mjs.

const FINISHED = ['done', 'cancelled']
const DAY = 864e5

// Off the main path: work waiting on something, shown apart at the end of the flow line.
export const DETOURS = ['blocked', 'on_hold']

// The section the lane shows. `picked`: the one chosen by hand (ignored once the board no longer has it).
// Otherwise the first with unfinished work, `preferred` (In progress: what is moving) when it has any;
// then the first with any work; then the first.
export function openSection(columns, picked, { isFinished = (c) => c.key === 'done', preferred = 'in_progress' } = {}) {
  if (picked !== undefined && picked !== null && columns.some((c) => c.key === picked)) return picked
  const live = columns.filter((c) => c.count > 0 && !isFinished(c))
  return (live.find((c) => c.key === preferred) ?? live[0] ?? columns.find((c) => c.count > 0) ?? columns[0])?.key ?? null
}

// Still open and past its due time.
export const isLateTask = (task, now = new Date()) =>
  Boolean(task.due_at) && !FINISHED.includes(task.status) && new Date(task.due_at) < now

export const lateCount = (tasks, now = new Date()) => tasks.filter((t) => isLateTask(t, now)).length

// A lane's tasks by how soon they are due, nearest first in each; finished work last, newest first.
// Empty groups are left out. Tasks without a due day keep the board's order.
export function urgencyBands(tasks, now = new Date()) {
  const endOfToday = new Date(now)
  endOfToday.setHours(23, 59, 59, 999)
  const endOfWeek = new Date(endOfToday.getTime() + 7 * DAY)
  const bands = [
    { key: 'late', label: 'Late', rows: [] },
    { key: 'today', label: 'Due today', rows: [] },
    { key: 'week', label: 'Next 7 days', rows: [] },
    { key: 'later', label: 'Later', rows: [] },
    { key: 'undated', label: 'No due day', rows: [] },
    { key: 'finished', label: 'Finished', rows: [] },
  ]
  const band = Object.fromEntries(bands.map((b) => [b.key, b]))
  for (const t of tasks) {
    if (FINISHED.includes(t.status)) band.finished.rows.push(t)
    else if (!t.due_at) band.undated.rows.push(t)
    else {
      const due = new Date(t.due_at)
      band[due < now ? 'late' : due <= endOfToday ? 'today' : due <= endOfWeek ? 'week' : 'later'].rows.push(t)
    }
  }
  const byDue = (a, b) => new Date(a.due_at) - new Date(b.due_at)
  for (const key of ['late', 'today', 'week', 'later']) band[key].rows.sort(byDue)
  band.finished.rows.sort((a, b) => new Date(b.completed_at ?? b.updated_at ?? 0) - new Date(a.completed_at ?? a.updated_at ?? 0))
  return bands.filter((b) => b.rows.length)
}
