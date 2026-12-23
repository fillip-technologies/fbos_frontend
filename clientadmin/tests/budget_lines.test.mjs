import { describe, it } from 'node:test'
import assert from 'node:assert'

import { accountsLabel, actualSourceNote, pickableAccounts, toggleAccount } from '../src/features/management/budgetLines.js'

const chart = [
  { id: 'a', code: '5170', name: 'Travel', account_type: 'expense', is_active: true },
  { id: 'b', code: '1100', name: 'Bank', account_type: 'asset', is_active: true },
  { id: 'c', code: '4000', name: 'Sales', account_type: 'income', is_active: true },
  { id: 'd', code: '5100', name: 'Old rent', account_type: 'expense', is_active: false },
]

describe('budget lines read the books', () => {
  it('offers only active income and expense accounts, by code', () => {
    assert.deepStrictEqual(pickableAccounts(chart).map((a) => a.code), ['4000', '5170'])
    assert.deepStrictEqual(pickableAccounts(undefined), [])
  })

  it('names the chosen accounts, and one the chart lost', () => {
    assert.strictEqual(accountsLabel(['a', 'x'], chart), '5170 Travel, an account no longer in the chart')
    assert.strictEqual(accountsLabel([], chart), '')
  })

  it('toggles an account in and out', () => {
    assert.deepStrictEqual(toggleAccount(['a'], 'c'), ['a', 'c'])
    assert.deepStrictEqual(toggleAccount(['a', 'c'], 'a'), ['c'])
  })

  it('says where the Spent figure comes from', () => {
    assert.strictEqual(actualSourceNote({ actual_source: 'books', ledger_account_ids: ['a'] }, chart), 'From the books: 5170 Travel')
    assert.strictEqual(actualSourceNote({ actual_source: 'books', ledger_account_ids: ['a', 'c'] }, []), 'From the books: 2 accounts')
    assert.match(actualSourceNote({ actual_source: 'recorded', ledger_account_ids: [] }, chart), /recorded before/)
  })
})
