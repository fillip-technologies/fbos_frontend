import { describe, it } from 'node:test'
import assert from 'node:assert'

import { buildWorkerUpdateBody, identitySyncBadge, workerDisplayName, workerToEditForm } from '../src/features/people/utils.js'

describe('workerDisplayName', () => {
  it('prefers worker.name and joins first and last name without trailing space when last_name is empty', () => {
    assert.equal(workerDisplayName({ name: 'Cher', first_name: 'Cher', last_name: '' }), 'Cher')
    assert.equal(workerDisplayName({ first_name: 'Cher', last_name: '' }), 'Cher')
    assert.equal(workerDisplayName({ first_name: 'Cher', last_name: null }), 'Cher')
    assert.equal(workerDisplayName({ first_name: 'Asha', last_name: 'Rao' }), 'Asha Rao')
  })
})

describe('buildWorkerUpdateBody', () => {
  it('allows updating other fields when last_name is missing', () => {
    const worker = {
      first_name: 'Cher',
      last_name: '',
      work_email: 'cher@company.com',
      phone: '',
      employment_type: 'full_time',
      date_of_joining: '2024-01-01',
    }
    const form = { ...workerToEditForm(worker), phone: '+919876543210' }
    assert.deepStrictEqual(buildWorkerUpdateBody(worker, form), { phone: '+919876543210' })
  })

  it('sends empty string rather than null when clearing last_name, worker_code, or attendance_code, and null for optional fields', () => {
    const worker = {
      first_name: 'Asha',
      last_name: 'Rao',
      work_email: 'asha@company.com',
      phone: '999',
      worker_code: 'EMP-1',
      attendance_code: '12',
      employment_type: 'full_time',
      date_of_joining: '2024-01-01',
    }
    const form = { ...workerToEditForm(worker), last_name: '   ', worker_code: '  ', attendance_code: '', phone: '' }
    assert.deepStrictEqual(buildWorkerUpdateBody(worker, form), {
      last_name: '',
      worker_code: '',
      attendance_code: '',
      phone: null,
    })
  })

  it('sends unit_id and manager_id null when cleared, and optional completion flags when confirmed', () => {
    const worker = {
      first_name: 'Asha',
      last_name: 'Rao',
      work_email: 'asha@company.com',
      unit_id: 'u-1',
      manager_id: 'm-1',
      employment_type: 'full_time',
      date_of_joining: '2024-01-01',
      joining_date_needs_check: true,
      needs_completion: true,
    }
    const form = { ...workerToEditForm(worker), unit_id: '', manager_id: '' }
    assert.deepStrictEqual(
      buildWorkerUpdateBody(worker, form, { confirmJoiningDate: true, markComplete: true }),
      {
        unit_id: null,
        manager_id: null,
        joining_date_needs_check: false,
        needs_completion: false,
      },
    )
  })
})

describe('identitySyncBadge', () => {
  it('maps backend sync states to user-facing status badges without service names', () => {
    assert.deepStrictEqual(identitySyncBadge('pending'), { status: 'pending', label: 'Update waiting' })
    assert.deepStrictEqual(identitySyncBadge('failed'), { status: 'failed', label: 'Not accepted' })
    assert.deepStrictEqual(identitySyncBadge('drift'), { status: 'amber', label: 'Differs' })
    assert.equal(identitySyncBadge('in_sync'), null)
    assert.equal(identitySyncBadge('not_linked'), null)
  })
})
