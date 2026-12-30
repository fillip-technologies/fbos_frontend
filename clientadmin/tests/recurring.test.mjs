import assert from 'node:assert/strict'
import test from 'node:test'
import { billTimingLabel, daysUntil, monthLabel, monthlyValue, periodLabel, renewalBadge, renewalBadgeClass, sourceLabel } from '../src/features/recurring/rules.js'

test('periodLabel and sourceLabel return human labels', () => {
  assert.equal(periodLabel('month'), 'Monthly')
  assert.equal(periodLabel('quarter'), 'Quarterly')
  assert.equal(periodLabel('half_year'), 'Half-yearly')
  assert.equal(periodLabel('year'), 'Yearly')
  assert.equal(periodLabel('one_time'), 'One-time')
  assert.equal(sourceLabel('contract_term'), 'Contract')
  assert.equal(sourceLabel('client_service'), 'Client service')
})

test('monthlyValue normalizes recurring periods and excludes one_time/other', () => {
  assert.equal(monthlyValue('12000.00', 'year'), 1000)
  assert.equal(monthlyValue('6000.00', 'half_year'), 1000)
  assert.equal(monthlyValue('3000.00', 'quarter'), 1000)
  assert.equal(monthlyValue('1000.00', 'month'), 1000)
  assert.equal(monthlyValue('5000.00', 'one_time'), 0)
  assert.equal(monthlyValue('5000.00', 'other'), 0)
  assert.equal(monthlyValue(null, 'month'), 0)
})

test('daysUntil and renewalBadge classify overdue, today, urgent, soon and ok', () => {
  assert.equal(daysUntil('2026-04-10', '2026-04-10'), 0)
  assert.deepEqual(renewalBadge('2026-04-08', '2026-04-10'), { days: -2, tone: 'bad', label: '2d overdue' })
  assert.deepEqual(renewalBadge('2026-04-10', '2026-04-10'), { days: 0, tone: 'bad', label: 'Due today' })
  assert.deepEqual(renewalBadge('2026-04-15', '2026-04-10'), { days: 5, tone: 'warn', label: 'In 5d' })
  assert.deepEqual(renewalBadge('2026-04-30', '2026-04-10'), { days: 20, tone: 'info', label: 'In 20d' })
  assert.deepEqual(renewalBadge('2026-06-10', '2026-04-10'), { days: 61, tone: 'muted', label: 'In 61d' })
  assert.equal(renewalBadge(null, '2026-04-10'), null)
})

test('billTimingLabel, monthLabel and renewalBadgeClass format values for display', () => {
  assert.equal(billTimingLabel('advance'), 'Advance')
  assert.equal(billTimingLabel('arrears'), 'Arrears')
  assert.equal(billTimingLabel(''), '—')

  assert.equal(monthLabel('2026-12'), 'Dec 2026')
  assert.equal(monthLabel('2026-01-15'), 'Jan 2026')
  assert.equal(monthLabel(''), '—')

  assert.equal(renewalBadgeClass('bad'), 'red')
  assert.equal(renewalBadgeClass('warn'), 'amber')
  assert.equal(renewalBadgeClass('info'), 'open')
  assert.equal(renewalBadgeClass('muted'), 'inactive')
})
