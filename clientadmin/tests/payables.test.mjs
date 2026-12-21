import assert from 'node:assert/strict'
import test from 'node:test'
import { agingTotal, billStatusLabel, hasMsmeWarning, validateAllocations } from '../src/features/payables/payables.js'

test('hasMsmeWarning flags only MSME vendors over 45 days', () => {
  assert.equal(hasMsmeWarning(false, '2026-11-01', '2026-12-31'), false)
  assert.equal(hasMsmeWarning(true, '2026-11-01', '2026-12-16'), false) // 45 days exact
  assert.equal(hasMsmeWarning(true, '2026-11-01', '2026-12-17'), true)  // 46 days
})

test('agingTotal adds decimal strings in integer paise', () => {
  assert.equal(agingTotal([{ amount: '100.10' }, { amount: '200.20' }, { amount: '0.05' }]), '300.35')
})

test('validateAllocations checks balance due and computes vendor advance', () => {
  const bills = [
    { id: 'b1', bill_no: 'BILL-1', balance_due: '1000.00' },
    { id: 'b2', bill_no: 'BILL-2', balance_due: '500.00' },
  ]
  const ok = validateAllocations('1200.00', bills, { b1: '1000.00' })
  assert.equal(ok.ok, true)
  assert.equal(ok.allocated, '1000.00')
  assert.equal(ok.advance, '200.00')

  const overBill = validateAllocations('1200.00', bills, { b1: '1000.01' })
  assert.equal(overBill.ok, false)

  const overPay = validateAllocations('900.00', bills, { b1: '800.00', b2: '200.00' })
  assert.equal(overPay.ok, false)
})

test('billStatusLabel maps known statuses', () => {
  assert.equal(billStatusLabel('awaiting_approval'), 'Waiting for approval')
  assert.equal(billStatusLabel('partially_paid'), 'Partially paid')
})
