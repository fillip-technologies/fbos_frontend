import { describe, it } from 'node:test'
import assert from 'node:assert'

import { readiness, usableTemplates } from '../src/features/delivery/readiness.js'

const states = (steps) => steps.map((s) => s.state)
const task = (status, assignee, checklist = []) => ({ status, assignee, checklist })

describe('is a project ready', () => {
  it('with no template there is nothing to choose, so one has to be made', () => {
    const steps = readiness({ installed: false, templates: [], tasks: [] })
    assert.deepEqual(states(steps), ['missing', 'later', 'later', 'later'])
    assert.equal(steps[0].action, 'makeTemplate')
  })

  it('with templates it asks to choose one, by name', () => {
    const steps = readiness({ installed: false, templates: [{ name: 'Website' }, { name: 'SEO' }], tasks: [] })
    assert.equal(steps[0].action, 'choose')
    assert.equal(steps[0].text, 'Not chosen yet. Ready to use: Website, SEO.')
  })

  it('counts open tasks without a checklist or a person; finished ones are left alone', () => {
    const steps = readiness({
      installed: true, templates: [],
      tasks: [task('assigned', { id: 1 }, [{ text: 'a' }]), task('open', null), task('done', null)],
    })
    assert.deepEqual(states(steps), ['done', 'done', 'missing', 'missing'])
    assert.equal(steps[2].text, '1 of 2 open tasks have no checklist.')
    assert.equal(steps[3].text, '1 task with nobody doing it.')
  })

  it('does not ask for a template once work was added by hand', () => {
    const steps = readiness({ installed: false, templates: [], tasks: [task('assigned', { id: 1 }, [{ text: 'a' }])] })
    assert.deepEqual(states(steps), ['skipped', 'skipped', 'done', 'done'])
  })

  it("offers the published templates of the project's kind, its team's first", () => {
    const tpl = (code, unit, kind = 'project', published = 1) => ({ code, status: 'active', published_version_no: published, work_unit_type_code: kind, owning_unit: { id: unit } })
    const list = [tpl('other', 'u2'), tpl('ours', 'u1'), tpl('draft', 'u1', 'project', null), tpl('internal', 'u1', 'internal')]
    assert.deepEqual(usableTemplates(list, 'project', 'u1').map((x) => x.code), ['ours', 'other'])
  })
})
