// Project task listing and linking helpers (tested in tests/projectTasks.test.mjs).
// Matches TaskDetail's link (`task.work_unit_id`) and delivery's summary/insights counts.

export const OPEN_TASK_STATUSES = ['draft', 'open', 'assigned', 'in_progress', 'blocked', 'submitted', 'in_review', 'rework']
export const FINISHED_TASK_STATUSES = ['done', 'cancelled']

export function isFinishedTaskStatus(status) {
  return FINISHED_TASK_STATUSES.includes(status)
}

/**
 * Query parameters for listing a project's tasks via `GET /api/delivery/tasks`.
 */
export function projectTasksQuery(workUnitId, { limit = 100, cursor, showFinished = true } = {}) {
  const query = { limit }
  if (workUnitId) query.work_unit_id = workUnitId
  if (cursor) query.cursor = cursor
  if (!showFinished) query.status = OPEN_TASK_STATUSES
  return query
}

/**
 * Route path from a task detail page back to its project's Tasks tab.
 * Appends `finished=1` for finished tasks so the Tasks tab reveals them on arrival.
 */
export function projectTasksPath(workUnitId, status) {
  if (!workUnitId) return null
  return isFinishedTaskStatus(status)
    ? `/projects/${workUnitId}?tab=tasks&finished=1`
    : `/projects/${workUnitId}?tab=tasks`
}
