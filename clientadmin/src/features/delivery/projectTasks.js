// Project task listing and linking helpers (tested in tests/projectTasks.test.mjs).
// Matches TaskDetail's link (`task.work_unit_id`) and delivery's summary/insights counts.

export const OPEN_TASK_STATUSES = ['draft', 'open', 'assigned', 'in_progress', 'blocked', 'on_hold', 'submitted', 'in_review', 'rework']
export const FINISHED_TASK_STATUSES = ['done', 'cancelled']

export function isFinishedTaskStatus(status) {
  return FINISHED_TASK_STATUSES.includes(status)
}

/**
 * Query parameters for listing a project's tasks via `GET /api/delivery/tasks`.
 * Shows tasks at all stages/statuses by default unless `openOnly` is requested.
 */
export function projectTasksQuery(workUnitId, { limit = 100, cursor, page, openOnly = false, includeWorkstreams = false } = {}) {
  const query = { limit }
  if (workUnitId) query.work_unit_id = workUnitId
  if (includeWorkstreams) query.include_workstreams = true
  if (cursor) query.cursor = cursor
  if (page) query.page = page
  if (openOnly) query.status = OPEN_TASK_STATUSES
  return query
}

/**
 * Unit scoping params for the Tasks page and boards: picking an explicit team in the filter bar
 * keeps an exact match on that unit; otherwise the Department toggle (`unitId`) includes all sub-units.
 */
export function departmentUnitParams(filters, unitId = '') {
  const chosenUnit = filters?.owning_unit_id || ''
  const resolvedUnit = chosenUnit || unitId || ''
  return {
    owning_unit_id: resolvedUnit,
    ...(unitId && !chosenUnit ? { include_sub_units: true } : {}),
  }
}

/**
 * Route path from a task detail page back to its project's Tasks tab.
 */
export function projectTasksPath(workUnitId) {
  if (!workUnitId) return null
  return `/projects/${workUnitId}?tab=tasks`
}
