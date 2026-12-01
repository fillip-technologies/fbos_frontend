// A role in plain words: which everyday abilities a set of permission codes adds up to.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ABILITIES, abilitiesFor } from '../src/features/access/permissions.js'

const catalog = ABILITIES.flatMap((a) => a.codes)
const state = (rows, key) => rows.find((r) => r.key === key)?.state

describe('abilitiesFor', () => {
  it('says all, some or none for each everyday ability', () => {
    const rows = abilitiesFor(['delivery.task.write', 'revenue.invoice.write'], catalog)
    assert.equal(state(rows, 'tasks'), 'all')
    assert.equal(state(rows, 'billing'), 'some') // one of its three codes
    assert.equal(state(rows, 'review'), 'none')
  })

  it('needs every code of an ability to call it all', () => {
    const billing = ABILITIES.find((a) => a.key === 'billing').codes
    assert.equal(state(abilitiesFor(billing, catalog), 'billing'), 'all')
    assert.equal(state(abilitiesFor(billing.slice(1), catalog), 'billing'), 'some')
  })

  it('leaves out an ability the catalog has no code for, and ignores codes it lacks', () => {
    const rows = abilitiesFor(['delivery.task.write'], ['delivery.task.write'])
    assert.deepEqual(rows.map((r) => r.key), ['tasks'])
    const partial = abilitiesFor(['delivery.template.manage'], ['delivery.template.manage', 'delivery.workflow.manage'])
    assert.equal(state(partial, 'setup'), 'some')
    assert.deepEqual(partial.find((r) => r.key === 'setup').codes, ['delivery.template.manage', 'delivery.workflow.manage'])
  })

  it('shows a role with no permissions as nothing ticked', () => {
    const rows = abilitiesFor([], catalog)
    assert.ok(rows.every((r) => r.state === 'none'))
  })

  it('accepts a Set as well as a list, and has unique keys and labels', () => {
    assert.equal(state(abilitiesFor(new Set(['delivery.task.review']), catalog), 'review'), 'all')
    assert.equal(new Set(ABILITIES.map((a) => a.key)).size, ABILITIES.length)
    assert.equal(new Set(ABILITIES.map((a) => a.label)).size, ABILITIES.length)
  })
})

describe('peopleAccess', async () => {
  const { peopleAccess } = await import('../src/features/access/permissions.js')
  const users = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
  const perms = {
    a: [{ code: 'delivery.task.write', source_role: 'team_lead' }, { code: 'delivery.task.review', source_role: 'team_lead' }],
    b: [{ code: 'revenue.invoice.write', source_role: null }],
  }

  it('shows each person’s roles, abilities and whether some access was given directly', () => {
    const rows = peopleAccess(users, perms, catalog, { team_lead: 'Team Lead' })
    assert.deepEqual(rows[0].roles, ['Team Lead'])
    assert.equal(rows[0].extra, false)
    assert.deepEqual(rows[0].abilities.map((a) => a.key), ['tasks', 'review'])
    assert.deepEqual(rows[1].roles, [])
    assert.equal(rows[1].extra, true)
    assert.equal(rows[1].abilities[0].state, 'some') // one of three billing codes
  })

  it('never shows a person whose access could not be read as having nothing', () => {
    const rows = peopleAccess(users, perms, catalog)
    assert.equal(rows[2].loaded, false)
    assert.deepEqual(rows[2].abilities, [])
  })

  it('a person with an empty permission list is loaded and has only the basics', () => {
    const rows = peopleAccess([{ id: 'z' }], { z: [] }, catalog)
    assert.equal(rows[0].loaded, true)
    assert.deepEqual(rows[0].abilities, [])
  })
})
