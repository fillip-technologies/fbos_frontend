import assert from 'node:assert/strict'
import test from 'node:test'
import {
  agingTotal,
  billStatusLabel,
  billTotalsRows,
  creditStatusLabel,
  hasMsmeWarning,
  paymentModeLabel,
  statutoryKindLabel,
  tdsSectionLabel,
  validateAdvanceAllocation,
  validateAllocations,
  validateCreditApplication,
  vendorTypeLabel,
} from '../src/features/payables/payables.js'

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

test('validateAdvanceAllocation checks available advance and bill balances', () => {
  const bills = [
    { id: 'b1', bill_no: 'BILL-1', balance_due: '1000.00' },
    { id: 'b2', bill_no: 'BILL-2', balance_due: '500.00' },
  ]
  const ok = validateAdvanceAllocation('700.00', bills, { b1: '400.00', b2: '200.00' })
  assert.equal(ok.ok, true)
  assert.equal(ok.allocated, '600.00')
  assert.equal(ok.remaining, '100.00')

  assert.equal(validateAdvanceAllocation('700.00', bills, {}).ok, false)
  assert.equal(validateAdvanceAllocation('700.00', bills, { b1: '700.01' }).ok, false)
  assert.equal(validateAdvanceAllocation('700.00', bills, { b2: '500.01' }).ok, false)
  assert.equal(validateAdvanceAllocation('0.00', bills, { b1: '10.00' }).ok, false)
  assert.equal(validateAdvanceAllocation('700.00', bills, { b1: '-5.00' }).ok, false)
})

test('validateCreditApplication checks available credit and bill balance', () => {
  assert.deepEqual(validateCreditApplication('300.00', '500.00', '250.00'), { ok: true, error: null, amount: '250.00' })
  assert.equal(validateCreditApplication('300.00', '500.00', '0').ok, false)
  assert.equal(validateCreditApplication('300.00', '500.00', '300.01').ok, false)
  assert.equal(validateCreditApplication('600.00', '500.00', '500.01').ok, false)
})

test('label helpers turn raw codes into readable words', () => {
  assert.equal(paymentModeLabel('bank_transfer'), 'Bank transfer')
  assert.equal(paymentModeLabel('upi'), 'UPI')
  assert.equal(paymentModeLabel('custom_mode'), 'Custom mode')
  assert.equal(paymentModeLabel(''), '—')

  assert.equal(vendorTypeLabel('service_provider'), 'Service provider')
  assert.equal(vendorTypeLabel('saas'), 'SaaS / Cloud')
  assert.equal(vendorTypeLabel('other_type'), 'Other type')

  assert.equal(creditStatusLabel('partially_applied'), 'Partially applied')
  assert.equal(creditStatusLabel('applied'), 'Applied')
  assert.equal(statutoryKindLabel('tds'), 'TDS (Challan 281)')
  assert.equal(statutoryKindLabel('other'), 'OTHER')
  assert.equal(tdsSectionLabel('CONTRACTOR'), '194C — Contractors (1% / 2%)')
  assert.equal(tdsSectionLabel(''), '')
})

test('billTotalsRows shows only non-zero GST lines, TDS, net payable and balance', () => {
  const previewRows = billTotalsRows({
    taxable_total: '1000.00',
    cgst_total: '90.00',
    sgst_total: '90.00',
    igst_total: '0.00',
    tds_amount: '100.00',
    tds_section: 'PROFESSIONAL_FEES',
    net_payable: '1080.00',
  })
  assert.deepEqual(
    previewRows.map((r) => [r.key, r.label, r.amount, Boolean(r.negative), Boolean(r.strong)]),
    [
      ['taxable', 'Taxable', '1000.00', false, false],
      ['cgst', 'CGST', '90.00', false, false],
      ['sgst', 'SGST', '90.00', false, false],
      ['tds', 'TDS (194J(b))', '100.00', true, false],
      ['net', 'Net payable', '1080.00', false, true],
    ],
  )

  const detailRows = billTotalsRows(
    {
      taxable_total: '500.00',
      cgst_total: '0',
      sgst_total: '0',
      igst_total: '90.00',
      reverse_charge: true,
      tds_amount: '0',
      net_payable: '500.00',
      paid_amount: '200.00',
      credit_applied: '50.00',
      balance_due: '250.00',
    },
    { includeBalance: true },
  )
  assert.deepEqual(
    detailRows.map((r) => [r.key, r.label, r.amount]),
    [
      ['taxable', 'Taxable', '500.00'],
      ['igst', 'IGST (reverse charge)', '90.00'],
      ['net', 'Net payable', '500.00'],
      ['paid', 'Paid', '200.00'],
      ['credit', 'Credit applied', '50.00'],
      ['balance', 'Balance due', '250.00'],
    ],
  )
})
