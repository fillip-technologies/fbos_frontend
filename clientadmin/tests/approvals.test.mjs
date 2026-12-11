import { describe, it } from 'node:test'
import assert from 'node:assert'

import { claimsForMe, groupInboxRows, inboxSectionKey, requestsForMe, expensesForMe, leaveForMe, roleChangesForMe, tasksForMe, unavailableInboxSources } from '../src/features/approvals/approvals.js'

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

describe('staff claims', () => {
  it('only submitted ones, never my own', () => {
    const claims = [
      { id: 1, status: 'submitted', worker_id: 'w2' },
      { id: 2, status: 'submitted', worker_id: 'w-me' },
      { id: 3, status: 'approved', worker_id: 'w2' },
    ]
    assert.deepEqual(claimsForMe(claims, 'w-me').map((c) => c.id), [1])
  })
})

describe('requests kept by control', () => {
  it('only where I am pending on the active step, never my own asking', () => {
    const request = (id, by, assignee, stepStatus = 'active', status = 'pending') => ({
      id, requested_by: { id: by }, steps: [{ status: stepStatus, assignees: [{ user: { id: assignee }, status }] }],
    })
    const list = [request(1, 'x', 'me'), request(2, 'x', 'other'), request(3, 'me', 'me'), request(4, 'x', 'me', 'pending'), request(5, 'x', 'me', 'active', 'approved')]
    assert.deepEqual(requestsForMe(list, me).map((r) => r.id), [1])
  })
})

describe('gateway inbox grouping', () => {
  it('routes inbox rows by kind into the unified dashboard sections', () => {
    const grouped = groupInboxRows([
      { id: '1', kind: 'revenue.quotation' },
      { id: '2', kind: 'people.leave_request' },
      { id: '3', kind: 'finance.expense' },
      { id: '4', kind: 'delivery.task' },
      { id: '5', kind: 'management.budget' },
      { id: '6', kind: 'management.kpi_target' },
      { id: '7', kind: 'people.role_change' },
      { id: '8', kind: 'delivery.workflow_step' },
      { id: '9', kind: 'revenue.ad_campaign' },
    ])
    assert.equal(inboxSectionKey({ kind: 'revenue.quotation' }), 'quotations')
    assert.equal(inboxSectionKey({ kind: 'revenue.ad_campaign' }), 'campaigns')
    assert.equal(grouped.quotations.length, 1)
    assert.equal(grouped.campaigns.length, 1)
    assert.equal(grouped.leave.length, 1)
    assert.equal(grouped.expenses.length, 1)
    assert.equal(grouped.tasks.length, 1)
    assert.equal(grouped.budgets.length, 1)
    assert.equal(grouped.targets.length, 1)
    assert.equal(grouped.roles.length, 1)
    assert.equal(grouped.steps.length, 1)
    assert.deepEqual(unavailableInboxSources({ approvals: 'ok', task_reviews: 'unavailable', role_changes: 'no_access' }), ['task reviews'])
  })
})
