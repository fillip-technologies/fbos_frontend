import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import {
  SUBJECTS,
  TASK_SUBJECTS,
  applyPickedMeeting,
  historyOriginTag,
  historyRecordPath,
  isoToLocalInput,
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

  it('gates customer history reading and logging on activity permissions, and lead links on lead read', () => {
    assert.equal(hasAccess(member('revenue.client.read'), ACCESS.activities), false)
    assert.equal(hasAccess(member('revenue.activity.read'), ACCESS.activities), true)
    assert.equal(hasAccess(member('revenue.activity.read'), ACCESS.logActivities), false)
    assert.equal(hasAccess(member('revenue.activity.write'), ACCESS.logActivities), true)
    assert.equal(hasAccess(member('revenue.opportunity.read'), ACCESS.leads), false)
    assert.equal(hasAccess(member('revenue.opportunity.read', 'revenue.lead.read'), ACCESS.leads), true)
  })

  it('prefills meeting_id, occurred_at, and empty summary from a picked meeting', () => {
    const meeting = { id: 'm1', title: 'Discovery QBR', starts_at: '2026-12-15T10:30:00Z' }
    const expectedWhen = isoToLocalInput(meeting.starts_at)
    assert.equal(expectedWhen.length, 16)

    const filled = applyPickedMeeting({ occurred_at: '2026-12-01T09:00', summary: '', meeting_id: '' }, meeting)
    assert.deepEqual(filled, { occurred_at: expectedWhen, summary: 'Discovery QBR', meeting_id: 'm1' })

    const keptNotes = applyPickedMeeting({ occurred_at: '2026-12-01T09:00', summary: 'Custom notes', meeting_id: '' }, meeting)
    assert.deepEqual(keptNotes, { occurred_at: expectedWhen, summary: 'Custom notes', meeting_id: 'm1' })

    const cleared = applyPickedMeeting(filled, null)
    assert.deepEqual(cleared, { occurred_at: expectedWhen, summary: 'Discovery QBR', meeting_id: '' })
  })
})
