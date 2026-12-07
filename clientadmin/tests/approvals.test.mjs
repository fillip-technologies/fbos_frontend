import { describe, it } from 'node:test'
import assert from 'node:assert'

import { expensesForMe, leaveForMe, roleChangesForMe, tasksForMe } from '../src/features/approvals/approvals.js'

const me = { id: 'me' }

describe('what waits for my decision', () => {
  it('tasks: only where I am the reviewer, never my own work', () => {
    const tasks = [
      { id: 1, reviewer: { id: 'me' }, assignee: { id: 'a' } },
      { id: 2, reviewer: { id: 'x' }, assignee: { id: 'a' } },
      { id: 3, reviewer: { id: 'me' }, assignee: { id: 'me' } },
    ]
    assert.deepEqual(tasksForMe(tasks, me).map((t) => t.id), [1])
  })

  it('leave: not my own request', () => {
    assert.deepEqual(leaveForMe([{ id: 1, worker_id: 'w-me' }, { id: 2, worker_id: 'w2' }], 'w-me').map((r) => r.id), [2])
  })

  it('role changes: my step or an open one, never one I asked for', () => {
    const change = (id, over, step) => ({ id, status: 'pending', requested_by: 'x', steps: [{ status: 'active', approver_user_ids: [], ...step }], ...over })
    const changes = [
      change(1, {}, { approver_user_ids: ['me'] }),
      change(2, {}, { approver_user_ids: ['other'] }),
      change(3, {}, { open_to_pool: true }),
      change(4, { requested_by: 'me' }, { open_to_pool: true }),
    ]
    assert.deepEqual(roleChangesForMe(changes, me, true).map((c) => c.id), [1, 3])
    assert.deepEqual(roleChangesForMe(changes, me, false), [])
  })

  it('expenses: not one I recorded, unless client admin', () => {
    const list = [{ id: 1, created_by: 'me' }, { id: 2, created_by: 'x' }]
    assert.deepEqual(expensesForMe(list, me, false).map((e) => e.id), [2])
    assert.equal(expensesForMe(list, me, true).length, 2)
  })
})
