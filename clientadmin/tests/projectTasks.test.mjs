// Project task query and link rules: matching TaskDetail's `work_unit_id` link and showing
// project tasks across all stages/statuses by default.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  FINISHED_TASK_STATUSES,
  OPEN_TASK_STATUSES,
  departmentUnitParams,
  isFinishedTaskStatus,
  projectTasksPath,
  projectTasksQuery,
} from '../src/features/delivery/projectTasks.js'

const PROJECT_ID = 'f8542e26-02ac-46e3-9bfb-8becad465423'

describe('projectTasksQuery', () => {
  it('asks for a page by number with its size', () => {
    assert.deepStrictEqual(projectTasksQuery(PROJECT_ID, { limit: 50, page: 3 }), {
      limit: 50,
      work_unit_id: PROJECT_ID,
      page: 3,
    })
  })

  it('filters by work_unit_id and shows tasks at any stage/status by default', () => {
    const query = projectTasksQuery(PROJECT_ID)
    assert.deepStrictEqual(query, {
      limit: 100,
      work_unit_id: PROJECT_ID,
    })
    assert.strictEqual('status' in query, false)
    assert.strictEqual('subject_type' in query, false)
    assert.strictEqual('subject_id' in query, false)
  })

  it('restricts statuses when openOnly is requested and forwards workstreams/cursor options', () => {
    const query = projectTasksQuery(PROJECT_ID, {
      openOnly: true,
      includeWorkstreams: true,
      cursor: 'next-page',
    })
    assert.deepStrictEqual(query, {
      limit: 100,
      work_unit_id: PROJECT_ID,
      include_workstreams: true,
      cursor: 'next-page',
      status: OPEN_TASK_STATUSES,
    })
  })

  it('omits work_unit_id when missing without throwing', () => {
    assert.deepStrictEqual(projectTasksQuery(null), { limit: 100 })
    assert.deepStrictEqual(projectTasksQuery(undefined, { openOnly: true }), {
      limit: 100,
      status: OPEN_TASK_STATUSES,
    })
  })
})

describe('projectTasksPath', () => {
  it('links tasks of any stage or status back to the project Tasks tab', () => {
    for (const status of [...OPEN_TASK_STATUSES, ...FINISHED_TASK_STATUSES]) {
      assert.strictEqual(projectTasksPath(PROJECT_ID, status), `/projects/${PROJECT_ID}?tab=tasks`)
    }
    assert.strictEqual(projectTasksPath(PROJECT_ID), `/projects/${PROJECT_ID}?tab=tasks`)
    assert.strictEqual(isFinishedTaskStatus('done'), true)
    assert.strictEqual(isFinishedTaskStatus('cancelled'), true)
    assert.strictEqual(isFinishedTaskStatus('open'), false)
  })

  it('returns null when the task does not belong to a project', () => {
    assert.strictEqual(projectTasksPath(null), null)
    assert.strictEqual(projectTasksPath(''), null)
  })
})

describe('departmentUnitParams', () => {
  it('requests sub-units for the department toggle unless an explicit team filter overrides it', () => {
    assert.deepStrictEqual(departmentUnitParams({ owning_unit_id: '' }, 'dept-1'), {
      owning_unit_id: 'dept-1',
      include_sub_units: true,
    })
    assert.deepStrictEqual(departmentUnitParams({ owning_unit_id: 'team-2' }, 'dept-1'), {
      owning_unit_id: 'team-2',
    })
    assert.deepStrictEqual(departmentUnitParams({ owning_unit_id: '' }, ''), {
      owning_unit_id: '',
    })
  })
})
