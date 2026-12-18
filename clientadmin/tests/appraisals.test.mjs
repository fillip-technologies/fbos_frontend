import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  attendanceFacts, bonusBody, canSendBack, cycleBody, cycleProblem, cycleToForm, EMPTY_CYCLE, payState,
  raiseBody, ratingFromScore, ratingOf, ratingShares, summaryRows, unrated, weightedScore,
} from '../src/features/people/appraisals.js'

const line = (kind, weight, manager_rating, extra = {}) => ({ id: `${kind}${weight}${manager_rating}`, kind, weight, manager_rating, ...extra })

describe('the score', () => {
  it('matches the backend: duties by weight, KPIs equally, shared as the cycle says', () => {
    const duties = [line('duty', 75, 4), line('duty', 25, 2)] // 3.5
    const kpis = [line('kpi', 1, 5), line('kpi', 1, 3)] // 4
    assert.equal(weightedScore([...duties, ...kpis], 60), 3.7)
    assert.equal(weightedScore(duties, 60), 3.5) // no KPI lines: duties take it all
    assert.equal(weightedScore(kpis, 100), 4)
    assert.equal(weightedScore([], 60), null)
  })

  it('rounds half up to a whole rating', () => {
    assert.equal(ratingFromScore(3.5), 4)
    assert.equal(ratingFromScore(3.49), 3)
    assert.equal(ratingFromScore(null), null)
  })
})

describe('rating the lines', () => {
  const lines = [{ id: 'a', self_rating: 4, manager_rating: null }, { id: 'b', self_rating: null, manager_rating: null }]

  it('counts what is typed before it is saved', () => {
    assert.equal(unrated(lines, 'self', {}), 1)
    assert.equal(unrated(lines, 'self', { b: { rating: 3 } }), 0)
    assert.equal(ratingOf(lines[0], 'self', { a: { rating: 2 } }), 2)
    assert.equal(unrated(lines, null, {}), 0) // review and HR rate nothing
  })

  it('sends back only from a step that has one before it', () => {
    assert.equal(canSendBack({ my_part: 'manager', stage: 'manager', employee_user_id: 'u' }), true)
    assert.equal(canSendBack({ my_part: 'manager', stage: 'manager', employee_user_id: null }), false)
    assert.equal(canSendBack({ my_part: 'self', stage: 'self' }), false)
    assert.equal(canSendBack({ my_part: null, stage: 'hr' }), false)
    assert.equal(canSendBack({ my_part: 'hr', stage: 'hr' }), true)
  })
})

describe('cycle form', () => {
  const form = { ...EMPTY_CYCLE, name: 'FY26', period_start: '2026-04-01', period_end: '2027-03-31' }

  it('checks the period, the share and the due dates in order', () => {
    assert.equal(cycleProblem(form), null)
    assert.match(cycleProblem({ ...form, name: ' ' }), /name/)
    assert.match(cycleProblem({ ...form, period_end: '2026-01-01' }), /end/)
    assert.match(cycleProblem({ ...form, duties_weight_pct: '120' }), /0 to 100/)
    assert.match(cycleProblem({ ...form, self_due: '2027-04-20', manager_due: '2027-04-10' }), /Manager review/)
  })

  it('sends only what changed, and an open cycle only its name and dates', () => {
    const cycle = { status: 'draft', name: 'FY26', period_start: '2026-04-01', period_end: '2027-03-31', duties_weight_pct: 60, unit_ids: ['b', 'a'] }
    assert.deepEqual(cycleBody({ ...cycleToForm(cycle), unit_ids: ['a', 'b'] }, cycle), {})
    assert.deepEqual(cycleBody({ ...cycleToForm(cycle), duties_weight_pct: '70' }, cycle), { duties_weight_pct: 70 })
    const open = { ...cycle, status: 'open' }
    assert.deepEqual(cycleBody({ ...cycleToForm(open), duties_weight_pct: '70', self_due: '2027-04-10' }, open), { self_due: '2027-04-10' })
    assert.equal(cycleBody(form).unit_ids.length, 0)
  })
})

describe('department view', () => {
  it('names units, puts "No unit" last, and shares ratings', () => {
    const rows = summaryRows({ units: [{ unit_id: null }, { unit_id: 'z' }, { unit_id: 'a' }] }, (id) => ({ a: 'Sales', z: 'Accounts' }[id]))
    assert.deepEqual(rows.map((r) => r.name), ['Accounts', 'Sales', 'No unit'])
    assert.deepEqual(ratingShares({ 3: 1, 4: 3 }).map((r) => r.pct), [0, 0, 25, 75, 0])
  })
})

describe('link to pay', () => {
  it('offers a raise or bonus once the appraisal is finished and nothing stands', () => {
    assert.deepEqual(payState({ stage: 'hr' }), { canRaise: false, canBonus: false })
    assert.deepEqual(payState({ stage: 'done', salary_change_status: 'pending', bonus_status: 'rejected' }), { canRaise: false, canBonus: true })
    assert.deepEqual(payState({ stage: 'done', salary_change_status: 'cancelled' }), { canRaise: true, canBonus: true })
  })

  it('builds one amount for a raise and checks the bonus month', () => {
    assert.deepEqual(raiseBody({ mode: 'pct', amount: '10', effective_date: '2027-04-01' }).body, {
      revision_type: 'annual_hike', increment_pct: 10, effective_date: '2027-04-01',
    })
    assert.match(raiseBody({ mode: 'pct', amount: '', effective_date: '2027-04-01' }).problem, /raise/)
    assert.match(bonusBody({ amount: '5000', payout_month: '2027-13' }).problem, /month/)
    assert.deepEqual(bonusBody({ amount: '5000', payout_month: '2027-04', reason: ' ' }).body, { amount: 5000, payout_month: '2027-04' })
  })
})

describe('facts', () => {
  it('counts attendance days, a half day as half', () => {
    const facts = attendanceFacts([
      { status: 'present', is_late: true }, { status: 'half_day' }, { status: 'absent' }, { status: 'on_leave' }, { status: 'weekly_off' },
    ])
    assert.deepEqual(facts, { present: 1.5, absent: 1, leave: 1, late: 1, days: 5 })
  })
})
