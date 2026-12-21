import { describe, it } from 'node:test'
import assert from 'node:assert'

import { COMMERCIAL_GROUPS, CORPORATE_GROUPS, CUSTOMER_GROUPS, GOVERNANCE_GROUPS, PROJECT_GROUPS, TECHNOLOGY_GROUPS, pathsOf, sectionsFor, sidebarRows } from '../src/app/settingsMenu.js'

const page = (to) => ({ to, label: to.slice(1) })
const shape = (rows) => rows.map((r) => r.heading ?? r.label)

describe('grouped sections', () => {
  it('lists each page once across the enterprise groups', () => {
    const all = [GOVERNANCE_GROUPS, COMMERCIAL_GROUPS, PROJECT_GROUPS, CORPORATE_GROUPS, TECHNOLOGY_GROUPS, CUSTOMER_GROUPS].flatMap(pathsOf)
    assert.equal(new Set(all).size, all.length)
  })

  it('shows only the headings and pages the person may open', () => {
    const rows = sidebarRows([page('/invoices'), page('/users')], CORPORATE_GROUPS)
    assert.deepEqual(shape(rows), ['2. People', 'users', 'Finance & Accounts', 'invoices'])
  })

  it('never hides a new page, and leaves a plain section alone', () => {
    assert.deepEqual(shape(sidebarRows([page('/brand-new')], TECHNOLOGY_GROUPS)), ['Security & Compliance', 'brand-new'])
    assert.deepEqual(shape(sidebarRows([page('/leads'), page('/customers')])), ['leads', 'customers'])
  })

  it('places Suppliers & subscriptions under Corporate Management and removes /client-services from Technology', () => {
    const group = CORPORATE_GROUPS.find((g) => g.label === 'Suppliers & subscriptions')
    assert.deepEqual(group?.paths, ['/service-providers', '/subscriptions', '/subscriptions/reports'])
    assert.ok(!pathsOf(TECHNOLOGY_GROUPS).includes('/client-services'))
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
