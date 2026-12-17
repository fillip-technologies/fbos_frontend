// Links that open the Tasks page already filtered, and the filters such a link asks for. Imports only
// other pure files, so tests/task_links.test.mjs can load it.
import { OPEN_COLUMNS, statusesOfColumn } from './teamDashboard.js'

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

// The dashboards' stages (To do, In progress, In review, Blocked, On hold) as choices of the status
// filter: `stage:<column>` stands for every status in that column.
export const STAGE_CHOICES = OPEN_COLUMNS.map(([column, label]) => [`stage:${column}`, label])
export function stageStatuses(status) {
  const column = typeof status === 'string' && status.startsWith('stage:') ? status.slice(6) : null
  return column && OPEN_COLUMNS.some(([key]) => key === column) ? statusesOfColumn(column) : null
}

// A team's tasks on All tasks, the team and the teams under it, filtered as a dashboard part asks:
// { status, stage, priority, assignee, overdue, due: 'today' }. `show: 'board'` opens the board instead,
// `group` its grouping.
export function teamTasksLink(unitId, { show, overdue, ...filters } = {}) {
  const q = new URLSearchParams({ view: 'team' })
  if (show) q.set('show', show)
  if (unitId) {
    q.set('team', unitId)
    q.set('with_sub', '1')
  }
  for (const key of ['status', 'stage', 'priority', 'assignee', 'due', 'group']) if (filters[key]) q.set(key, filters[key])
  if (overdue) q.set('overdue', '1')
  return `/tasks?${q}`
}

const LINK_KEYS = ['status', 'overdue', 'due', 'team', 'stage', 'priority', 'assignee', 'group']

// True when the address asks for a filtered list.
export function hasTaskLinkFilter(params) {
  return LINK_KEYS.some((key) => params.has(key))
}

// The address's filters as the task list's starting filters. `today` is YYYY-MM-DD in the person's
// own time; `knownStatuses` are the task statuses the list offers. Anything else is ignored.
export function filtersFromLink(params, today, knownStatuses) {
  const status = params.get('status') ?? ''
  const stage = `stage:${params.get('stage') ?? ''}`
  const due = params.get('due') === 'today' ? today : ''
  const team = params.get('team') ?? ''
  const priority = params.get('priority') ?? ''
  return {
    status: stageStatuses(stage) ? stage : status === STILL_TO_DO || knownStatuses.includes(status) ? status : '',
    overdue: params.get('overdue') === '1',
    due_from: due,
    due_to: due,
    owning_unit_id: team,
    sub_units: Boolean(team) && params.get('with_sub') === '1',
    priority: /^p[1-4]$/.test(priority) ? priority : '',
    assignee: params.get('assignee') ?? '',
  }
}

// What the list sends for its team filter: the chosen team, and the teams under it when a link asked.
export const subUnitParams = (filters) => (filters.sub_units && filters.owning_unit_id ? { include_sub_units: true } : {})
