import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  describeReminderDays,
  isEmailable,
  parseReminderDays,
  razorpayChanges,
  razorpayForm,
  razorpayMissing,
  reminderCutoffDays,
} from '../src/features/billing/onlinePayments.js'

const saved = { enabled: false, key_id: 'rzp_1', has_key_secret: true, has_webhook_secret: false }

describe('Razorpay form', () => {
  it('never sends a blank secret, which would clear the saved one', () => {
    assert.deepStrictEqual(razorpayChanges(razorpayForm(saved), saved), {})
    assert.deepStrictEqual(
      razorpayChanges({ ...razorpayForm(saved), enabled: true, key_secret: '  ', webhook_secret: ' w ' }, saved),
      { enabled: true, webhook_secret: 'w' },
    )
    assert.deepStrictEqual(razorpayChanges({ ...razorpayForm(saved), key_id: '' }, saved), { key_id: '' })
  })

  it('says what is missing only when switching on', () => {
    assert.deepStrictEqual(razorpayMissing(razorpayForm(saved), saved), [])
    assert.deepStrictEqual(razorpayMissing({ ...razorpayForm(saved), enabled: true }, saved), ['the webhook secret'])
    assert.deepStrictEqual(razorpayMissing({ ...razorpayForm(null), enabled: true }, null), [
      'the key ID', 'the key secret', 'the webhook secret',
    ])
  })
})

describe('reminder days', () => {
  it('reads, sorts and de-duplicates a typed list', () => {
    assert.deepStrictEqual(parseReminderDays('7, -3 0;7'), { days: [-3, 0, 7] })
  })

  it('refuses what the server refuses', () => {
    for (const bad of ['', 'x', '1.5', '-31', '91', '1,2,3,4,5,6,7,8,9,10,11']) {
      assert.ok(parseReminderDays(bad).error, bad)
    }
  })

  it('describes the days and the point after which nothing goes', () => {
    assert.strictEqual(describeReminderDays([-1, 0, 3]), '1 day before the due date, on the due date, 3 days after it')
    assert.strictEqual(reminderCutoffDays([-3, 0, 14]), 21)
  })
})

describe('emailable documents', () => {
  it('is an issued invoice or note, never a draft or proforma', () => {
    assert.ok(isEmailable({ doc_type: 'tax_invoice', status: 'paid' }))
    assert.ok(isEmailable({ doc_type: 'credit_note', status: 'issued' }))
    for (const status of ['draft', 'pending_approval', 'cancelled']) assert.ok(!isEmailable({ doc_type: 'tax_invoice', status }))
    assert.ok(!isEmailable({ doc_type: 'proforma', status: 'sent' }))
  })
})
