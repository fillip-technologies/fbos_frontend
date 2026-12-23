// The books: grouping the chart, checking a manual entry, opening balances, links to records.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import {
  entryTotals, groupAccounts, manualEntryBody, monthLabel, openingBody, openingDifference, sourceLabel, sourcePath,
} from '../src/features/finance/ledger.js'

describe('groupAccounts', () => {
  it('orders by type and code, with sub-accounts under their parent', () => {
    const groups = groupAccounts([
      { id: 'e', code: '5120', account_type: 'expense' },
      { id: 'b', code: '1010', account_type: 'asset' },
      { id: 'b2', code: '1011', account_type: 'asset', parent_id: 'b' },
      { id: 'c', code: '1000', account_type: 'asset' },
      { id: 'l', code: '2000', account_type: 'liability' },
    ])
    assert.deepStrictEqual(groups.map((g) => g.type), ['asset', 'liability', 'expense'])
    assert.deepStrictEqual(groups[0].accounts.map((a) => [a.code, a.depth]), [['1000', 0], ['1010', 0], ['1011', 1]])
  })

  it('keeps an account whose parent is missing at the top', () => {
    const [group] = groupAccounts([{ id: 'x', code: '1', account_type: 'asset', parent_id: 'gone' }])
    assert.strictEqual(group.accounts[0].depth, 0)
  })
})

describe('entryTotals', () => {
  it('accepts a balanced entry and works in paise', () => {
    const totals = entryTotals([
      { account_id: 'a', debit: '0.10' }, { account_id: 'b', debit: '0.20' }, { account_id: 'c', credit: '0.30' },
    ])
    assert.strictEqual(totals.problem, null)
    assert.strictEqual(totals.difference, 0)
  })

  it('names what is wrong', () => {
    assert.match(entryTotals([{ account_id: 'a', debit: '10' }, { account_id: 'b', credit: '9' }]).problem, /equal/)
    assert.match(entryTotals([{ account_id: 'a', debit: '10', credit: '10' }, { account_id: 'b', credit: '10' }]).problem, /either/)
    assert.match(entryTotals([{ account_id: '', debit: '10' }, { account_id: 'b', credit: '10' }]).problem, /account/)
    assert.match(entryTotals([{ account_id: 'a', debit: '10' }]).problem, /two lines/)
  })
})

describe('manualEntryBody', () => {
  it('drops empty lines and trims', () => {
    const body = manualEntryBody({
      entry_date: '2026-10-01', memo: ' Capital ',
      lines: [{ account_id: 'a', debit: '100', credit: '' }, { account_id: '', debit: '', credit: '' }, { account_id: 'b', credit: '100', memo: ' ' }],
    })
    assert.deepStrictEqual(body, { entry_date: '2026-10-01', memo: 'Capital', lines: [{ account_id: 'a', debit: '100' }, { account_id: 'b', credit: '100' }] })
  })
})

describe('opening balances', () => {
  it('sends only accounts with an amount and works out the difference', () => {
    const amounts = { a: { debit: '250000' }, b: { credit: '100000' }, c: { debit: '', credit: '' } }
    assert.deepStrictEqual(openingBody('2026-03-31', amounts), {
      as_of: '2026-03-31', lines: [{ account_id: 'a', debit: '250000.00' }, { account_id: 'b', credit: '100000.00' }],
    })
    assert.strictEqual(openingDifference(amounts), 150000)
  })
})

describe('sources', () => {
  it('links an entry to the record that made it', () => {
    assert.strictEqual(sourcePath({ source_service: 'finance', source_type: 'expense', source_id: 'x' }), '/expenses/x')
    assert.strictEqual(sourcePath({ source_service: 'finance', source_type: 'bill', source_id: 'b1' }), '/bills/b1')
    assert.strictEqual(sourcePath({ source_service: 'finance', source_type: 'vendor_payment', source_id: 'vp1' }), '/pay-bills')
    assert.strictEqual(sourcePath({ source_service: 'finance', source_type: 'vendor_credit', source_id: 'vc1' }), '/vendor-credits')
    assert.strictEqual(sourcePath({ source_service: 'finance', source_type: 'statutory_payment', source_id: 'sp1' }), '/statutory-payments')
    assert.strictEqual(sourcePath({ source_service: 'finance', source_type: 'manual_journal', source_id: 'x' }), null)
    assert.strictEqual(sourcePath({ source_service: 'people', source_type: 'payroll_run', source_id: 'x' }), '/people/payroll')
    assert.strictEqual(sourceLabel('payroll_run'), 'Payroll run')
    assert.strictEqual(sourceLabel('income_entry'), 'Other income')
    assert.strictEqual(sourceLabel('statutory_payment'), 'Statutory payment')
  })
})

describe('monthLabel', () => {
  it('names a calendar month, or gives the dates', () => {
    assert.match(monthLabel({ starts_on: '2026-04-01', ends_on: '2026-04-30' }), /April 2026/)
    assert.strictEqual(monthLabel({ starts_on: '2026-04-15', ends_on: '2026-05-14' }), '2026-04-15 to 2026-05-14')
  })
})

describe('access', () => {
  it('reading the books needs its own code', () => {
    assert.strictEqual(hasAccess({ permissions: ['finance.expense.read'] }, ACCESS.books), false)
    assert.strictEqual(hasAccess({ permissions: ['finance.ledger.read'] }, ACCESS.books), true)
  })
})
