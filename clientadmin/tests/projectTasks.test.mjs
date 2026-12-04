// Project task query and link rules: matching TaskDetail's `work_unit_id` link and revealing
// finished tasks when opening a project from a done or cancelled task.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  FINISHED_TASK_STATUSES,
  OPEN_TASK_STATUSES,
  isFinishedTaskStatus,
  projectTasksPath,
  projectTasksQuery,
} from '../src/features/delivery/projectTasks.js'

const PROJECT_ID = 'f8542e26-02ac-46e3-9bfb-8becad465423'

describe('projectTasksQuery', () => {
  it('filters by work_unit_id rather than subject_type/subject_id', () => {
    const query = projectTasksQuery(PROJECT_ID, { showFinished: false })
    assert.strictEqual(query.work_unit_id, PROJECT_ID)
    assert.strictEqual('subject_type' in query, false)
    assert.strictEqual('subject_id' in query, false)
    assert.deepStrictEqual(query.status, OPEN_TASK_STATUSES)
    assert.strictEqual(query.limit, 100)
  })

  it('omits status when finished tasks are included and forwards cursor pagination', () => {
    const query = projectTasksQuery(PROJECT_ID, { showFinished: true, cursor: 'next-page' })
    assert.deepStrictEqual(query, {
      limit: 100,
      work_unit_id: PROJECT_ID,
      cursor: 'next-page',
    })
  })

  it('omits work_unit_id when missing without throwing', () => {
    assert.deepStrictEqual(projectTasksQuery(null), { limit: 100 })
    assert.deepStrictEqual(projectTasksQuery(undefined, { showFinished: false }), {
      limit: 100,
      status: OPEN_TASK_STATUSES,
    })
  })
})

describe('projectTasksPath', () => {
  it('links open tasks directly to the project Tasks tab', () => {
    for (const status of OPEN_TASK_STATUSES) {
      assert.strictEqual(projectTasksPath(PROJECT_ID, status), `/projects/${PROJECT_ID}?tab=tasks`)
    }
    assert.strictEqual(projectTasksPath(PROJECT_ID), `/projects/${PROJECT_ID}?tab=tasks`)
  })

  it('reveals finished tasks when navigated from a done or cancelled task', () => {
    for (const status of FINISHED_TASK_STATUSES) {
      assert.strictEqual(isFinishedTaskStatus(status), true)
      assert.strictEqual(projectTasksPath(PROJECT_ID, status), `/projects/${PROJECT_ID}?tab=tasks&finished=1`)
    }
  })

  it('returns null when the task does not belong to a project', () => {
    assert.strictEqual(projectTasksPath(null, 'open'), null)
    assert.strictEqual(projectTasksPath('', 'done'), null)
  })
})
