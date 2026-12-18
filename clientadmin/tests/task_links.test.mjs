import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ALL_OPEN_TASKS_LINK, MY_TASK_LINKS, STAGE_CHOICES, filtersFromLink, hasTaskLinkFilter, stageStatuses, subUnitParams, teamTasksLink,
} from '../src/features/delivery/taskLinks.js'

const STATUSES = ['open', 'in_progress', 'done']
const TODAY = '2026-12-16'
const paramsOf = (link) => new URLSearchParams(link.split('?')[1] ?? '')
const NONE = { status: '', overdue: false, due_from: '', due_to: '', owning_unit_id: '', sub_units: false, priority: '', assignee: '' }

test('each tile link asks for its own filter', () => {
  assert.deepEqual(filtersFromLink(paramsOf(MY_TASK_LINKS.open), TODAY, STATUSES), { ...NONE, status: 'todo' })
  assert.deepEqual(filtersFromLink(paramsOf(MY_TASK_LINKS.today), TODAY, STATUSES), { ...NONE, due_from: TODAY, due_to: TODAY })
  assert.deepEqual(filtersFromLink(paramsOf(MY_TASK_LINKS.overdue), TODAY, STATUSES), { ...NONE, overdue: true })
  assert.equal(paramsOf(ALL_OPEN_TASKS_LINK).get('view'), 'team')
})

test('a plain address asks for nothing', () => {
  assert.equal(hasTaskLinkFilter(paramsOf('/tasks')), false)
  assert.equal(hasTaskLinkFilter(paramsOf('/tasks?view=team')), false)
  assert.equal(hasTaskLinkFilter(paramsOf(MY_TASK_LINKS.overdue)), true)
  assert.deepEqual(filtersFromLink(paramsOf('/tasks'), TODAY, STATUSES), NONE)
})

test('a known status is kept, anything else ignored', () => {
  assert.equal(filtersFromLink(paramsOf('/tasks?status=in_progress'), TODAY, STATUSES).status, 'in_progress')
  assert.equal(filtersFromLink(paramsOf('/tasks?status=nonsense'), TODAY, STATUSES).status, '')
  assert.equal(filtersFromLink(paramsOf('/tasks?overdue=yes'), TODAY, STATUSES).overdue, false)
  assert.equal(filtersFromLink(paramsOf('/tasks?due=tomorrow'), TODAY, STATUSES).due_from, '')
})

test("a team dashboard's links open that team's tasks, teams under it included", () => {
  const late = filtersFromLink(paramsOf(teamTasksLink('u1', { overdue: true })), TODAY, STATUSES)
  assert.deepEqual(late, { ...NONE, overdue: true, owning_unit_id: 'u1', sub_units: true })
  assert.deepEqual(subUnitParams(late), { include_sub_units: true })
  assert.deepEqual(subUnitParams({ ...late, owning_unit_id: '' }), {})
  const urgent = filtersFromLink(paramsOf(teamTasksLink('u1', { status: 'todo', priority: 'p1' })), TODAY, STATUSES)
  assert.equal(urgent.status, 'todo')
  assert.equal(urgent.priority, 'p1')
  const person = filtersFromLink(paramsOf(teamTasksLink('', { assignee: 'user-7', due: 'today' })), TODAY, STATUSES)
  assert.deepEqual(person, { ...NONE, assignee: 'user-7', due_from: TODAY, due_to: TODAY })
  const board = paramsOf(teamTasksLink('u1', { show: 'board', group: 'stage' }))
  assert.equal(board.get('show'), 'board')
  assert.equal(board.get('group'), 'stage')
  assert.equal(hasTaskLinkFilter(board), true)
  assert.equal(filtersFromLink(paramsOf('/tasks?priority=urgent'), TODAY, STATUSES).priority, '')
})

test('a stage stands for every status in its column', () => {
  assert.equal(filtersFromLink(paramsOf(teamTasksLink('u1', { stage: 'in_review' })), TODAY, STATUSES).status, 'stage:in_review')
  assert.deepEqual(stageStatuses('stage:in_review'), ['submitted', 'in_review'])
  assert.deepEqual(stageStatuses('stage:todo'), ['draft', 'open', 'assigned'])
  assert.deepEqual(stageStatuses('stage:in_progress'), ['rework', 'in_progress'])
  assert.equal(stageStatuses('stage:nonsense'), null)
  assert.equal(stageStatuses('todo'), null)
  assert.equal(filtersFromLink(paramsOf('/tasks?stage=nonsense'), TODAY, STATUSES).status, '')
  assert.deepEqual(STAGE_CHOICES.map(([value]) => value), ['stage:in_progress', 'stage:todo', 'stage:in_review', 'stage:blocked', 'stage:on_hold'])
})
