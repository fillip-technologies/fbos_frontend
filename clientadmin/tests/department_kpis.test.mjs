import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  orderPeriodsCoveringFirst,
  ownUnitResults,
  ragForAchievement,
  summarizeKpiResults,
  summarizeUnitBudgets,
} from '../src/features/management/departmentKpis.js'

describe('departmentKpis helpers', () => {
  it('rates achievement percentages using Scorecard thresholds (90 green, 70 amber)', () => {
    assert.equal(ragForAchievement(95), 'green')
    assert.equal(ragForAchievement(90), 'green')
    assert.equal(ragForAchievement(89.9), 'amber')
    assert.equal(ragForAchievement(70), 'amber')
    assert.equal(ragForAchievement(69.9), 'red')
    assert.equal(ragForAchievement(null), null)
  })

  it('summarizes KPI results and detects when no targets exist', () => {
    const empty = summarizeKpiResults([])
    assert.equal(empty.total, 0)
    assert.equal(empty.avgPct, null)
    assert.equal(empty.rag, null)
    assert.equal(empty.hasTargets, false)

    const noTargets = summarizeKpiResults([{ status: 'no_target', achievement_pct: null }])
    assert.equal(noTargets.hasTargets, false)
    assert.equal(noTargets.avgPct, null)

    const mixed = summarizeKpiResults([
      { status: 'green', achievement_pct: 100 },
      { status: 'amber', achievement_pct: 80 },
      { status: 'red', achievement_pct: 50 },
      { status: 'no_data', achievement_pct: null },
    ])
    assert.deepEqual(
      { total: mixed.total, comparable: mixed.comparable, avgPct: mixed.avgPct, rag: mixed.rag, green: mixed.green, amber: mixed.amber, red: mixed.red },
      { total: 4, comparable: 3, avgPct: 76.7, rag: 'amber', green: 1, amber: 1, red: 1 },
    )
  })

  it('puts the period covering today first (preferring quarter)', () => {
    const periods = [
      { id: 'y', period_type: 'year', start_date: '2026-04-01', end_date: '2027-03-31' },
      { id: 'q2', period_type: 'quarter', start_date: '2026-07-01', end_date: '2026-09-30' },
      { id: 'q3', period_type: 'quarter', start_date: '2026-10-01', end_date: '2026-12-31' },
    ]
    assert.deepEqual(orderPeriodsCoveringFirst(periods, '2026-12-16').map((p) => p.id), ['q3', 'y', 'q2'])
  })

  it('summarizes budgets scoped to the unit tree', () => {
    const summary = {
      currency: 'INR',
      budgets: [
        { budget_id: '1', scope_unit_id: 'eng', currency: 'INR', planned: 100, approved: 100, actual: 60 },
        { budget_id: '2', scope_unit_id: 'be', currency: 'INR', planned: 50, approved: 50, actual: 15 },
        { budget_id: '3', scope_unit_id: 'sales', currency: 'INR', planned: 200, approved: 200, actual: 100 },
      ],
    }
    const res = summarizeUnitBudgets(summary, new Set(['eng', 'be']))
    assert.deepEqual(
      { count: res.count, planned: res.planned, approved: res.approved, actual: res.actual, usedPct: res.usedPct },
      { count: 2, planned: 150, approved: 150, actual: 75, usedPct: 50 },
    )
  })

  it("keeps a unit's own results, not a person's filed under the unit", () => {
    const rows = [
      { id: 'a', scope: { unit_id: 'eng', vertical_id: null, user_id: null } },
      { id: 'b', scope: { unit_id: 'eng', vertical_id: 'v1', user_id: null } },
      { id: 'c', scope: { unit_id: 'eng', vertical_id: null, user_id: 'asha' } },
      { id: 'd', scope: { unit_id: 'be', vertical_id: null, user_id: null } },
    ]
    assert.deepEqual(ownUnitResults(rows, 'eng').map((r) => r.id), ['a', 'b'])
  })

  it('flags budgets in more than one currency', () => {
    const res = summarizeUnitBudgets(
      { currency: 'INR', budgets: [
        { budget_id: '1', scope_unit_id: 'eng', currency: 'INR', planned: 1, approved: 1, actual: 1 },
        { budget_id: '2', scope_unit_id: 'eng', currency: 'USD', planned: 1, approved: 1, actual: 1 },
      ] },
      new Set(['eng']),
    )
    assert.equal(res.mixedCurrencies, true)
  })
})
