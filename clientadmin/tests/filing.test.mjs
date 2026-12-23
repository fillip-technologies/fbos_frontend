import test from 'node:test'
import assert from 'node:assert/strict'
import { assetTerms, lastMonth, methodLabel, quarterOptions } from '../src/features/money/filing.js'

test('the last finished month, across a new year', () => {
  assert.equal(lastMonth('2027-01-15'), '2026-12')
  assert.equal(lastMonth('2026-12-23'), '2026-11')
})

test('quarters run April to March, newest first', () => {
  assert.deepEqual(quarterOptions('2026-05-02', 3).map((q) => q.value), ['2026-27-Q1', '2025-26-Q4', '2025-26-Q3'])
  assert.equal(quarterOptions('2027-02-01', 1)[0].value, '2026-27-Q4')
  assert.equal(quarterOptions('2026-12-23', 1)[0].value, '2026-27-Q3')
})

test('straight line takes a life or a rate, written-down value only a rate', () => {
  const form = { name: ' Desk ', method: 'slm', basis: 'life', life: '60', rate: '10', salvage: '' }
  assert.deepEqual(assetTerms(form), { name: 'Desk', method: 'slm', salvage_value: '0', life_months: 60, rate_percent: null })
  assert.equal(assetTerms({ ...form, method: 'wdv' }).life_months, null)
  assert.equal(assetTerms({ ...form, basis: 'rate' }).rate_percent, '10')
  assert.equal(methodLabel({ method: 'wdv', rate_percent: '40.00' }), 'Written-down value, 40% a year')
})
