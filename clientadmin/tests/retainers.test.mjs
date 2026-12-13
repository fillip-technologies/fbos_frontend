import { describe, it } from 'node:test'
import assert from 'node:assert'

import { billingState, deliveryLine, monthOf, mrrMoves, shiftMonth } from '../src/features/sales/retainers.js'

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
})
