import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALL_OPEN_TASKS_LINK, MY_TASK_LINKS, filtersFromLink, hasTaskLinkFilter } from '../src/features/delivery/taskLinks.js'

const STATUSES = ['open', 'in_progress', 'done']
const TODAY = '2026-12-16'
const paramsOf = (link) => new URLSearchParams(link.split('?')[1] ?? '')

test('each tile link asks for its own filter', () => {
  assert.deepEqual(filtersFromLink(paramsOf(MY_TASK_LINKS.open), TODAY, STATUSES), { status: 'todo', overdue: false, due_from: '', due_to: '' })
  assert.deepEqual(filtersFromLink(paramsOf(MY_TASK_LINKS.today), TODAY, STATUSES), { status: '', overdue: false, due_from: TODAY, due_to: TODAY })
  assert.deepEqual(filtersFromLink(paramsOf(MY_TASK_LINKS.overdue), TODAY, STATUSES), { status: '', overdue: true, due_from: '', due_to: '' })
  assert.equal(paramsOf(ALL_OPEN_TASKS_LINK).get('view'), 'team')
})

test('a plain address asks for nothing', () => {
  assert.equal(hasTaskLinkFilter(paramsOf('/tasks')), false)
  assert.equal(hasTaskLinkFilter(paramsOf('/tasks?view=team')), false)
  assert.equal(hasTaskLinkFilter(paramsOf(MY_TASK_LINKS.overdue)), true)
  assert.deepEqual(filtersFromLink(paramsOf('/tasks'), TODAY, STATUSES), { status: '', overdue: false, due_from: '', due_to: '' })
})

test('a known status is kept, anything else ignored', () => {
  assert.equal(filtersFromLink(paramsOf('/tasks?status=in_progress'), TODAY, STATUSES).status, 'in_progress')
  assert.equal(filtersFromLink(paramsOf('/tasks?status=nonsense'), TODAY, STATUSES).status, '')
  assert.equal(filtersFromLink(paramsOf('/tasks?overdue=yes'), TODAY, STATUSES).overdue, false)
  assert.equal(filtersFromLink(paramsOf('/tasks?due=tomorrow'), TODAY, STATUSES).due_from, '')
})
