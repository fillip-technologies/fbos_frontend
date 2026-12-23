import { describe, it } from 'node:test'
import assert from 'node:assert'

import { PROJECT_PHASES, projectTabs } from '../src/features/delivery/projectTabs.js'

describe('project tabs by phase', () => {
  it('keeps all fifteen tabs, each in one phase', () => {
    const keys = PROJECT_PHASES.flatMap(([, tabs]) => tabs.map(([key]) => key))
    assert.equal(keys.length, 15)
    assert.equal(new Set(keys).size, 15)
  })

  it('shows the Months tab only for ongoing work', () => {
    assert.equal(projectTabs('months').tab, 'overview')
    const shown = projectTabs('months', { ongoing: true })
    assert.equal(shown.tab, 'months')
    assert.equal(shown.phase.label, 'Monitoring')
  })

  it('shows the Money tab only to who may see project money, on any project', () => {
    assert.equal(projectTabs('money').tab, 'overview')
    const shown = projectTabs('money', { money: true })
    assert.equal(shown.tab, 'money')
    assert.equal(shown.phase.label, 'Monitoring')
  })

  it('shows the credentials tab only when credentials access is enabled', () => {
    assert.equal(projectTabs('credentials').tab, 'overview')
    const shown = projectTabs('credentials', { credentials: true })
    assert.equal(shown.tab, 'credentials')
    assert.equal(shown.phase.label, 'Execution')
  })

  it('opens the phase of the asked tab', () => {
    const { phase, tab } = projectTabs('risks')
    assert.equal(phase.label, 'Monitoring')
    assert.equal(tab, 'risks')
  })

  it('hides what this project lacks and falls back to the overview', () => {
    const { phases, tab } = projectTabs('workstreams', { workstream: true })
    assert.equal(tab, 'overview')
    assert.ok(!phases.some((p) => p.tabs.some(([key]) => key === 'workstreams' || key === 'services')))
    assert.equal(projectTabs('services', { services: true }).tab, 'services')
    assert.equal(projectTabs(null).tab, 'overview')
  })

  it('opens the Work tab for the old Plan, Milestones, Tasks and Board addresses', () => {
    for (const old of ['plan', 'milestones', 'tasks', 'board']) assert.equal(projectTabs(old).tab, 'work')
  })

  it('labels the services tab as Subscriptions', () => {
    const tab = PROJECT_PHASES.flatMap(([, tabs]) => tabs).find(([key]) => key === 'services')
    assert.deepEqual(tab, ['services', 'Subscriptions'])
  })
})
