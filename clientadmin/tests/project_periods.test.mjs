import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  PERIOD_STATUS_LABELS,
  PERIOD_STATUS_TONES,
  currentPeriodFrom,
  lastClosedPeriod,
  openPeriod,
  periodLine,
  periodMonth,
  periodMonthRange,
  periodProgressPct,
  periodScheduledLeft,
  periodStatusDisplay,
  profitByMonth,
  profitGaps,
  monthWork,
  ruleProgress,
  spendByMonth,
} from '../src/features/delivery/periods.js'
import { projectStatusLabel, projectTypeName } from '../src/features/delivery/utils.js'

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

describe('monthly delivery progress, pacing and retainer status labels', () => {
  it('computes monthly progress percentage and scheduled tasks left cleanly', () => {
    assert.equal(periodProgressPct({ tasks: { total: 5, done: 2, cancelled: 1, expected_total: 8 } }), 50)
    assert.equal(periodProgressPct({ tasks: { total: 2, done: 0, cancelled: 2 } }), 0)
    assert.equal(periodProgressPct(null), 0)
    assert.equal(periodScheduledLeft({ tasks: { total: 5, done: 2, cancelled: 1, expected_total: 8 } }), 4)
    assert.equal(periodScheduledLeft({ tasks: { total: 5, done: 2, cancelled: 0, expected_total: 3 } }), 0)
  })

  it('maps period delivery_status and falls back cleanly for legacy payloads', () => {
    assert.deepStrictEqual(
      ['in_progress', 'paused', 'completed', 'incomplete'].map((s) => ({
        tone: PERIOD_STATUS_TONES[s],
        label: PERIOD_STATUS_LABELS[s],
      })),
      [
        { tone: 'in_progress', label: 'This month' },
        { tone: 'paused', label: 'Paused' },
        { tone: 'completed', label: 'Completed' },
        { tone: 'amber', label: 'Incomplete' },
      ],
    )
    assert.deepStrictEqual(periodStatusDisplay({ status: 'closed', delivery_status: 'incomplete' }), { tone: 'amber', label: 'Incomplete' })
    assert.deepStrictEqual(periodStatusDisplay({ status: 'open' }), { tone: 'active', label: 'This month' })
  })

  it('picks current period containing today else falls back to the latest period', () => {
    const jan = { id: 'jan', month: '2027-01-01', starts_on: '2027-01-01', ends_on: '2027-01-31' }
    const dec = { id: 'dec', month: '2026-12-01', starts_on: '2026-12-01', ends_on: '2026-12-31' }
    assert.equal(currentPeriodFrom([jan, dec], '2026-12-31')?.id, 'dec')
    assert.equal(currentPeriodFrom([dec], '2027-01-01')?.id, 'dec')
    assert.equal(currentPeriodFrom([], '2027-01-01'), null)
  })

  it('distinguishes retainer vs fixed project status labels', () => {
    assert.equal(projectStatusLabel('planned', false), 'Planned')
    assert.equal(projectStatusLabel('planned', true), 'Scheduled')
    assert.equal(projectStatusLabel('on_hold', false), 'On hold')
    assert.equal(projectStatusLabel('on_hold', true), 'Paused')
    assert.equal(projectStatusLabel('completed', false), 'Completed')
    assert.equal(projectStatusLabel('completed', true), 'Ended')
    assert.equal(projectStatusLabel('active', true), 'Active')
    assert.equal(projectStatusLabel('closed', true), 'Closed')
  })
})

describe('the ongoing kind of project is called Recurring', () => {
  it('shows delivery\'s built-in "Retainer" as Recurring and keeps other names', () => {
    assert.equal(projectTypeName({ code: 'retainer', name: 'Retainer' }), 'Recurring')
    assert.equal(projectTypeName({ code: 'retainer', name: ' retainer ' }), 'Recurring')
    assert.equal(projectTypeName({ code: 'project', name: 'Project' }), 'Project')
    assert.equal(projectTypeName({ code: 'seo', name: 'SEO Retainer' }), 'SEO Retainer')
    assert.equal(projectTypeName(null), '')
  })
})
