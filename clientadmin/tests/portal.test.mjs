import { describe, it } from 'node:test'
import assert from 'node:assert'

import { portalError, upiUri } from '../src/features/portal/portal.js'

describe('UPI link on the customer page', () => {
  const base = { upiId: 'fillip@okicici', payeeName: 'Fillip & Co', amount: '1180.5', currency: 'INR', note: 'INV/26-27/0001' }

  it('matches the one printed on the invoice', () => {
    assert.strictEqual(
      upiUri(base),
      'upi://pay?pa=fillip@okicici&pn=Fillip%20%26%20Co&am=1180.50&cu=INR&tn=INV%2F26-27%2F0001',
    )
  })

  it('is left out without a UPI ID, for other currencies and for nothing to pay', () => {
    for (const change of [{ upiId: null }, { currency: 'USD' }, { amount: '0.00' }]) {
      assert.strictEqual(upiUri({ ...base, ...change }), null)
    }
  })
})

describe('errors shown to a customer', () => {
  it('never passes on what the server or the gateway said', () => {
    const text = portalError({ code: 'GATEWAY_ERROR', message: 'Authentication failed for key rzp_live_1' })
    assert.ok(!text.includes('rzp'))
  })
})
