import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import {
  SUBJECTS,
  TASK_SUBJECTS,
  historyOriginTag,
  historyRecordPath,
} from '../src/features/sales/utils.js'

const member = (...permissions) => ({ user_type: 'employee', permissions, roles: [] })

describe('customer and sales activity subjects', () => {
  it('maps commercial.client to revenue.client for delivery tasks', () => {
    assert.equal(SUBJECTS.client, 'commercial.client')
    assert.equal(TASK_SUBJECTS[SUBJECTS.client], 'revenue.client')
  })

  it('builds links and labels for items logged on another record', () => {
    assert.equal(
      historyOriginTag({ type: 'commercial.lead', id: 'l1', label: 'Priya Nair' }, SUBJECTS.lead, 'l1'),
      null
    )
    assert.deepEqual(
      historyOriginTag({ type: 'commercial.lead', id: 'l1', label: 'Priya Nair' }, SUBJECTS.client, 'c1'),
      { text: 'On lead · Priya Nair', to: '/leads/l1' }
    )
    assert.deepEqual(
      historyOriginTag({ type: 'commercial.opportunity', id: 'o1', label: 'Nile Cloud' }, SUBJECTS.lead, 'l1'),
      { text: 'On opportunity · Nile Cloud', to: '/opportunities/o1' }
    )
    assert.deepEqual(
      historyOriginTag({ type: 'commercial.contract', id: 'ct1', label: 'CT-2026-099' }, SUBJECTS.client, 'c1'),
      { text: 'On contract · CT-2026-099', to: '/contracts/ct1' }
    )
    assert.deepEqual(
      historyOriginTag({ type: 'client', id: 'c1', label: 'Nile Works' }, SUBJECTS.opportunity, 'o1'),
      { text: 'On customer · Nile Works', to: '/customers/c1' }
    )
    assert.equal(
      historyOriginTag({ type: 'client', id: 'c1', label: 'Nile Works' }, SUBJECTS.client, 'c1'),
      null
    )
    assert.equal(historyRecordPath('commercial.unknown', 'x'), null)
  })

  it('gates customer history reading and logging on activity permissions', () => {
    assert.equal(hasAccess(member('revenue.client.read'), ACCESS.activities), false)
    assert.equal(hasAccess(member('revenue.activity.read'), ACCESS.activities), true)
    assert.equal(hasAccess(member('revenue.activity.read'), ACCESS.logActivities), false)
    assert.equal(hasAccess(member('revenue.activity.write'), ACCESS.logActivities), true)
  })
})
