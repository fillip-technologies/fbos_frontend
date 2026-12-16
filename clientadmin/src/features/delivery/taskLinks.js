// Links that open the Tasks page already filtered, and the filters such a link asks for. No imports,
// so tests/task_links.test.mjs can load it.

// My work, as a list: what is still to do, what is due today, what is late.
export const MY_TASK_LINKS = {
  open: '/tasks?status=todo',
  today: '/tasks?due=today',
  overdue: '/tasks?overdue=1',
}

// All tasks, as a list, only those still to do.
export const ALL_OPEN_TASKS_LINK = '/tasks?view=team&status=todo'

// The list's own "Still to do" choice: every status that isn't finished.
export const STILL_TO_DO = 'todo'

// True when the address asks for a filtered list.
export function hasTaskLinkFilter(params) {
  return params.has('status') || params.has('overdue') || params.has('due')
}

// The address's filters as the task list's starting filters. `today` is YYYY-MM-DD in the person's
// own time; `knownStatuses` are the task statuses the list offers. Anything else is ignored.
export function filtersFromLink(params, today, knownStatuses) {
  const status = params.get('status') ?? ''
  const due = params.get('due') === 'today' ? today : ''
  return {
    status: status === STILL_TO_DO || knownStatuses.includes(status) ? status : '',
    overdue: params.get('overdue') === '1',
    due_from: due,
    due_to: due,
  }
}
