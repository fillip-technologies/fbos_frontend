import { describe, it } from 'node:test'
import assert from 'node:assert'

import { accountantAssignment, accountantAssignments, accountantInvite, accountantRole, sameEmail } from '../src/features/money/accountantAccess.js'

describe('accountant access', () => {
  it('finds the accountant role by its code', () => {
    assert.equal(accountantRole([{ id: '1', code: 'admin' }, { id: '2', code: 'accountant' }]).id, '2')
    assert.equal(accountantRole([]), null)
    assert.equal(accountantRole(undefined), null)
  })

  it('removes only accountant assignments given by hand', () => {
    const rows = [
      { id: 'a', role: { id: 'acc' } },
      { id: 'b', role: { id: 'acc' }, source: 'people' },
      { id: 'c', role: { id: 'member' } },
    ]
    const { removable, fromJob } = accountantAssignments(rows, 'acc')
    assert.deepEqual(removable.map((a) => a.id), ['a'])
    assert.deepEqual(fromJob.map((a) => a.id), ['b'])
  })

  it('invites an outside accountant as a contractor and staff as an employee', () => {
    const form = { name: ' Asha ', email: ' asha@example.com ', onPayroll: false }
    assert.deepEqual(accountantInvite(form, 'acc', '2026-12-23'), {
      name: 'Asha', email: 'asha@example.com', user_type: 'contractor', role_assignments: [{ role_id: 'acc' }],
    })
    const staff = accountantInvite({ ...form, onPayroll: true }, 'acc', '2026-12-23')
    assert.equal(staff.user_type, 'employee')
    assert.equal(staff.date_of_joining, '2026-12-23')
  })

  it('ends access only when a date is given', () => {
    assert.equal(accountantAssignment('u', 'acc', '').valid_to, undefined)
    assert.ok(accountantAssignment('u', 'acc', '2027-03-31').valid_to.startsWith('2027-03-31'))
  })

  it('matches an existing person by their whole email', () => {
    const users = [{ id: '1', email: 'asha@example.com.au' }, { id: '2', email: 'Asha@Example.com' }]
    assert.equal(sameEmail(users, 'asha@example.com ').id, '2')
    assert.equal(sameEmail(users, 'sha@example.com'), null)
  })
})
