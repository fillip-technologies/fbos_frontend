import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CUSTOM_RANGE, EMPTY_FILTERS, departmentOptions, followCompany, departmentStatuses, filterCount, filterDepartments, filterProjects,
  narrowsRows, periodOf, periodProblem, projectStatuses, settleFilters, unitsUnder,
} from '../src/features/ceo/filters.js'

const today = new Date(2026, 11, 23)
const f = (over) => ({ ...EMPTY_FILTERS, ...over })

test('the period is a preset or the two dates typed in', () => {
  assert.deepEqual(periodOf(f({ range: 'this_month' }), today), { from: '2026-12-01', to: '2026-12-23' })
  assert.deepEqual(periodOf(f({ range: CUSTOM_RANGE, from: '2026-11-03', to: '2026-11-20' }), today), { from: '2026-11-03', to: '2026-11-20' })
  assert.equal(periodProblem(f({ range: 'last_month' })), null)
  assert.equal(periodProblem(f({ range: CUSTOM_RANGE, from: '2026-11-03' })), 'Pick both dates.')
  assert.equal(periodProblem(f({ range: CUSTOM_RANGE, from: '2026-11-20', to: '2026-11-03' })), 'The start date is after the end date.')
})

test('typed dates cover at most what the gateway accepts: 1,098 days', () => {
  const problem = (from, to) => periodProblem(f({ range: CUSTOM_RANGE, from, to }))
  assert.equal(problem('2024-01-01', '2027-01-02'), null) // 1,098 days, both ends counted
  assert.equal(problem('2024-01-01', '2027-01-03'), 'Pick at most 3 years at a time.')
  assert.equal(problem('2017-01-01', '2026-12-25'), 'Pick at most 3 years at a time.')
})

test('departments: at risk with a red KPI or over budget, delayed with overdue work', () => {
  assert.deepEqual(departmentStatuses({ kpis_red: 1, overdue: 0 }), ['at_risk'])
  assert.deepEqual(departmentStatuses({ budget_spent_pct: 104 }), ['at_risk'])
  assert.deepEqual(departmentStatuses({ overdue: 3, kpis_red: null }), ['delayed'])
  assert.deepEqual(departmentStatuses({ overdue: 0, kpis_red: 0, budget_spent_pct: 100 }), [])
})

test('projects: at risk when amber, delayed when red or past the end date', () => {
  assert.deepEqual(projectStatuses({ health: 'amber', planned_end: '2027-01-10' }, today), ['at_risk'])
  assert.deepEqual(projectStatuses({ health: 'red' }, today), ['delayed'])
  assert.deepEqual(projectStatuses({ health: 'green', planned_end: '2026-12-01' }, today), ['delayed'])
  assert.deepEqual(projectStatuses({ health: 'green', planned_end: '2026-12-01', ongoing: true }, today), [])
})

const rows = [
  { organization_id: 'a', unit_id: 'sales', name: 'Sales', overdue: 2, kpis_red: 0 },
  { organization_id: 'a', unit_id: 'tech', name: 'Technology', overdue: 0, kpis_red: 1 },
  { organization_id: 'b', unit_id: 'ops', name: 'Operations', overdue: 0, kpis_red: 0 },
]

test('department rows narrow by company, department, search and status', () => {
  const names = (list) => list.map((r) => r.name)
  assert.deepEqual(names(filterDepartments(rows, f())), ['Sales', 'Technology', 'Operations'])
  assert.deepEqual(names(filterDepartments(rows, f({ company: 'a' }))), ['Sales', 'Technology'])
  assert.deepEqual(names(filterDepartments(rows, f({ unit: 'ops' }))), ['Operations'])
  assert.deepEqual(names(filterDepartments(rows, f({ q: 'tech' }))), ['Technology'])
  assert.deepEqual(names(filterDepartments(rows, f({ status: ['delayed'] }))), ['Sales'])
  assert.deepEqual(names(filterDepartments(rows, f({ status: ['at_risk', 'delayed'] }))), ['Sales', 'Technology'])
  assert.deepEqual(names(departmentOptions(rows, 'a')), ['Sales', 'Technology'])
  assert.deepEqual(names(departmentOptions(rows, '')), ['Operations', 'Sales', 'Technology'])
})

test('projects narrow by the department and the teams under it', () => {
  const units = [{ id: 'tech' }, { id: 'web', parent_id: 'tech' }, { id: 'web-ui', parent_id: 'web' }, { id: 'sales' }]
  const under = unitsUnder(units, 'tech')
  assert.deepEqual([...under].sort(), ['tech', 'web', 'web-ui'])
  const projects = [
    { id: 1, name: 'Portal', code: 'P-1', owning_unit_id: 'web-ui', health: 'amber' },
    { id: 2, name: 'CRM rollout', code: 'P-2', owning_unit_id: 'tech', health: 'red' },
    { id: 3, name: 'Fair stall', code: 'P-3', owning_unit_id: 'sales', health: 'amber' },
  ]
  const ids = (list) => list.map((p) => p.id)
  assert.deepEqual(ids(filterProjects(projects, f({ unit: 'tech' }), { underUnit: under, today })), [1, 2])
  assert.deepEqual(ids(filterProjects(projects, f({ unit: 'tech' }), { today })), [2], 'without the units only its own projects')
  assert.deepEqual(ids(filterProjects(projects, f({ status: ['at_risk'] }), { today })), [1, 3])
  assert.deepEqual(ids(filterProjects(projects, f({ q: 'p-2' }), { today })), [2])
})

test('Apply trims the search, fills the dates and picks the department\'s company', () => {
  const settled = settleFilters(f({ q: '  sales ', unit: 'ops', status: ['delayed', 'at_risk'], range: 'last_month' }), rows, today)
  assert.equal(settled.q, 'sales')
  assert.equal(settled.company, 'b')
  assert.deepEqual(settled.status, ['at_risk', 'delayed'])
  assert.deepEqual([settled.from, settled.to], ['2026-11-01', '2026-11-30'])
  assert.equal(narrowsRows(settled), true)
  assert.equal(narrowsRows(f({ range: 'last_month' })), false)
  assert.equal(filterCount(settled), 4)
  assert.equal(filterCount(f({ deliveryStatus: 'failed' })), 1)
})

test('the filters follow the company the top bar moves to', () => {
  const picked = f({ company: 'a', unit: 'sales' })
  assert.equal(followCompany(picked, 'a', rows), picked)
  assert.deepEqual(followCompany(picked, 'b', rows), { ...picked, company: 'b', unit: '' })
  assert.deepEqual(followCompany(f(), 'b', rows), f(), 'all companies stays all companies')
})
