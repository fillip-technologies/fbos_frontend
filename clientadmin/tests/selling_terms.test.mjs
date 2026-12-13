import { describe, it } from 'node:test'
import assert from 'node:assert'

import { inclusionsLine, splitTotals, termsLine } from '../src/features/sales/sellingTerms.js'

const TERMS = {
  billing_period: 'month', minimum_term_periods: 6, notice_days: 30, fee_type: 'fixed',
  inclusions: [{ label: 'Instagram posts', quantity: 12 }, { label: 'Monthly report' }],
}

describe('selling terms', () => {
  it('says how a recurring line is sold', () => {
    assert.equal(termsLine(TERMS), 'per month · minimum 6 months · 30 days’ notice')
    assert.equal(termsLine({ billing_period: 'quarter', minimum_term_periods: 1, fee_type: 'percent_of_spend', fee_percent: 15 }), 'per quarter · minimum 1 quarter · 15% of ad spend')
    assert.equal(termsLine(null), '')
  })

  it('lists what a period includes', () => {
    assert.equal(inclusionsLine(TERMS), 'Includes each month: 12 Instagram posts, Monthly report')
    assert.equal(inclusionsLine({ inclusions: [] }), '')
  })

  it('keeps one-time and monthly money apart', () => {
    const money = (amount) => ({ amount, currency: 'INR' })
    assert.deepEqual(splitTotals({ recurring_totals: [] }), [])
    const rows = splitTotals({
      one_time_total: money('25000.00'),
      recurring_totals: [{ billing_period: 'month', amount: money('40000.00') }],
      deal_value: money('265000.00'),
    })
    assert.deepEqual(rows.map((r) => r.label), ['One-time', 'Every month', 'Deal value (over the minimum term)'])
  })
})
