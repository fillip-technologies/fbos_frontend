import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, repeatPlan, repeatPlanEnd, repeatTitle } from '../src/features/delivery/repeatRules.js'

describe('the plan of a repeating task', () => {
  it('fills the title like delivery does', () => {
    assert.equal(repeatTitle('SMM · {month_name} {year}', '2027-01-01'), 'SMM · January 2027')
    assert.equal(repeatTitle('Report {date} ({month})', '2027-02-05'), 'Report 2027-02-05 (02)')
    assert.equal(repeatTitle('Weekly call', '2027-02-05'), 'Weekly call · 2027-02-05')
  })

  it('adds days without the time zone moving the day', () => {
    assert.equal(addDays('2027-01-30', 5), '2027-02-04')
    assert.equal(addDays('2027-12-31', 0), '2027-12-31')
    assert.equal(addDays('bad', 1), null)
  })

  it('makes one row per preview date with its due day and steps', () => {
    const rows = repeatPlan(
      [
        { local_date: '2027-01-01', scheduled_at: '2027-01-01T03:30:00Z' },
        { local_date: '2027-02-02', scheduled_at: '2027-02-02T03:30:00Z', moved_from: '2027-02-01' },
      ],
      { title: 'SMM · {month_name}', dueInDays: '5', steps: 3 }
    )
    assert.deepEqual(rows, [
      { n: 1, day: '2027-01-01', movedFrom: null, title: 'SMM · January', dueOn: '2027-01-06', steps: 3 },
      { n: 2, day: '2027-02-02', movedFrom: '2027-02-01', title: 'SMM · February', dueOn: '2027-02-07', steps: 3 },
    ])
  })

  it('has no due day when none is set, and skips dates it cannot read', () => {
    const rows = repeatPlan([{ scheduled_at: '2027-03-01T00:00:00Z' }, {}], { title: 'X', dueInDays: '' })
    assert.equal(rows.length, 1)
    assert.equal(rows[0].dueOn, null)
    assert.deepEqual(repeatPlan(null), [])
  })

  it('says how long the series runs', () => {
    assert.equal(repeatPlanEnd({ endsType: 'never' }, 6), 'Shows the next 6. Goes on until you stop it.')
    assert.equal(repeatPlanEnd({ endsType: 'count', count: 12 }, 6), 'Shows the next 6. Stops after 12 tasks.')
    assert.equal(repeatPlanEnd({ endsType: 'date', endsOn: '2027-12-31' }, 0), 'Stops on 31 Dec 2027.')
    assert.equal(repeatPlanEnd({ kind: 'custom_dates', customDates: ['2027-01-01'] }, 1), 'Shows the next 1. 1 task in all, on the dates picked.')
    assert.match(repeatPlanEnd({ mode: 'after_done' }, 6), /only once the last is done/)
  })
})
