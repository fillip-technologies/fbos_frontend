import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildAssigneeFields,
  buildAssigneeRule,
  defaultAssigneeConfig,
  describeAssigneeRule,
  isAssigneeConfigValid,
} from '../src/features/delivery/assigneeRules.js'

const U1 = '11111111-1111-4111-8111-111111111111'
const P1 = '22222222-2222-4222-8222-222222222222'
const POS1 = '33333333-3333-4333-8333-333333333333'

test('defaultAssigneeConfig parses named person and existing place rules', () => {
  const person = defaultAssigneeConfig({ personId: P1, owningUnitId: U1 })
  assert.equal(person.mode, 'person')
  assert.equal(person.personId, P1)
  assert.equal(person.unitId, U1)

  const legacy = defaultAssigneeConfig({ rule: { kind: 'position', position_id: POS1 }, owningUnitId: U1 })
  assert.equal(legacy.mode, 'role')
  assert.equal(legacy.roleType, 'position')
  assert.equal(legacy.positionId, POS1)
})

test('buildAssigneeFields builds clean payloads and clears rule when switching back to person', () => {
  const headFields = buildAssigneeFields({ mode: 'role', roleType: 'unit_head', unitId: '' }, { fallbackUnitId: U1 })
  assert.deepEqual(headFields, { assignee_rule: { type: 'unit_head', unit_id: U1 } })

  const mgrAssignee = buildAssigneeFields({
    mode: 'role',
    roleType: 'manager_of',
    managerUser: 'assignee',
    personId: P1,
  })
  assert.deepEqual(mgrAssignee, {
    assignee_rule: { type: 'manager_of', user: 'assignee' },
    assignee_user_id: P1,
  })

  const personClear = buildAssigneeFields(
    { mode: 'person', personId: P1 },
    { includeClearRule: true }
  )
  assert.deepEqual(personClear, { assignee_user_id: P1, assignee_rule: null })

  assert.equal(isAssigneeConfigValid({ mode: 'role', roleType: 'position', positionId: '' }), false)
  assert.equal(isAssigneeConfigValid({ mode: 'role', roleType: 'record_owner' }), true)
  assert.equal(buildAssigneeRule({ mode: 'role', roleType: 'record_owner' }).type, 'record_owner')
})

test('describeAssigneeRule formats readable labels', () => {
  assert.equal(
    describeAssigneeRule({ type: 'unit_head', unit_id: U1 }, { unitName: () => 'Growth Team' }),
    'Head of Growth Team'
  )
  assert.equal(
    describeAssigneeRule({ type: 'position', position_id: POS1 }, { positionName: () => 'SEO Lead' }),
    'Position: SEO Lead'
  )
  assert.equal(describeAssigneeRule({ type: 'manager_of', user: 'creator' }), "Creator's reporting manager")
  assert.equal(describeAssigneeRule({ type: 'record_owner' }), 'Owner of linked project or record')
})
