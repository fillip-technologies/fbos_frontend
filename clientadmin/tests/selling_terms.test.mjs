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

import { publishedVersion, repeatingTasksOf, termsBody, termsForm, termsProblems } from '../src/features/sales/sellingTerms.js'

describe('the offering form', () => {
  it('finds the repeating tasks an inclusion can count', () => {
    const structure = { milestones: [{ name: 'Run', stages: [{ tasks: [{ key: 'post', title: 'Post', repeat: { rrule: 'FREQ=WEEKLY' } }, { key: 'kick', title: 'Kick-off' }] }] }] }
    assert.deepEqual(repeatingTasksOf(structure), [{ key: 'post', label: 'Post · Run' }])
    assert.equal(publishedVersion([{ status: 'draft' }, { status: 'published', version_no: 2 }]).version_no, 2)
  })

  it('round-trips the terms and clears them for one-time offerings', () => {
    const form = termsForm({ billing_period: 'month', minimum_term_periods: 6, inclusions: [{ label: 'Posts', quantity: 12, task_key: 'post' }] })
    form.inclusions.push({ label: '', quantity: '', task_key: '' })
    const body = termsBody(form, true)
    assert.equal(body.minimum_term_periods, 6)
    assert.deepEqual(body.inclusions, [{ label: 'Posts', quantity: 12, task_key: 'post' }])
    assert.equal(body.fee_percent, null)
    assert.equal(termsBody(form, false).billing_period, null)
  })

  it('says what is wrong', () => {
    const form = termsForm({ fee_type: 'percent_of_spend' })
    assert.ok(termsProblems(form, true).some((p) => p.includes('percentage')))
    assert.deepEqual(termsProblems(form, false), [])
  })
})

import { feeTermLine, oneTimeLines, recurringLines } from '../src/features/sales/sellingTerms.js'

describe('ongoing fees on a contract', () => {
  it('describes a fee term', () => {
    assert.equal(feeTermLine({ billing_period: 'month', bill_timing: 'advance', prorate: true }, '₹40,000'), '₹40,000 every month, billed in advance, a part month for its days')
    assert.equal(feeTermLine({ billing_period: 'quarter', bill_timing: 'arrears', prorate: false }, '₹1'), '₹1 every quarter, billed after the quarter')
  })

  it('splits a quotation into fees and one-time lines', () => {
    const quotation = { items: [{ line_no: 1, terms: { billing_period: 'month' } }, { line_no: 2, terms: null }] }
    assert.deepEqual(recurringLines(quotation).map((i) => i.line_no), [1])
    assert.deepEqual(oneTimeLines(quotation).map((i) => i.line_no), [2])
  })
})

describe('fees on ad spend', () => {
  it('describes a fee on ad spend', () => {
    assert.equal(feeTermLine({ billing_period: 'month', fee_type: 'spend_rebill', bill_timing: 'arrears' }, '₹0'), 'The ad spend we pay each month, billed after the month')
    assert.equal(
      feeTermLine({ billing_period: 'month', fee_type: 'percent_of_spend', fee_percent: 15, prorate: true }, '₹0', '₹15,000'),
      '15% of the month’s ad spend, at least ₹15,000 (a part month for its days), billed after the month',
    )
    assert.equal(feeTermLine({ billing_period: 'month', fee_type: 'percent_of_spend', fee_percent: 10 }, '₹0'), '10% of the month’s ad spend, billed after the month')
  })
})
