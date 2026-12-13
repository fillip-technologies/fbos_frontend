import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  lastClosedPeriod,
  openPeriod,
  periodLine,
  periodMonth,
  periodMonthRange,
  profitByMonth,
  profitGaps,
  monthWork,
  ruleProgress,
  spendByMonth,
} from '../src/features/delivery/periods.js'

const december = {
  id: 'd', status: 'open', label: 'December 2026',
  tasks: { total: 10, done: 8, cancelled: 0, open: 2, missed: 0, carried_over: 2 },
}
const november = {
  id: 'n', status: 'closed', label: 'November 2026',
  tasks: { total: 13, done: 9, cancelled: 1, open: 0, missed: 3, carried_over: 0 },
}

describe('months of ongoing work', () => {
  it('finds the open month and the last one that is over', () => {
    assert.equal(openPeriod([december, november]).id, 'd')
    assert.equal(lastClosedPeriod([december, november]).id, 'n')
    assert.equal(openPeriod([november]), null)
    assert.equal(openPeriod(), null)
  })

  it('says how a month went, leaving cancelled tasks out', () => {
    assert.equal(periodLine(december), '8 of 10 done · 2 carried over')
    assert.equal(periodLine(november), '9 of 12 done · 3 missed')
    assert.equal(periodLine({ status: 'open', tasks: {} }), '0 of 0 done')
  })

  it('counts a rule against what it is expected to make', () => {
    assert.equal(ruleProgress({ done: 9, made: 10, expected: 12 }), '9 of 12 done')
    assert.equal(ruleProgress({ done: 1, made: 2, expected: 1 }), '1 of 2 done')
  })
})

describe('ad spend per month', () => {
  it('groups spend by month and finds the months to ask for', () => {
    const months = [
      { month: '2026-12', currency: 'INR', spend: 1800.5 },
      { month: '2026-12', currency: 'USD', spend: 20 },
      { month: '2027-01', currency: 'INR', spend: 50 },
    ]
    const byMonth = spendByMonth(months)
    assert.equal(byMonth['2026-12'].length, 2)
    assert.equal(byMonth['2027-01'][0].spend, 50)
    assert.deepEqual(spendByMonth(), {})
    assert.equal(periodMonth({ starts_on: '2026-12-01' }), '2026-12')
    assert.deepEqual(
      periodMonthRange([{ starts_on: '2027-01-01' }, { starts_on: '2026-11-01' }, { starts_on: '2026-12-01' }]),
      { from: '2026-11', to: '2027-01' },
    )
    assert.equal(periodMonthRange([]), null)
  })
})

describe('project profit by month', () => {
  it('keys months and says why profit is missing', () => {
    assert.deepStrictEqual(Object.keys(profitByMonth([{ month: '2027-01' }, { month: '2027-02' }])), ['2027-01', '2027-02'])
    assert.strictEqual(profitGaps({ fees: 'ok', ad_spend: 'ok', cost_entries: 'ok', expenses: 'ok' }), '')
    assert.strictEqual(profitGaps({ fees: 'not_applicable', ad_spend: 'ok', cost_entries: 'ok', expenses: 'ok' }), '')
    assert.strictEqual(
      profitGaps({ fees: 'ok', ad_spend: 'unavailable', cost_entries: 'ok', expenses: 'no_access' }),
      "You can't see expenses; ad spend can't be read right now, so profit isn't shown.",
    )
  })

  it('counts a month against what the contract includes', () => {
    const period = {
      status: 'closed',
      rules: [
        { rule_id: 'r1', title: 'Post', task_key: 'posts', done: 9, made: 10, expected: 10 },
        { rule_id: 'r2', title: 'Check-in call', task_key: null, done: 1, made: 1, expected: 1 },
      ],
    }
    const inclusions = [
      { label: 'Instagram posts', quantity: 12, task_key: 'posts' },
      { label: 'Monthly report', quantity: null, task_key: null },
      { label: 'Reels', quantity: 4, task_key: 'reels' },
    ]
    const { lines, alsoIncluded } = monthWork(period, inclusions)
    assert.deepStrictEqual(lines.map((l) => l.text), ['Instagram posts: 9 of 12 done', 'Check-in call: 1 of 1 done'])
    assert.strictEqual(lines[0].short, true)
    assert.deepStrictEqual(alsoIncluded, ['Monthly report', '4 × Reels'])
    assert.deepStrictEqual(monthWork({ rules: [] }).lines, [])
  })
})
