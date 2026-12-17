import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addStep,
  buildPolicyUpdateBody,
  canAcknowledgePolicy,
  canEditPolicyMetadata,
  canEditPolicyText,
  canPublishPolicy,
  canSeePolicyHistory,
  isReviewOverdue,
  mergeLinkedPolicies,
  moveStep,
  policiesLinkedToTarget,
  previousDayIso,
  removeStep,
  splitAcknowledgementStatus,
  validateAndNormalizeSteps,
} from '../src/features/policies/policies.js'

const manager = { id: 'u-mgr', permissions: ['insight.policy.read', 'insight.policy.manage', 'insight.policy.acknowledge'] }
const owner = { id: 'u-owner', permissions: ['insight.policy.read', 'insight.policy.acknowledge'] }
const member = { id: 'u-mem', permissions: ['insight.policy.read', 'insight.policy.acknowledge'], home_unit: { id: 'unit-team' } }

test('who may edit what and see history', () => {
  const activeNoDraft = {
    id: 'p1',
    status: 'active',
    owner_user_id: owner.id,
    versions: [{ version_no: 1, status: 'published' }],
  }
  assert.equal(canEditPolicyMetadata(activeNoDraft, manager), true)
  assert.equal(canEditPolicyText(activeNoDraft, manager), false)
  assert.equal(canPublishPolicy(activeNoDraft, manager), false)
  assert.equal(canEditPolicyMetadata(activeNoDraft, owner), false)
  assert.equal(canSeePolicyHistory(activeNoDraft, owner), true)
  assert.equal(canSeePolicyHistory(activeNoDraft, member), false)

  const activeWithDraftV2 = {
    ...activeNoDraft,
    versions: [
      { version_no: 2, status: 'draft' },
      { version_no: 1, status: 'published' },
    ],
  }
  assert.equal(canEditPolicyText(activeWithDraftV2, manager), true)
  assert.equal(canPublishPolicy(activeWithDraftV2, manager), true)

  const retired = { ...activeWithDraftV2, status: 'retired' }
  assert.equal(canEditPolicyMetadata(retired, manager), false)
  assert.equal(canEditPolicyText(retired, manager), false)
  assert.equal(canPublishPolicy(retired, manager), false)
})

test('buildPolicyUpdateBody leaves versioned text out unless editText is true', () => {
  const form = {
    title: '  Updated Title  ',
    kind: 'sop',
    owner_user_id: 'u-owner',
    owner_unit_id: '',
    audience_unit_ids: ['u1'],
    acknowledgement_required: true,
    category: 'ops',
    summary: 'New summary',
    content: 'New content',
    steps: [{ no: 1, title: 'Step 1', detail: '', role: 'Lead' }],
    effective_from: '2026-12-17',
    review_by: '2027-06-01',
  }

  const metaOnly = buildPolicyUpdateBody(form, { editText: false })
  assert.equal(metaOnly.problem, null)
  assert.deepEqual(Object.keys(metaOnly.body).sort(), [
    'acknowledgement_required',
    'audience_unit_ids',
    'owner_unit_id',
    'owner_user_id',
    'title',
  ])
  assert.equal(metaOnly.body.title, 'Updated Title')

  const full = buildPolicyUpdateBody(form, { editText: true })
  assert.equal(full.problem, null)
  assert.equal(full.body.summary, 'New summary')
  assert.deepEqual(full.body.steps, [{ no: 1, title: 'Step 1', detail: null, role: 'Lead' }])
})

test('steps add, remove, reorder, and normalize', () => {
  let steps = addStep([])
  steps = addStep(steps)
  steps = addStep(steps)
  steps[0].title = 'First'
  steps[1].title = 'Second'
  steps[2].title = 'Third'

  const movedDown = moveStep(steps, 0, 1)
  assert.deepEqual(movedDown.map((s) => [s.no, s.title]), [
    [1, 'Second'],
    [2, 'First'],
    [3, 'Third'],
  ])

  const movedUp = moveStep(movedDown, 2, -1)
  assert.deepEqual(movedUp.map((s) => [s.no, s.title]), [
    [1, 'Second'],
    [2, 'Third'],
    [3, 'First'],
  ])

  // Out-of-bounds move is a no-op
  assert.deepEqual(moveStep(movedUp, 0, -1), movedUp)

  const removed = removeStep(movedUp, 1)
  assert.deepEqual(removed.map((s) => [s.no, s.title]), [
    [1, 'Second'],
    [2, 'First'],
  ])

  assert.equal(validateAndNormalizeSteps([{ no: 1, title: '   ' }]).problem, 'Step 1 needs a title.')
  assert.deepEqual(validateAndNormalizeSteps([]), { steps: null, problem: null })
})

test('pending vs acknowledged splitting caps at 200 and preserves complete flag', () => {
  const pending = Array.from({ length: 205 }, (_, i) => ({ user_id: `u-${i}`, name: `Person ${i}`, unit_id: null }))
  const split = splitAcknowledgementStatus({
    version_no: 2,
    audience_size: 206,
    complete: false,
    acknowledged: [{ user_id: 'u-a', name: 'Alice', acknowledged_at: '2026-12-17T00:00:00Z' }],
    pending,
  })
  assert.equal(split.versionNo, 2)
  assert.equal(split.audienceSize, 206)
  assert.equal(split.complete, false)
  assert.equal(split.acknowledgedCount, 1)
  assert.equal(split.pendingAllCount, 205)
  assert.equal(split.pendingShown.length, 200)
  assert.equal(split.pendingTruncated, true)
})

test('audience and review overdue helpers', () => {
  const unitById = {
    'unit-team': { id: 'unit-team', path: '/unit-dept/unit-team/' },
  }
  const sopRestricted = {
    status: 'active',
    acknowledged_by_me: false,
    audience_unit_ids: ['unit-dept'],
    review_by: '2026-12-16',
  }
  assert.equal(canAcknowledgePolicy(sopRestricted, member, { unitById }), true)
  assert.equal(canAcknowledgePolicy(sopRestricted, member, { inForMe: false, unitById }), false)
  assert.equal(canAcknowledgePolicy({ ...sopRestricted, audience_unit_ids: ['other'] }, member, { unitById }), false)
  assert.equal(canAcknowledgePolicy({ ...sopRestricted, acknowledged_by_me: true }, member, { unitById }), false)

  assert.equal(isReviewOverdue(sopRestricted, '2026-12-17'), true)
  assert.equal(isReviewOverdue({ ...sopRestricted, review_by: '2026-12-17' }, '2026-12-17'), false)
  assert.equal(isReviewOverdue({ ...sopRestricted, status: 'retired' }, '2026-12-17'), false)
  assert.equal(previousDayIso('2026-12-17'), '2026-12-16')
})

test('linked policy filtering and merging', () => {
  const sops = [
    { id: 'p1', status: 'active', links: [{ target_type: 'task_type', target_id: 'tt-1' }] },
    { id: 'p2', status: 'draft', links: [{ target_type: 'task_type', target_id: 'tt-1' }] },
    { id: 'p3', status: 'active', links: [{ target_type: 'workflow_definition', target_id: 'wf-1' }] },
  ]
  assert.deepEqual(policiesLinkedToTarget(sops, 'task_type', 'tt-1').map((p) => p.id), ['p1'])
  assert.deepEqual(mergeLinkedPolicies([sops[0]], [sops[0], sops[2]]).map((p) => p.id), ['p1', 'p3'])
})
