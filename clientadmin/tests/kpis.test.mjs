// KPIs & targets: the rules the KPI, target, value and goal forms follow before calling Management.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import {
  companyThresholds,
  isEnteredByHand,
  kpiCodeFrom,
  kpiFormProblem,
  kpiFormula,
  kpiValue,
  measurementDimensions,
  scopeKind,
  scopeLabel,
  sortTargets,
  targetActions,
  targetProblem,
  thresholdProblem,
} from '../src/features/management/kpis.js'
import { goalDescendants, goalKpiProblem, sameGoalKpis } from '../src/features/management/utils.js'

const who = (codes) => ({ user_type: 'member', permissions: codes })

describe('KPI page access', () => {
  it('opens with any one of KPI, target or result read', () => {
    assert.equal(hasAccess(who(['management.kpi.read']), ACCESS.kpiPage), true)
    assert.equal(hasAccess(who(['management.kpi_target.read']), ACCESS.kpiPage), true)
    assert.equal(hasAccess(who(['management.result.read']), ACCESS.kpiPage), true)
    assert.equal(hasAccess(who(['management.goal.read']), ACCESS.kpiPage), false)
  })
})

describe('KPI form', () => {
  it('makes a code from the name', () => {
    assert.equal(kpiCodeFrom('  New customers won (monthly) '), 'NEW_CUSTOMERS_WON_MONTHLY')
    assert.equal(kpiCodeFrom(''), '')
    assert.equal(kpiCodeFrom('x'.repeat(150)).length, 100)
  })

  it('sends a formula only where the API needs one', () => {
    assert.equal(kpiFormula({ aggregation: 'sum' }), null)
    assert.deepEqual(kpiFormula({ aggregation: 'count_distinct', distinctOn: 'client_id' }), { distinct_on: 'client_id' })
    assert.deepEqual(kpiFormula({ aggregation: 'ratio', numerator: 'A', denominator: 'B', scale: '100' }), { numerator: 'A', denominator: 'B', scale: 100 })
    assert.deepEqual(kpiFormula({ aggregation: 'ratio', numerator: 'A', denominator: 'B', scale: '1' }), { numerator: 'A', denominator: 'B' })
    assert.deepEqual(kpiFormula({ aggregation: 'ratio', numerator: 'A', denominator: 'B', scale: '' }), { numerator: 'A', denominator: 'B' })
  })

  it('stops incomplete KPIs before they are sent', () => {
    assert.equal(kpiFormProblem({ code: 'A', name: ' ', aggregation: 'sum' }), 'Give the KPI a name.')
    assert.equal(kpiFormProblem({ code: '', name: 'A', aggregation: 'sum' }), 'Give the KPI a code.')
    assert.equal(kpiFormProblem({ name: 'A', aggregation: 'sum' }), null) // editing: the code is not sent
    assert.equal(kpiFormProblem({ code: 'R', name: 'R', aggregation: 'ratio', numerator: 'A', denominator: '' }), 'Choose the two KPIs to divide.')
    assert.equal(kpiFormProblem({ code: 'R', name: 'R', aggregation: 'ratio', numerator: 'A', denominator: 'A' }), 'Divide two different KPIs.')
    assert.equal(kpiFormProblem({ code: 'R', name: 'R', aggregation: 'ratio', numerator: 'R', denominator: 'A' }), 'A KPI cannot divide itself.')
    assert.equal(kpiFormProblem({ code: 'C', name: 'C', aggregation: 'count_distinct', distinctOn: 'colour' }), 'Choose what to count.')
  })

  it('reads the company-wide colour levels, else the standard ones', () => {
    assert.deepEqual(companyThresholds({ thresholds: [] }), { id: null, green: 90, amber: 70, own: false })
    const kpi = { thresholds: [{ id: 'u', scope_unit_id: 'x', green_from_pct: 80, amber_from_pct: 50 }, { id: 'c', scope_unit_id: null, green_from_pct: 95, amber_from_pct: 75 }] }
    assert.deepEqual(companyThresholds(kpi), { id: 'c', green: 95, amber: 75, own: true })
  })

  it('needs green above amber', () => {
    assert.equal(thresholdProblem('90', '70'), null)
    assert.equal(thresholdProblem('70', '70'), 'On track must start above At risk.')
    assert.equal(thresholdProblem('', '70'), 'Enter both percentages.')
    assert.equal(thresholdProblem('1000', '70'), 'Use percentages from 0 to 999.')
  })

  it('knows which KPIs take values by hand', () => {
    assert.equal(isEnteredByHand({ aggregation: 'sum', sources: [] }), true)
    assert.equal(isEnteredByHand({ aggregation: 'ratio', sources: [] }), false)
    assert.equal(isEnteredByHand({ aggregation: 'sum', sources: [{ source_type: 'event', enabled: true }] }), false)
    assert.equal(isEnteredByHand({ aggregation: 'sum', sources: [{ source_type: 'event', enabled: false }] }), true)
  })
})

describe('targets', () => {
  it('names who a target is for', () => {
    const names = { unitName: (id) => ({ u1: 'Sales' })[id], personName: (id) => ({ p1: 'Asha' })[id] }
    assert.equal(scopeKind({}), 'company')
    assert.equal(scopeKind({ unit_id: 'u1' }), 'unit')
    assert.equal(scopeKind({ unit_id: 'u1', user_id: 'p1' }), 'person')
    assert.equal(scopeLabel({}, names), 'Whole company')
    assert.equal(scopeLabel({ unit_id: 'u1' }, names), 'Sales')
    assert.equal(scopeLabel({ user_id: 'p1' }, names), 'Asha')
    assert.equal(scopeLabel({ unit_id: 'gone' }, names), 'A unit')
  })

  it('lists company, then units, then people under each KPI', () => {
    const t = (name, scope, rev = 1) => ({ kpi: { name }, scope, revision_no: rev })
    const label = (s) => s.user_id || s.unit_id || ''
    const sorted = sortTargets([t('B', {}), t('A', { user_id: 'p' }), t('A', { unit_id: 'u' }), t('A', {})], label)
    assert.deepEqual(sorted.map((x) => `${x.kpi.name}:${scopeKind(x.scope)}`), ['A:company', 'A:unit', 'A:person', 'B:company'])
  })

  it('offers what the status allows', () => {
    assert.deepEqual(targetActions({ status: 'draft' }), ['edit', 'submit'])
    assert.deepEqual(targetActions({ status: 'approved' }), ['revise'])
    assert.deepEqual(targetActions({ status: 'pending_approval' }), [])
    assert.deepEqual(targetActions({ status: 'superseded' }), [])
  })

  it('checks the numbers, stretch in the better direction', () => {
    assert.equal(targetProblem('', ''), 'Enter the target.')
    assert.equal(targetProblem('100', ''), null)
    assert.equal(targetProblem('100', '120'), null)
    assert.equal(targetProblem('100', '80'), 'A stretch target should be harder than the target.')
    assert.equal(targetProblem('10', '8', 'lower_is_better'), null)
    assert.equal(targetProblem('10', '12', 'lower_is_better'), 'A stretch target should be harder than the target.')
    assert.equal(targetProblem('0', ''), null)
  })
})

describe('recorded values', () => {
  it('shows numbers with their unit', () => {
    assert.equal(kpiValue(null), '—')
    assert.equal(kpiValue(12.5, 'pct'), '12.5%')
    assert.equal(kpiValue(3, 'hours'), '3 h')
    assert.equal(kpiValue(0, 'count'), '0')
  })

  it('files a value only under what was chosen', () => {
    assert.deepEqual(measurementDimensions({}), {})
    assert.deepEqual(measurementDimensions({ unitId: 'u', userId: '' }), { unit_id: 'u' })
    assert.deepEqual(measurementDimensions({ unitId: 'u', userId: 'p' }), { unit_id: 'u', user_id: 'p' })
  })
})

describe('goal KPIs', () => {
  it('keeps a goal from sitting under itself or its sub-goals', () => {
    const goals = [{ id: 'a' }, { id: 'b', parent_goal_id: 'a' }, { id: 'c', parent_goal_id: 'b' }, { id: 'd' }]
    assert.deepEqual([...goalDescendants(goals, 'a')].sort(), ['a', 'b', 'c'])
    assert.deepEqual([...goalDescendants(goals, 'd')], ['d'])
  })

  it('checks weights and spots unchanged lists', () => {
    assert.equal(goalKpiProblem([{ weight: '1' }, { weight: '2.5' }]), null)
    assert.ok(goalKpiProblem([{ weight: '0' }]))
    assert.ok(goalKpiProblem([{ weight: '' }]))
    assert.ok(goalKpiProblem([{ weight: '1000' }]))
    assert.equal(sameGoalKpis([{ kpi_code: 'A', weight: 1 }, { kpi_code: 'B', weight: 2 }], [{ kpi_code: 'B', weight: 2 }, { kpi_code: 'A', weight: 1 }]), true)
    assert.equal(sameGoalKpis([{ kpi_code: 'A', weight: 1 }], [{ kpi_code: 'A', weight: 2 }]), false)
    assert.equal(sameGoalKpis([], []), true)
  })
})
