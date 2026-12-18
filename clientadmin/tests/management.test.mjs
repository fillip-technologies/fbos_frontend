// Management pages: who sees which page, and the words and numbers they show.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import {
  RELATED_TYPE_LABELS,
  byStart,
  combineLocalDateTime,
  covering,
  hours,
  isReadonlyRelatedType,
  money,
  percent,
  relatedRecordPath,
  repeatRuleFromPreset,
  splitIsoLocal,
  submitScheduleMeeting,
  thisMonth,
  visibleRelatedTypes,
} from '../src/features/management/utils.js'

const member = (...permissions) => ({ user_type: 'employee', permissions, roles: [] })

describe('management access rules', () => {
  it('shows the scorecard only with the result and period reads', () => {
    assert.equal(hasAccess(member('management.result.read', 'management.period.read'), ACCESS.scorecard), true)
    assert.equal(hasAccess(member('management.period.read'), ACCESS.scorecard), false)
  })
  it('lets either planning read open Planning', () => {
    assert.equal(hasAccess(member('management.goal.read'), ACCESS.planning), true)
    assert.equal(hasAccess(member('management.fiscal_year.read'), ACCESS.planning), true)
    assert.equal(hasAccess(member('management.budget.read'), ACCESS.planning), false)
  })
  it('separates meeting read, write, and manage permissions', () => {
    assert.equal(hasAccess(member('management.meeting.read'), ACCESS.meetings), true)
    assert.equal(hasAccess(member('management.meeting.read'), ACCESS.meetingsWrite), false)
    assert.equal(hasAccess(member('management.meeting.write'), ACCESS.meetingsWrite), true)
    assert.equal(hasAccess(member('management.meeting.manage'), ACCESS.meetings), true)
    assert.equal(hasAccess(member('management.meeting.manage'), ACCESS.manageMeetings), true)
    assert.equal(hasAccess(member('management.meeting.write'), ACCESS.manageMeetings), false)
  })
  it('keeps managing budgets apart from reading them', () => {
    const reader = member('management.budget.read')
    assert.equal(hasAccess(reader, ACCESS.budgets), true)
    assert.equal(hasAccess(reader, ACCESS.manageBudgets), false)
  })
  it('lets a client admin through every rule', () => {
    const admin = { user_type: 'client_admin', permissions: [] }
    for (const rule of [ACCESS.scorecard, ACCESS.planning, ACCESS.budgets, ACCESS.capacity, ACCESS.checkIn]) {
      assert.equal(hasAccess(admin, rule), true)
    }
  })
})

describe('management formatting', () => {
  it('shows minutes as hours', () => {
    assert.equal(hours(480), '8 h')
    assert.equal(hours(90), '1.5 h')
    assert.equal(hours(null), '—')
  })
  it('does not turn "not known" into zero', () => {
    assert.equal(percent(null), '—')
    assert.equal(percent(12.34), '12.3%')
    assert.equal(money(undefined, 'INR'), '—')
  })
  it('spans the whole month', () => {
    assert.deepEqual(thisMonth(new Date(2026, 1, 10)), { from: '2026-02-01', to: '2026-02-28' })
  })
})

describe('years and periods', () => {
  const q1 = { id: 'q1', period_type: 'quarter', start_date: '2026-04-01', end_date: '2026-06-30' }
  const apr = { id: 'apr', period_type: 'month', start_date: '2026-04-01', end_date: '2026-04-30' }
  const q2 = { id: 'q2', period_type: 'quarter', start_date: '2026-07-01', end_date: '2026-09-30' }

  it('orders by date, a quarter before its first month', () => {
    assert.deepEqual(byStart([q2, apr, q1]).map((p) => p.id), ['q1', 'apr', 'q2'])
  })
  it('opens on what covers today, else the latest', () => {
    assert.equal(covering([q1, q2], '2026-08-15').id, 'q2')
    assert.equal(covering([q1, q2], '2027-01-01').id, 'q2')
    assert.equal(covering([], '2026-08-15'), null)
  })
})

describe('meeting helpers', () => {
  it('round-trips local date and time through ISO timestamps', () => {
    const iso = combineLocalDateTime('2026-12-15', '14:30')
    assert.ok(iso && iso.endsWith('Z'))
    assert.deepEqual(splitIsoLocal(iso), { date: '2026-12-15', time: '14:30' })
    assert.equal(combineLocalDateTime('', '14:30'), null)
  })

  it('builds repeat rule presets', () => {
    assert.equal(repeatRuleFromPreset('none'), null)
    assert.deepEqual(repeatRuleFromPreset('weekly'), { frequency: 'weekly', interval: 1 })
    assert.deepEqual(repeatRuleFromPreset('biweekly', '2027-03-31'), { frequency: 'weekly', interval: 2, ends_on: '2027-03-31' })
    assert.deepEqual(repeatRuleFromPreset('monthly'), { frequency: 'monthly', interval: 1 })
  })

  it('resolves linked record routes and labels for sales records', () => {
    assert.equal(relatedRecordPath('revenue.client', 'c1'), '/customers/c1')
    assert.equal(relatedRecordPath('revenue.lead', 'l1'), '/leads/l1')
    assert.equal(relatedRecordPath('revenue.opportunity', 'o1'), '/opportunities/o1')
    assert.equal(relatedRecordPath('revenue.contract', 'ct1'), '/contracts/ct1')
    assert.equal(relatedRecordPath('delivery.work_unit', 'p1'), '/projects/p1')
    assert.equal(relatedRecordPath('management.goal', 'g1'), '/planning')
    assert.equal(relatedRecordPath('management.initiative', 'i1'), '/initiatives')
    assert.equal(relatedRecordPath('management.committee', 'cm1'), '/committees/cm1')
    assert.equal(relatedRecordPath('unknown.type', 'x1'), null)
    assert.equal(RELATED_TYPE_LABELS['revenue.lead'], 'Lead')
    assert.equal(RELATED_TYPE_LABELS['revenue.opportunity'], 'Opportunity')
    assert.equal(RELATED_TYPE_LABELS['revenue.contract'], 'Contract')
    assert.equal(RELATED_TYPE_LABELS['management.committee'], 'Committee')
  })

  it('offers sales record types only when prefilled', () => {
    assert.deepEqual(
      visibleRelatedTypes().map(([k]) => k),
      ['revenue.client', 'delivery.work_unit', 'management.goal', 'management.initiative', 'management.committee']
    )
    assert.ok(visibleRelatedTypes('revenue.lead', 'revenue.lead').some(([k]) => k === 'revenue.lead'))
    assert.ok(visibleRelatedTypes('', 'revenue.opportunity').some(([k]) => k === 'revenue.opportunity'))
  })

  it('marks sales lead, opportunity, and contract links read-only in meeting dialogs', () => {
    for (const t of ['revenue.lead', 'revenue.opportunity', 'revenue.contract']) {
      assert.equal(isReadonlyRelatedType(t), true)
    }
    for (const t of ['revenue.client', 'delivery.work_unit', 'management.goal', 'management.initiative', '']) {
      assert.equal(isReadonlyRelatedType(t), false)
    }
  })

  it('stops submit event propagation and prevents default on invalid and valid submissions', async () => {
    const baseForm = {
      title: 'QBR with Nile',
      kind: 'client',
      date: '2026-12-15',
      startTime: '10:00',
      endTime: '11:00',
      location: '',
      meetingLink: '',
      chairUserId: 'u1',
      minuteTakerUserId: '',
      clientId: 'c1',
      relatedType: 'revenue.client',
      relatedId: 'c1',
      purpose: '',
      internalUserIds: ['u2'],
      guests: [{ external_name: 'Priya', external_email: 'priya@nile.test', external_company: 'Nile' }],
      agenda: [{ title: 'Roadmap', presenter_user_id: 'u1', duration_minutes: '20', standing: false }],
      repeatPreset: 'none',
      endsOn: '',
    }

    const mkEvent = () => {
      const log = { prevented: false, stopped: false }
      return {
        log,
        preventDefault() { log.prevented = true },
        stopPropagation() { log.stopped = true },
      }
    }

    const badEvent = mkEvent()
    let badError = null
    let savingToggle = []
    const badRes = await submitScheduleMeeting(badEvent, {
      form: { ...baseForm, endTime: '09:00' },
      orgId: 'org1',
      createMeeting: async () => { throw new Error('should not call') },
      updateMeeting: async () => { throw new Error('should not call') },
      onSaved: () => { throw new Error('should not save') },
      onError: (err) => { badError = err },
      setSaving: (v) => savingToggle.push(v),
    })
    assert.equal(badRes, null)
    assert.equal(badEvent.log.prevented, true)
    assert.equal(badEvent.log.stopped, true)
    assert.deepEqual(badError, { message: 'End time must be after start time.' })
    assert.deepEqual(savingToggle, [])

    const okEvent = mkEvent()
    const createdArgs = []
    const saved = []
    savingToggle = []
    const createdMeeting = { id: 'm1', title: 'QBR with Nile', starts_at: '2026-12-15T10:00:00Z' }
    const okRes = await submitScheduleMeeting(okEvent, {
      form: baseForm,
      orgId: 'org1',
      createMeeting: async (orgId, body) => {
        createdArgs.push({ orgId, body })
        return createdMeeting
      },
      updateMeeting: async () => { throw new Error('should not update') },
      onSaved: (m) => saved.push(m),
      onError: () => {},
      setSaving: (v) => savingToggle.push(v),
    })
    assert.equal(okEvent.log.prevented, true)
    assert.equal(okEvent.log.stopped, true)
    assert.deepEqual(savingToggle, [true, false])
    assert.equal(okRes, createdMeeting)
    assert.deepEqual(saved, [createdMeeting])
    assert.equal(createdArgs[0].orgId, 'org1')
    assert.equal(createdArgs[0].body.client_id, 'c1')
    assert.equal(createdArgs[0].body.related_type, 'revenue.client')
    assert.deepEqual(createdArgs[0].body.attendees, [
      { user_id: 'u2' },
      { user_id: 'u1' },
      { external_name: 'Priya', external_email: 'priya@nile.test', external_company: 'Nile' },
    ])
  })
})
