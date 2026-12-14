// The words the sales screens show for codes revenue keeps: why an opportunity was lost, why a
// lead was dropped.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { disqualifyReasonText, lostReasonText } from '../src/features/sales/utils.js'

describe('lostReasonText', () => {
  it('names the reason and keeps the details', () => {
    assert.strictEqual(lostReasonText('price | Competitor: Acme | Note: Too costly'), 'Price issue · Competitor: Acme · Note: Too costly')
    assert.strictEqual(lostReasonText('no_decision'), 'No decision')
  })

  it('says why the lead was dropped when that lost the opportunity', () => {
    assert.strictEqual(lostReasonText('Lead disqualified: no_budget'), 'Lead disqualified: Budget unavailable')
    assert.strictEqual(lostReasonText('Lead disqualified: unreachable: 5 calls, no answer'), 'Lead disqualified: No response: 5 calls, no answer')
  })

  it('leaves text it does not know as it is', () => {
    assert.strictEqual(lostReasonText('Customer went quiet'), 'Customer went quiet')
    assert.strictEqual(lostReasonText(''), '')
    assert.strictEqual(lostReasonText(null), '')
  })
})

describe('disqualifyReasonText', () => {
  it('names the reason, with the note after it', () => {
    assert.strictEqual(disqualifyReasonText('competitor'), 'Competitor selected')
    assert.strictEqual(disqualifyReasonText('duplicate: same as LD-12'), 'Duplicate: same as LD-12')
  })

  it('leaves text it does not know as it is', () => {
    assert.strictEqual(disqualifyReasonText('spam: bot'), 'spam: bot')
  })
})
