// Tests for the CEO Command Center Departments tab helpers.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  DEPARTMENT_COLUMNS,
  SOURCE_TOOLTIPS,
  columnTooltip,
  compareWorstFirst,
  formatDepartmentValue,
  isColumnUnavailable,
  nextDepartmentSort,
  sortDepartments,
  unavailableSources,
} from '../src/features/ceo/departments.js'

describe('worst-first department sorting', () => {
  const rows = [
    { unit_id: 'healthy', name: 'Operations', overdue: 0, time_limit_met_pct: 95, open_tasks: 5, budget_spent_pct: 40 },
    { unit_id: 'slow', name: 'Engineering', overdue: 3, time_limit_met_pct: 80, open_tasks: 12, budget_spent_pct: 90 },
    { unit_id: 'worse_pct', name: 'Support', overdue: 3, time_limit_met_pct: 60, open_tasks: 8, budget_spent_pct: null },
    { unit_id: 'missing', name: 'Finance', overdue: null, time_limit_met_pct: null, open_tasks: null, budget_spent_pct: 75 },
  ]

  it('orders most overdue first, breaking ties by lowest time-limit met %, with nulls last', () => {
    const sorted = sortDepartments(rows)
    assert.deepStrictEqual(
      sorted.map((r) => r.unit_id),
      ['worse_pct', 'slow', 'healthy', 'missing'],
    )
  })

  it('keeps null cells last regardless of sort direction', () => {
    const asc = sortDepartments(rows, { key: 'budget_spent_pct', dir: 'asc' })
    assert.deepStrictEqual(
      asc.map((r) => r.unit_id),
      ['healthy', 'missing', 'slow', 'worse_pct'],
    )
    const desc = sortDepartments(rows, { key: 'budget_spent_pct', dir: 'desc' })
    assert.deepStrictEqual(
      desc.map((r) => r.unit_id),
      ['slow', 'missing', 'healthy', 'worse_pct'],
    )
  })

  it('sorts department names alphabetically and toggles direction', () => {
    const first = nextDepartmentSort({ key: 'worst', dir: 'desc' }, 'name')
    assert.deepStrictEqual(first, { key: 'name', dir: 'asc' })
    const sorted = sortDepartments(rows, first)
    assert.deepStrictEqual(
      sorted.map((r) => r.name),
      ['Engineering', 'Finance', 'Operations', 'Support'],
    )
    const second = nextDepartmentSort(first, 'name')
    assert.deepStrictEqual(second, { key: 'name', dir: 'desc' })
  })

  it('compareWorstFirst orders non-null over null', () => {
    assert.ok(compareWorstFirst({ overdue: 0, time_limit_met_pct: 100 }, { overdue: null }) < 0)
  })
})

describe('source unavailability tooltips and formatting', () => {
  const sources = {
    delivery: { available: true, reason: null },
    management: { available: false, reason: 'no_access' },
    people: { available: true, reason: null },
    budget: { available: false, reason: 'not_set_up' },
  }

  it('explains unavailable columns via header tooltip and marks them unavailable', () => {
    const kpiCol = DEPARTMENT_COLUMNS.find((c) => c.key === 'kpi_average_pct')
    const budgetCol = DEPARTMENT_COLUMNS.find((c) => c.key === 'budget_spent_pct')
    const openCol = DEPARTMENT_COLUMNS.find((c) => c.key === 'open_tasks')

    assert.strictEqual(isColumnUnavailable(kpiCol, sources), true)
    assert.strictEqual(columnTooltip(kpiCol, sources), SOURCE_TOOLTIPS.no_access)

    assert.strictEqual(isColumnUnavailable(budgetCol, sources), true)
    assert.strictEqual(columnTooltip(budgetCol, sources), SOURCE_TOOLTIPS.not_set_up)

    assert.strictEqual(isColumnUnavailable(openCol, sources), false)
    assert.strictEqual(columnTooltip(openCol, sources), null)
  })

  it('lists unavailable sources cleanly', () => {
    assert.deepStrictEqual(
      unavailableSources(sources).map((s) => [s.key, s.reason]),
      [
        ['management', 'no_access'],
        ['budget', 'not_set_up'],
      ],
    )
  })

  it('formats numbers, percentages, nulls, and hidden columns as em-dash', () => {
    assert.strictEqual(formatDepartmentValue(84.5, 'pct', false), '84.5%')
    assert.strictEqual(formatDepartmentValue(90.0, 'pct', false), '90%')
    assert.strictEqual(formatDepartmentValue(1200, 'number', false), '1,200')
    assert.strictEqual(formatDepartmentValue(null, 'pct', false), '—')
    assert.strictEqual(formatDepartmentValue(75, 'pct', true), '—')
  })
})
