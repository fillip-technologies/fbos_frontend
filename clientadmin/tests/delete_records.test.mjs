import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import { canSubmitDelete, requiresNameConfirmation } from '../src/shared/utils/deleteRecord.js'

describe('ACCESS.deleteRecords', () => {
  it('allows only client_admin and denies employees even with every permission', () => {
    const admin = { user_type: 'client_admin', permissions: [] }
    const employee = {
      user_type: 'employee',
      permissions: ['delivery.task.write', 'delivery.work_unit.write', 'revenue.client.write', 'revenue.lead.write'],
    }
    assert.equal(hasAccess(admin, ACCESS.deleteRecords), true)
    assert.equal(hasAccess(employee, ACCESS.deleteRecords), false)
    assert.equal(hasAccess(null, ACCESS.deleteRecords), false)
  })
})

describe('deleteRecord helpers', () => {
  it('requires typed name confirmation only for projects and customers', () => {
    assert.equal(requiresNameConfirmation('work_unit'), true)
    assert.equal(requiresNameConfirmation('client'), true)
    assert.equal(requiresNameConfirmation('task'), false)
    assert.equal(requiresNameConfirmation('lead'), false)
    assert.equal(requiresNameConfirmation('task_template'), false)
    assert.equal(requiresNameConfirmation('work_template'), false)
  })

  it('blocks submission when loading, errored, busy, or impact has blockers', () => {
    const cleanTask = { subject_type: 'task', name: 'Call client', can_delete: true, blockers: [] }
    assert.equal(canSubmitDelete({ loading: true, loadError: null, impact: cleanTask, typedName: '', busy: false }), false)
    assert.equal(canSubmitDelete({ loading: false, loadError: new Error('fail'), impact: cleanTask, typedName: '', busy: false }), false)
    assert.equal(canSubmitDelete({ loading: false, loadError: null, impact: cleanTask, typedName: '', busy: true }), false)
    assert.equal(canSubmitDelete({ loading: false, loadError: null, impact: cleanTask, typedName: '', busy: false }), true)

    const blocked = { subject_type: 'client', name: 'Acme', can_delete: false, blockers: [{ code: 'HAS_INVOICES', message: 'No', count: 1 }] }
    assert.equal(canSubmitDelete({ loading: false, loadError: null, impact: blocked, typedName: 'Acme', busy: false }), false)
  })

  it('requires exact trimmed record name match for work_unit and client', () => {
    const project = { subject_type: 'work_unit', name: 'Acme Launch', can_delete: true, blockers: [] }
    assert.equal(canSubmitDelete({ loading: false, loadError: null, impact: project, typedName: '', busy: false }), false)
    assert.equal(canSubmitDelete({ loading: false, loadError: null, impact: project, typedName: 'Acme', busy: false }), false)
    assert.equal(canSubmitDelete({ loading: false, loadError: null, impact: project, typedName: '  Acme Launch  ', busy: false }), true)
  })
})
