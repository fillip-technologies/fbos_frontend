import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import {
  fromPaise,
  gstSplitForFee,
  isValidIfsc,
  isValidLast4,
  reconciliationDifference,
  remainingSplitAmount,
  rulePrefillFromTxn,
  splitsMatchLine,
  toPaise,
} from '../src/features/banking/banking.js'

describe('banking pure rules', () => {
  it('converts decimal strings to paise without float drift', () => {
    assert.strictEqual(toPaise('1,234.56'), 123456)
    assert.strictEqual(toPaise('-20.1'), -2010)
    assert.strictEqual(toPaise('₹ 500'), 50000)
    assert.strictEqual(fromPaise(123456), '1234.56')
    assert.strictEqual(fromPaise(-5), '-0.05')
  })

  it('checks split totals exactly against the statement line amount', () => {
    assert.strictEqual(
      splitsMatchLine([{ amount: '20.00' }, { amount: '3.60' }], '23.60'),
      true,
    )
    assert.strictEqual(
      splitsMatchLine([{ amount: '20.00' }, { amount: '3.59' }], '23.60'),
      false,
    )
    assert.strictEqual(
      splitsMatchLine([{ amount: '0' }, { amount: '23.60' }], '23.60'),
      false,
    )
    assert.strictEqual(remainingSplitAmount([{ amount: '10.10' }], '23.60'), '13.50')
  })

  it('computes GST fee splits (P3-k)', () => {
    assert.deepStrictEqual(gstSplitForFee('23.60', 18), { fee: '20.00', gst: '3.60' })
    assert.deepStrictEqual(gstSplitForFee('118.00', 18), { fee: '100.00', gst: '18.00' })
    assert.deepStrictEqual(gstSplitForFee('50.00', 0), { fee: '50.00', gst: '0.00' })
  })

  it('computes Indian BRS reconciliation difference for assets and cards', () => {
    // Asset: uncleared cheque (-2000) + after-date deposit (+1000).
    assert.deepStrictEqual(
      reconciliationDifference({
        statementBalance: '16000.00',
        booksBalance: '13000.00',
        booksOnly: [{ amount: '-2000.00' }],
        bankOnly: [
          { reason: 'in_books_after_statement_date', direction: 'in', amount: '1000.00' },
          { reason: 'unreviewed', direction: 'in', amount: '500.00' }, // ignored in after-net
        ],
        accountType: 'asset',
      }),
      {
        booksOnlyNet: '-2000.00',
        bankAfterNet: '1000.00',
        adjustedBooksBalance: '16000.00',
        difference: '0.00',
      },
    )

    // Liability (credit card): spend not yet billed (+1500) with statement balance 0.
    assert.deepStrictEqual(
      reconciliationDifference({
        statementBalance: '0.00',
        booksBalance: '1500.00',
        booksOnly: [{ amount: '1500.00' }],
        bankOnly: [],
        accountType: 'liability',
      }),
      {
        booksOnlyNet: '1500.00',
        bankAfterNet: '0.00',
        adjustedBooksBalance: '0.00',
        difference: '0.00',
      },
    )
  })

  it('validates last-4 digits and IFSC format', () => {
    assert.strictEqual(isValidLast4(''), true)
    assert.strictEqual(isValidLast4('1234'), true)
    assert.strictEqual(isValidLast4('12345'), false)
    assert.strictEqual(isValidLast4('12ab'), false)

    assert.strictEqual(isValidIfsc(''), true)
    assert.strictEqual(isValidIfsc('hdfc0001234'), true)
    assert.strictEqual(isValidIfsc('BAD'), false)
  })

  it('prefills a rule from a categorized transaction', () => {
    const pre = rulePrefillFromTxn({
      money_account_id: 'acc-1',
      direction: 'out',
      description: 'AWS INDIA CLOUD SERVICES',
      splits: [{ ledger_account_id: 'led-5140', memo: 'Cloud hosting' }],
    })
    assert.strictEqual(pre.money_account_id, 'acc-1')
    assert.strictEqual(pre.direction, 'out')
    assert.strictEqual(pre.ledger_account_id, 'led-5140')
    assert.strictEqual(pre.apply_automatically, false)
  })

  it('gates banking access rules accurately', () => {
    const reader = { permissions: ['finance.bank.read'] }
    const writer = { permissions: ['finance.bank.read', 'finance.bank.write'] }
    const reconciler = { permissions: ['finance.bank.read', 'finance.bank.reconcile'] }

    assert.strictEqual(hasAccess(reader, ACCESS.banking), true)
    assert.strictEqual(hasAccess(reader, ACCESS.writeBanking), false)
    assert.strictEqual(hasAccess(writer, ACCESS.writeBanking), true)
    assert.strictEqual(hasAccess(writer, ACCESS.reconcileBanking), false)
    assert.strictEqual(hasAccess(reconciler, ACCESS.reconcileBanking), true)
  })
})
