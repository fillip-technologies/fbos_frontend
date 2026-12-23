import { describe, it } from 'node:test'
import assert from 'node:assert'

import { COMMERCIAL_GROUPS, CORPORATE_GROUPS, CUSTOMER_GROUPS, GOVERNANCE_GROUPS, MONEY_GROUPS, PROJECT_GROUPS, TECHNOLOGY_GROUPS, pathsOf, sectionsFor, sidebarRows } from '../src/app/settingsMenu.js'

const page = (to) => ({ to, label: to.slice(1) })
const shape = (rows) => rows.map((r) => r.heading ?? r.label)

describe('grouped sections', () => {
  it('lists each page once across the enterprise groups', () => {
    const all = [GOVERNANCE_GROUPS, COMMERCIAL_GROUPS, MONEY_GROUPS, PROJECT_GROUPS, CORPORATE_GROUPS, TECHNOLOGY_GROUPS, CUSTOMER_GROUPS].flatMap(pathsOf)
    assert.equal(new Set(all).size, all.length)
  })

  it('shows only the headings and pages the person may open', () => {
    const rows = sidebarRows([page('/invoices'), page('/banking'), page('/tax-setup')], MONEY_GROUPS)
    assert.deepEqual(shape(rows), ['Sales', 'invoices', 'Banking', 'banking', 'Settings', 'tax-setup'])
  })

  it('never hides a new page, and leaves a plain section alone', () => {
    assert.deepEqual(shape(sidebarRows([page('/brand-new')], TECHNOLOGY_GROUPS)), ['Security & Compliance', 'brand-new'])
    assert.deepEqual(shape(sidebarRows([page('/leads'), page('/customers')])), ['leads', 'customers'])
  })

  it('gathers every money page under Money with no duplicates and keeps /offerings in Commercial', () => {
    assert.deepEqual(MONEY_GROUPS.map((g) => g.label), [
      'Overview', 'Sales', 'Purchases', 'Banking', 'Accounting', 'Reports', 'Settings',
    ])
    const moneyPaths = pathsOf(MONEY_GROUPS)
    for (const expected of [
      '/money', '/money/reports',
      '/invoices', '/billing-schedules', '/payments', '/collections', '/subscriptions', '/retainers',
      '/bills', '/recurring-bills', '/pay-bills', '/vendor-credits', '/expenses', '/vendors', '/service-providers',
      '/banking', '/books', '/investments', '/statutory-payments',
      '/subscriptions/reports', '/tax-reports', '/finance-setup', '/tax-setup', '/accountant-access',
    ]) {
      assert.ok(moneyPaths.includes(expected), `missing ${expected}`)
    }
    assert.ok(pathsOf(COMMERCIAL_GROUPS).includes('/offerings'))
    assert.ok(!pathsOf(COMMERCIAL_GROUPS).includes('/retainers'))
    assert.ok(!pathsOf(TECHNOLOGY_GROUPS).includes('/client-services'))
    assert.ok(!CORPORATE_GROUPS.some((g) => g.label === 'Finance & Accounts' || g.label === 'Suppliers & subscriptions'))
    assert.ok(pathsOf(CORPORATE_GROUPS).includes('/people/payroll'))
  })
})

describe('who comes first', () => {
  const sections = [
    { id: 'work', startsOpen: true, paths: ['/', '/team-dashboard', '/ceo', '/tasks', '/approvals'] },
    { id: 'sales', paths: ['/leads'] },
    { id: 'settings', paths: ['/custom-fields'] },
    { id: 'help', paths: ['/guide'] },
  ]

  it('starts a leader with the dashboards and approvals, self-service folded near the end', () => {
    const made = sectionsFor(sections, [page('/ceo')])
    assert.deepEqual(made.map((s) => s.id), ['overview', 'sales', 'work', 'settings', 'help'])
    assert.deepEqual(made[0].paths, ['/ceo', '/', '/team-dashboard', '/approvals'])
    assert.deepEqual(made.filter((s) => s.startsOpen).map((s) => s.id), ['overview'])
    assert.deepEqual(made.flatMap((s) => s.paths).sort(), sections.flatMap((s) => s.paths).sort())
  })

  it('leaves everyone else with their own work first', () => {
    assert.equal(sectionsFor(sections, [page('/tasks')]), sections)
  })
})
