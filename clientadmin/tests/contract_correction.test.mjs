// Correcting a contract: only what changed is sent, payments as the API takes them.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { canCorrectContract, correctionBody, correctionForm, movesBilling, termsEditable } from '../src/features/sales/contractCorrection.js'

const contract = {
  start_date: '2026-12-01',
  end_date: null,
  customer_po_number: null,
  customer_po_date: null,
  payment_terms: [
    { seq: 1, trigger_type: 'advance', percent: 50, due_offset_days: 15 },
    { seq: 2, trigger_type: 'milestone', milestone_code: 'DESIGN', percent: 50, due_offset_days: 15 },
  ],
}

describe('correctionBody', () => {
  it('sends nothing when nothing changed', () => {
    assert.deepStrictEqual(correctionBody(contract, correctionForm(contract)), {})
  })
  it('sends a moved start date, and an end date (empty is open-ended)', () => {
    const form = { ...correctionForm(contract), start_date: '2026-12-10', end_date: '2027-06-30' }
    assert.deepStrictEqual(correctionBody(contract, form), { start_date: '2026-12-10', end_date: '2027-06-30' })
    const ended = { ...contract, end_date: '2027-01-31' }
    assert.deepStrictEqual(correctionBody(ended, { ...correctionForm(ended), end_date: '' }), { end_date: null })
  })
  it('sends all the payments, renumbered, when one changed', () => {
    const form = correctionForm(contract)
    form.terms = [{ ...form.terms[0], percent: '30' }, form.terms[1], { seq: 3, trigger_type: 'on_completion', milestone_code: 'x', percent: '20', due_offset_days: '0' }]
    assert.deepStrictEqual(correctionBody(contract, form).payment_terms, [
      { seq: 1, trigger_type: 'advance', percent: 30, due_offset_days: 15 },
      { seq: 2, trigger_type: 'milestone', percent: 50, due_offset_days: 15, milestone_code: 'DESIGN' },
      { seq: 3, trigger_type: 'on_completion', percent: 20, due_offset_days: 0 },
    ])
  })
  it('keeps an ongoing fee contract’s payments out of it', () => {
    const retainer = { ...contract, payment_terms: [...contract.payment_terms, { seq: 3, trigger_type: 'recurring', amount: { amount: '1000', currency: 'INR' } }] }
    assert.strictEqual(termsEditable(retainer), false)
    const form = correctionForm(retainer)
    form.terms[0].percent = '10'
    assert.deepStrictEqual(correctionBody(retainer, form), {})
  })
  it('sets, trims and clears the customer’s PO; the PO alone moves no billing', () => {
    const set = correctionBody(contract, { ...correctionForm(contract), customer_po_number: ' WO-1 ', customer_po_date: '2026-12-12' })
    assert.deepStrictEqual(set, { customer_po_number: 'WO-1', customer_po_date: '2026-12-12' })
    assert.strictEqual(movesBilling(set), false)
    const withPo = { ...contract, customer_po_number: 'WO-1', customer_po_date: '2026-12-12' }
    assert.deepStrictEqual(correctionBody(withPo, { ...correctionForm(withPo), customer_po_number: '', customer_po_date: '' }), {
      customer_po_number: null, customer_po_date: null,
    })
  })
  it('a typed SLA tier is sent and moves billing', () => {
    const body = correctionBody(contract, { ...correctionForm(contract), sla_tier: ' Gold ' })
    assert.deepStrictEqual(body, { sla_tier: 'Gold' })
    assert.strictEqual(movesBilling(body), true)
  })
  it('hides contract correction for AMC contracts', () => {
    assert.strictEqual(canCorrectContract({ status: 'active', contract_type: 'project', amc_of: null }), true)
    assert.strictEqual(canCorrectContract({ status: 'active', contract_type: 'amc', amc_of: { amc_id: 'a1', amc_no: 'AMC-1' } }), false)
    assert.strictEqual(canCorrectContract({ status: 'pending_signature', contract_type: 'amc', amc_of: null }), false)
    assert.strictEqual(canCorrectContract({ status: 'completed', contract_type: 'project', amc_of: null }), false)
  })
})
