import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  balanceSheetToCsv,
  compareDates,
  compareLabel,
  defaultFiscalYearRange,
  periodLabel,
  pnlToCsv,
  visibleDashboardTiles,
} from '../src/features/money/rules.js'

describe('money report rules', () => {
  it('formats period and compare labels', () => {
    assert.equal(periodLabel('2026-04-01', '2026-06-30'), '2026-04-01 to 2026-06-30')
    assert.equal(periodLabel('', ''), '')
    assert.equal(compareLabel('previous_year'), 'Previous year')
    assert.equal(compareLabel('unknown'), 'No comparison')
  })

  it('computes Indian fiscal year start relative to April', () => {
    assert.deepEqual(defaultFiscalYearRange('2026-06-15'), { from: '2026-04-01', to: '2026-06-15' })
    assert.deepEqual(defaultFiscalYearRange('2026-02-10'), { from: '2025-04-01', to: '2026-02-10' })
  })

  it('computes compare-period dates including leap-day clamping', () => {
    assert.equal(compareDates('2026-03-01', '2026-03-31', 'none'), null)
    assert.deepEqual(compareDates('2026-03-01', '2026-03-28', 'previous_period'), {
      from: '2026-02-01',
      to: '2026-02-28',
    })
    assert.deepEqual(compareDates('2024-02-29', '2024-02-29', 'previous_year'), {
      from: '2023-02-28',
      to: '2023-02-28',
    })
  })

  it('shows only non-null dashboard tiles', () => {
    assert.deepEqual(visibleDashboardTiles(null), [])
    assert.deepEqual(
      visibleDashboardTiles({ cash: { total: '0.00' }, receivables: null, payables: undefined, to_review: 0 }),
      ['cash', 'to_review'],
    )
  })

  it('exports P&L and balance sheet CSV cleanly', () => {
    const pnlCsv = pnlToCsv({
      currency: 'INR',
      compare: 'previous_period',
      income: { label: 'Income', rows: [{ code: '4000', name: 'Service, Inc', amount: '1000.00', compare_amount: '500.00', change: '500.00' }], total: '1000.00', compare_total: '500.00', change: '500.00' },
      has_cost_of_sales: false,
      expenses: { label: 'Expenses', rows: [], total: '200.00', compare_total: '100.00', change: '100.00' },
      net_profit: '800.00',
      compare_net_profit: '400.00',
      net_profit_change: '400.00',
    })
    assert.ok(pnlCsv.includes('"Service, Inc"'))
    assert.ok(pnlCsv.includes('Net profit,800.00,400.00,400.00'))

    const bsCsv = balanceSheetToCsv({
      currency: 'INR',
      as_of: '2026-06-30',
      compare_as_of: null,
      assets: { label: 'Assets', rows: [{ code: '1010', name: 'Bank', amount: '1000.00' }], total: '1000.00' },
      liabilities: { label: 'Liabilities', rows: [], total: '0.00' },
      equity: { label: 'Equity', rows: [{ code: null, name: 'Current-year profit', amount: '1000.00' }], total: '1000.00' },
      total_liabilities_and_equity: '1000.00',
    })
    assert.ok(bsCsv.includes('Total liabilities and equity,1000.00'))
  })
})
