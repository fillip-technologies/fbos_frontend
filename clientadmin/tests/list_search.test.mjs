import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchesSearch, searchRows } from '../src/shared/utils/search.js'

test('blank search matches everything', () => {
  assert.equal(matchesSearch('', 'Acme'), true)
  assert.equal(matchesSearch('   ', null), true)
  assert.deepEqual(searchRows([1, 2], '', () => ''), [1, 2])
  assert.deepEqual(searchRows(undefined, 'x', () => ''), [])
})

test('every word must appear, in any order and case, across the texts', () => {
  assert.equal(matchesSearch('acme', 'ACME Traders'), true)
  assert.equal(matchesSearch('traders acme', 'Acme Traders'), true)
  assert.equal(matchesSearch('acme ravi', 'Acme', ['Ravi Kumar', null]), true)
  assert.equal(matchesSearch('acme globex', 'Acme', 'Ravi'), false)
  assert.equal(matchesSearch('c-12', 'C-120', undefined), true)
  assert.equal(matchesSearch('42', 42), true)
})

test('searchRows keeps the matching rows in order', () => {
  const rows = [{ name: 'Laptop', code: 'A1' }, { name: 'Printer', code: 'B2' }, { name: 'Laptop bag', code: 'C3' }]
  assert.deepEqual(searchRows(rows, 'laptop', (r) => [r.name, r.code]).map((r) => r.code), ['A1', 'C3'])
  assert.deepEqual(searchRows(rows, 'b2', (r) => [r.name, r.code]).map((r) => r.code), ['B2'])
})
