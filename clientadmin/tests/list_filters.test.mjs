// The date presets of the money lists' filter bar (customers/components/ListFilters.jsx).
import { describe, it } from 'node:test'
import assert from 'node:assert'

const { rangeDates } = await import('../src/features/customers/listFilters.js')

describe('rangeDates', { skip: !rangeDates && 'JSX file can not be imported by node' }, () => {
  const day = new Date(2026, 11, 4) // 4 Dec 2026
  it('this and last month', () => {
    assert.deepEqual(rangeDates('this_month', '', '', day), { from: '2026-12-01', to: '2026-12-31' })
    assert.deepEqual(rangeDates('last_month', '', '', day), { from: '2026-11-01', to: '2026-11-30' })
  })
  it('quarter, 90 days and the Indian financial year', () => {
    assert.deepEqual(rangeDates('this_quarter', '', '', day), { from: '2026-10-01', to: '2026-12-31' })
    assert.deepEqual(rangeDates('last_90', '', '', day), { from: '2026-09-06', to: '2026-12-04' })
    assert.deepEqual(rangeDates('this_fy', '', '', day), { from: '2026-04-01', to: '2027-03-31' })
    assert.deepEqual(rangeDates('this_fy', '', '', new Date(2027, 1, 10)), { from: '2026-04-01', to: '2027-03-31' })
  })
  it('custom keeps what was typed; none sends nothing', () => {
    assert.deepEqual(rangeDates('custom', '2026-01-01', '2026-01-31', day), { from: '2026-01-01', to: '2026-01-31' })
    assert.deepEqual(rangeDates('', 'x', 'y', day), { from: '', to: '' })
  })
})
