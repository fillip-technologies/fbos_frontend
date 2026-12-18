import { describe, it } from 'node:test'
import assert from 'node:assert'
import { groupByDue, dueNote, milestoneState, planSummary, splitUnplaced, groupByAssignee, isLate, stageCounts } from '../src/features/delivery/projectOutline.js'

describe('project outline', () => {
  it('leaves project tasks out and groups the rest by assignee, queue last', () => {
    const ann = { id: 'a', name: 'Ann' }
    const groups = groupByAssignee([
      { id: 1, work_unit_id: 'p', assignee: ann, status: 'open' },
      { id: 2, work_unit_id: null, assignee: null, status: 'open' },
      { id: 3, work_unit_id: null, assignee: ann, status: 'open' },
      { id: 4, work_unit_id: null, assignee: ann, status: 'done' },
    ])
    assert.deepEqual(groups.map((g) => [g.key, g.tasks.length, g.open]), [['a', 1, 1], ['unassigned', 1, 1]])
  })
  it('splits the tasks the plan does not place: under their milestone, or with none', () => {
    const ms = [{ id: 'm1', columns: [{ tasks: [{ id: 1 }] }] }]
    const { byMilestone, noMilestone } = splitUnplaced(
      [{ id: 1, milestone_id: 'm1' }, { id: 2, milestone_id: 'm1' }, { id: 3 }, { id: 4, milestone_id: 'gone' }],
      ms,
    )
    assert.deepEqual(byMilestone.get('m1').map((t) => t.id), [2])
    assert.deepEqual(noMilestone.map((t) => t.id), [3, 4])
    assert.equal(splitUnplaced(undefined, undefined).noMilestone.length, 0)
  })
  it('keeps project tasks when asked, and drops finished ones', () => {
    const groups = groupByAssignee([{ id: 1, work_unit_id: 'p', status: 'open' }, { id: 2, work_unit_id: 'p', status: 'done' }], { inProject: true })
    assert.equal(groups[0].tasks.length, 1)
  })
  it('late means past due and not finished', () => {
    assert.equal(isLate({ due_at: '2000-01-01', status: 'open' }), true)
    assert.equal(isLate({ due_at: '2000-01-01', status: 'done' }), false)
    assert.equal(isLate({ status: 'open' }), false)
  })
  it('counts a stage', () => {
    assert.deepEqual(stageCounts([{ status: 'done' }, { status: 'in_progress' }, { status: 'open' }]), { total: 3, done: 1, active: 1 })
    assert.deepEqual(stageCounts(undefined), { total: 0, done: 0, active: 0 })
  })
  const NOW = new Date(2026, 11, 18, 10).getTime()
  it('says when something is due in words', () => {
    assert.equal(dueNote('2026-12-18', NOW), 'today')
    assert.equal(dueNote('2026-12-19', NOW), 'tomorrow')
    assert.equal(dueNote('2026-12-21', NOW), 'in 3 days')
    assert.equal(dueNote('2026-12-17', NOW), '1 day late')
    assert.equal(dueNote(null, NOW), '')
  })
  it('names where a milestone stands', () => {
    const base = { status: 'pending', tasks_done: 0, tasks_total: 2, planned_date: '2026-12-21' }
    assert.equal(milestoneState(base, NOW).key, 'todo')
    assert.equal(milestoneState({ ...base, tasks_done: 1 }, NOW).key, 'active')
    assert.equal(milestoneState({ ...base, planned_date: '2026-12-16' }, NOW).label, 'Late by 2 days')
    assert.equal(milestoneState({ ...base, tasks_done: 2 }, NOW).canSubmit, true)
    assert.equal(milestoneState({ ...base, status: 'submitted' }, NOW).key, 'waiting')
    assert.equal(milestoneState({ ...base, status: 'accepted', requires_client_acceptance: true }, NOW).label, 'Signed off')
    assert.equal(milestoneState({ ...base, ongoing: true }, NOW).key, 'ongoing')
  })
  it('sums up a plan', () => {
    const ms = [
      { id: 'a', status: 'pending', tasks_done: 2, tasks_total: 2, planned_date: '2026-12-16', columns: [{ tasks: [{ status: 'done' }, { status: 'done' }] }] },
      { id: 'b', status: 'pending', tasks_done: 0, tasks_total: 2, planned_date: '2026-12-21', columns: [{ tasks: [{ status: 'assigned', due_at: '2026-12-15', assignee: { id: 'x' } }, { status: 'open' }] }] },
    ]
    const s = planSummary(ms, NOW)
    assert.deepEqual([s.done, s.total, s.late, s.unassigned, s.ready, s.current.id], [2, 4, 1, 1, 1, 'b'])
  })
  it('groups by when tasks are due, done last', () => {
    const groups = groupByDue([
      { id: 1, status: 'open', due_at: '2026-12-10' },
      { id: 2, status: 'open', due_at: '2026-12-18T15:00:00Z' },
      { id: 3, status: 'open', due_at: '2026-12-22' },
      { id: 4, status: 'open', due_at: '2027-02-01' },
      { id: 5, status: 'open' },
      { id: 6, status: 'done', due_at: '2026-12-01' },
    ], NOW)
    assert.deepEqual(groups.map((g) => [g.key, g.tasks.map((t) => t.id)]), [['late', [1]], ['today', [2]], ['week', [3]], ['later', [4]], ['none', [5]], ['done', [6]]])
  })
  it('keeps done tasks in person groups when asked', () => {
    const g = groupByAssignee([{ id: 1, status: 'done', work_unit_id: 'p' }, { id: 2, status: 'open', work_unit_id: 'p' }], { inProject: true, withDone: true })
    assert.deepEqual([g[0].tasks.map((t) => t.id), g[0].open], [[2, 1], 1])
  })
})
