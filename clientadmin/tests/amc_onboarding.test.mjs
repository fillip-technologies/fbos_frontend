import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  addMonthsEndIso,
  amcLineErrorsFromApi,
  buildAmcsPayload,
  initAmcSelections,
  unansweredAmcLines,
} from '../src/features/amc/onboarding.js'

const LINES = [
  {
    quotation_line_no: 1,
    requirement: 'optional',
    options: [
      { plan_id: 'p-gold', name: 'Gold', is_default: true, start_date: '2026-12-01', price: { amount: 4800, currency: 'INR' }, term_months: 12 },
      { plan_id: 'p-silv', name: 'Silver', is_default: false, start_date: '2026-12-01', price: { amount: 2400, currency: 'INR' }, term_months: 12 },
    ],
  },
  {
    quotation_line_no: 2,
    requirement: 'required',
    options: [
      { plan_id: 'p-care', name: 'Care', is_default: false, start_date: '2026-12-01', price: { amount: 6000, currency: 'INR' }, term_months: 12 },
    ],
  },
]

describe('AMC onboarding rules', () => {
  it('pre-selects defaults and leaves lines without default unanswered', () => {
    const sel = initAmcSelections(LINES)
    assert.equal(sel['1'].mode, 'plan')
    assert.equal(sel['1'].plan_id, 'p-gold')
    assert.equal(sel['2'].mode, null)
    assert.deepEqual(unansweredAmcLines(LINES, sel), [2])
  })

  it('refuses declining a required line and builds clean POST /contracts payload', () => {
    let sel = initAmcSelections(LINES)
    sel['2'] = { ...sel['2'], mode: 'declined', decline_reason: 'No budget' }
    assert.deepEqual(unansweredAmcLines(LINES, sel), [2])

    sel['1'] = { mode: 'declined', decline_reason: 'Covered elsewhere' }
    sel['2'] = { mode: 'plan', plan_id: 'p-care', start_date: '2027-01-01', price: '6500', currency: 'INR' }
    assert.deepEqual(unansweredAmcLines(LINES, sel), [])

    assert.deepEqual(buildAmcsPayload(LINES, sel), [
      { quotation_line_no: 1, declined: true, decline_reason: 'Covered elsewhere' },
      { quotation_line_no: 2, plan_id: 'p-care', start_date: '2027-01-01', price: { amount: 6500, currency: 'INR' } },
    ])
  })

  it('computes term end dates and maps API AMC errors by line number', () => {
    assert.equal(addMonthsEndIso('2026-01-01', 12), '2026-12-31')
    assert.equal(addMonthsEndIso('2026-01-31', 1), '2026-02-27')
    const errs = amcLineErrorsFromApi(
      { code: 'AMC_CHOICE_MISSING', details: { detail: { meta: { quotation_line_nos: [1, 3] } } } },
      'Pick a plan',
    )
    assert.deepEqual(errs, { '1': 'Pick a plan', '3': 'Pick a plan' })
  })
})
