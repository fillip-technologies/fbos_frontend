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
  money,
  percent,
  relatedRecordPath,
  repeatRuleFromPreset,
  splitIsoLocal,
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
    assert.equal(relatedRecordPath('unknown.type', 'x1'), null)
    assert.equal(RELATED_TYPE_LABELS['revenue.lead'], 'Lead')
    assert.equal(RELATED_TYPE_LABELS['revenue.opportunity'], 'Opportunity')
    assert.equal(RELATED_TYPE_LABELS['revenue.contract'], 'Contract')
  })

  it('offers sales record types only when prefilled', () => {
    assert.deepEqual(
      visibleRelatedTypes().map(([k]) => k),
      ['revenue.client', 'delivery.work_unit', 'management.goal', 'management.initiative']
    )
    assert.ok(visibleRelatedTypes('revenue.lead', 'revenue.lead').some(([k]) => k === 'revenue.lead'))
    assert.ok(visibleRelatedTypes('', 'revenue.opportunity').some(([k]) => k === 'revenue.opportunity'))
  })
})
