import { describe, it } from 'node:test'
import assert from 'node:assert'

import { manualTeamRows, teamHoursText, teamSourceText } from '../src/features/delivery/projectTeam.js'

describe('project team', () => {
  it('names how each person is on the team', () => {
    assert.equal(teamSourceText(['manager']), 'Manager')
    assert.equal(teamSourceText(['manual', 'tasks']), 'Added · From tasks')
    assert.equal(teamSourceText([]), '')
  })

  it('shows logged time as minutes or hours', () => {
    assert.equal(teamHoursText(0), '—')
    assert.equal(teamHoursText(null), '—')
    assert.equal(teamHoursText(45), '45 min')
    assert.equal(teamHoursText(90), '1.5 h')
    assert.equal(teamHoursText(600), '10 h')
  })

  it('edits only the people added by hand', () => {
    const team = [
      { user: { id: 'boss' }, sources: ['manager'] },
      { user: { id: 'lead' }, sources: ['manual', 'tasks'], member_role: 'lead', allocation_pct: 50 },
      { user: { id: 'doer' }, sources: ['tasks'], member_role: null, allocation_pct: null },
    ]
    assert.deepEqual(manualTeamRows(team), [{ user_id: 'lead', member_role: 'lead', allocation_pct: 50 }])
    assert.deepEqual(manualTeamRows(undefined), [])
  })
})
