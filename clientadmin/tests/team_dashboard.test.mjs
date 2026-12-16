// Shared task-status and sorting helpers (features/delivery/teamDashboard.js).
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { assignedWork, columnOf, isLate, recentChanges, timeAgo } from '../src/features/delivery/teamDashboard.js'

const now = new Date('2026-12-07T10:00:00Z')
const task = (id, status, assignee, due) => ({
  id, status, assignee: assignee ? { id: assignee } : null, due_at: due ?? null,
})
const tasks = [
  task('1', 'in_progress', 'a', '2026-12-06T00:00:00Z'),
  task('2', 'assigned', 'a', '2026-12-20T00:00:00Z'),
  task('3', 'in_review', 'b', '2026-12-07T18:00:00Z'),
  task('4', 'blocked', null, null),
  task('5', 'done', 'a', '2026-12-01T00:00:00Z'),
]

describe('team dashboard shared helpers', () => {
  it('maps statuses to board columns and leaves finished work out', () => {
    assert.equal(columnOf(tasks[0]), 'in_progress')
    assert.equal(columnOf(tasks[4]), null)
    assert.equal(isLate(tasks[0], now), true)
    assert.equal(isLate(tasks[4], now), false)
  })

  it('lists owned open tasks, late ones first', () => {
    assert.deepEqual(assignedWork(tasks, 'all', now).map((t) => t.id), ['1', '3', '2'])
    assert.deepEqual(assignedWork(tasks, 'today', now).map((t) => t.id), ['1', '3'])
    assert.deepEqual(assignedWork(tasks, 'late', now).map((t) => t.id), ['1'])
  })

  it('orders changes newest first and says how long ago', () => {
    const changed = [{ id: 'x', updated_at: '2026-12-06T10:00:00Z' }, { id: 'y', updated_at: '2026-12-07T09:30:00Z' }, { id: 'z' }]
    assert.deepEqual(recentChanges(changed).map((t) => t.id), ['y', 'x'])
    assert.equal(timeAgo('2026-12-07T09:30:00Z', now), '30 mins ago')
    assert.equal(timeAgo('2026-12-06T10:00:00Z', now), '1 day ago')
  })
})
