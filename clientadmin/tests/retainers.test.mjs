import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  billingState, changeableFees, deliveryLine, feeChangeBody, firstOfNextMonth, isRunningRetainer, monthOf, mrrMoves, shiftMonth, termDates,
} from '../src/features/sales/retainers.js'

describe('retainers', () => {
  it('moves between months', () => {
    assert.strictEqual(shiftMonth('2027-01', -1), '2026-12')
    assert.strictEqual(shiftMonth('2026-12', 1), '2027-01')
    assert.strictEqual(monthOf(new Date(2027, 1, 14)), '2027-02')
  })

  it('says how the month was billed', () => {
    assert.strictEqual(billingState(null), 'Not billed yet')
    assert.strictEqual(billingState({ fees_billed: 40000, balance_due: 47200 }), 'Billed · 47200 unpaid')
    assert.strictEqual(billingState({ fees_billed: 40000, balance_due: 0 }), 'Billed · paid')
    assert.strictEqual(billingState({ fees_billed: 0, drafted: 40000 }), 'Draft waiting to be issued')
  })

  it('says how the work went and how MRR moved', () => {
    assert.strictEqual(deliveryLine(null), '')
    assert.strictEqual(deliveryLine({ total: 13, cancelled: 1, done: 9, missed: 3, carried_over: 0 }), '9 of 12 done · 3 missed')
    assert.strictEqual(mrrMoves({ new: { mrr: 30000 }, more: { mrr: 0 }, lost: { mrr: 20000 }, less: { mrr: 0 } }),
      '+30000 new or raised · −20000 ended or lowered')
    assert.strictEqual(mrrMoves({ new: { mrr: 0 }, lost: { mrr: 0 } }), 'No change')
  })

  it('knows which fees may change and what a change sends', () => {
    const today = new Date(2027, 0, 20)
    assert.strictEqual(firstOfNextMonth(today), '2027-02-01')
    assert.strictEqual(firstOfNextMonth(new Date(2026, 11, 5)), '2027-01-01')
    const contract = {
      status: 'active',
      payment_terms: [
        { seq: 1, trigger_type: 'advance', percent: 50 },
        { seq: 2, trigger_type: 'recurring', fee_type: 'fixed', end_date: '2026-12-31' },
        { seq: 3, trigger_type: 'recurring', fee_type: 'fixed', start_date: '2027-01-01' },
        { seq: 4, trigger_type: 'recurring', fee_type: 'spend_rebill' },
        { seq: 5, trigger_type: 'recurring', fee_type: 'percent_of_spend', fee_percent: 10 },
      ],
    }
    assert.deepStrictEqual(changeableFees(contract, today).map((t) => t.seq), [3, 5])
    assert.ok(isRunningRetainer(contract))
    assert.ok(!isRunningRetainer({ ...contract, status: 'completed' }))
    assert.strictEqual(termDates({ start_date: '2027-01-01', end_date: '2027-06-30' }), 'from 2027-01-01 until 2027-06-30')

    const fixed = feeChangeBody(contract.payment_terms[2], { effective_from: '2027-02-01', amount: '45000', reason: ' Upgrade ' }, 'INR')
    assert.deepStrictEqual(fixed, { payment_term_seq: 3, effective_from: '2027-02-01', reason: 'Upgrade', amount: { amount: 45000, currency: 'INR' } })
    const spend = feeChangeBody(contract.payment_terms[4], { effective_from: '2027-02-01', fee_percent: '12', minimum_fee: '' }, 'INR')
    assert.deepStrictEqual(spend, { payment_term_seq: 5, effective_from: '2027-02-01', fee_percent: 12 })
  })
})
