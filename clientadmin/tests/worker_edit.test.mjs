import { describe, it } from 'node:test'
import assert from 'node:assert'

import { buildWorkerUpdateBody, workerDisplayName, workerToEditForm } from '../src/features/people/utils.js'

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

  it('sends empty string rather than null when clearing last_name or worker_code, and null for optional fields', () => {
    const worker = {
      first_name: 'Asha',
      last_name: 'Rao',
      work_email: 'asha@company.com',
      phone: '999',
      worker_code: 'EMP-1',
      employment_type: 'full_time',
      date_of_joining: '2024-01-01',
    }
    const form = { ...workerToEditForm(worker), last_name: '   ', worker_code: '  ', phone: '' }
    assert.deepStrictEqual(buildWorkerUpdateBody(worker, form), {
      last_name: '',
      worker_code: '',
      phone: null,
    })
  })
})
