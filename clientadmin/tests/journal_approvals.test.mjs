import { describe, it } from 'node:test'
import assert from 'node:assert'

import { decisionRights, entryTitle, isDayShut } from '../src/features/finance/ledger.js'

describe('journal approvals', () => {
  const waiting = { status: 'pending', created_by: 'maker' }

  it('lets another approver approve or reject', () => {
    assert.deepEqual(decisionRights(waiting, 'boss', true), { approve: true, reject: true, own: false })
  })

  it('never lets the maker approve, though they may reject', () => {
    assert.deepEqual(decisionRights(waiting, 'maker', true), { approve: false, reject: true, own: true })
  })

  it('offers nothing without the permission or once decided', () => {
    const nothing = { approve: false, reject: false, own: false }
    assert.deepEqual(decisionRights(waiting, 'boss', false), nothing)
    assert.deepEqual(decisionRights({ ...waiting, status: 'posted' }, 'boss', true), nothing)
  })

  it('knows when the day is locked or closed', () => {
    assert.ok(isDayShut('BOOKS_LOCKED'))
    assert.ok(isDayShut('PERIOD_CLOSED'))
    assert.ok(!isDayShut('SELF_APPROVAL_NOT_ALLOWED'))
  })

  it('names an entry that has no number', () => {
    assert.equal(entryTitle({ entry_no: 'JV/2026-27/00001', status: 'posted' }), 'JV/2026-27/00001')
    assert.equal(entryTitle(waiting), 'Entry waiting for approval')
    assert.equal(entryTitle({ status: 'rejected' }), 'Rejected entry')
  })
})
