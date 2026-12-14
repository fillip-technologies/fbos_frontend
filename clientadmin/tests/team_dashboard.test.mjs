// The team dashboard's figures (features/delivery/teamDashboard.js).
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { columnOf, reviewerOf, dueToday, loadLevel, pickTasks, stageCounts, workloadRows, subtreeIds, teamAlerts, teamStats } from '../src/features/delivery/teamDashboard.js'

const now = new Date('2026-12-07T10:00:00Z')
const task = (id, status, assignee, due, stage) => ({
  id, status, assignee: assignee ? { id: assignee } : null, due_at: due ?? null,
  governing_workflow: stage ? { stage: { name: stage } } : null,
})
const tasks = [
  task('1', 'in_progress', 'a', '2026-12-06T00:00:00Z', 'Design'),
  task('2', 'assigned', 'a', '2026-12-20T00:00:00Z', 'Design'),
  task('3', 'in_review', 'b', '2026-12-07T18:00:00Z', 'Review'),
  task('4', 'blocked', null, null),
  task('5', 'done', 'a', '2026-12-01T00:00:00Z', 'Done'),
]

describe('team dashboard', () => {
  it('maps statuses to board columns and leaves finished work out', () => {
    assert.equal(columnOf(tasks[0]), 'in_progress')
    assert.equal(columnOf(tasks[4]), null)
  })
  it('lists what is due today or already late, nearest first', () => {
    assert.deepEqual(dueToday(tasks, now).map((t) => t.id), ['1', '3'])
  })
  it('builds a row per member, with counts from stats and the task in progress', () => {
    const rows = workloadRows(
      [{ id: 'a', name: 'A' }, { id: 'c', name: 'C' }],
      [{ user_id: 'a', open: 2, overdue: 1, in_progress: 1 }, { user_id: 'b', open: 1, in_review: 1 }, { user_id: null, open: 1 }],
      tasks,
      [{ user: { id: 'a' }, planned_pct: 95 }],
    )
    assert.deepEqual(rows.map((r) => r.id), ['a', 'b', 'c'])
    assert.equal(rows[0].now.id, '1')
    assert.equal(rows[0].booked, 95)
    assert.equal(rows[2].open, 0)
  })
  it('says how loaded a booked share is, and nothing when unknown', () => {
    assert.equal(loadLevel(95).key, 'over')
    assert.equal(loadLevel(80).key, 'high')
    assert.equal(loadLevel(50).key, 'normal')
    assert.equal(loadLevel(null), null)
  })
  it('counts open tasks per workflow stage', () => {
    assert.deepEqual(stageCounts(tasks).map((s) => [s.label, s.value]), [['Design', 2], ['Review', 1]])
  })
  it('picks the tasks a card or a person opens', () => {
    assert.deepEqual(pickTasks(tasks, { kind: 'person', id: 'a' }, now).map((t) => t.id), ['1', '2'])
    assert.deepEqual(pickTasks(tasks, { kind: 'overdue' }, now).map((t) => t.id), ['1'])
    assert.deepEqual(pickTasks(tasks, { kind: 'unassigned' }, now).map((t) => t.id), ['4'])
    assert.deepEqual(pickTasks(tasks, { kind: 'alerts' }, now).map((t) => t.id), ['4', '1'])
    assert.equal(pickTasks(tasks, null, now).length, 4)
  })
  it('orders team alerts by blocked, earliest overdue, then unassigned without duplicates', () => {
    const sample = [
      task('u', 'open', null, '2026-12-20T00:00:00Z'),
      task('o2', 'in_progress', 'a', '2026-12-05T00:00:00Z'),
      task('o1', 'in_progress', 'a', '2026-12-01T00:00:00Z'),
      task('b', 'blocked', null, '2026-12-01T00:00:00Z'),
      task('ok', 'done', 'a', '2026-12-01T00:00:00Z'),
    ]
    assert.deepEqual(
      teamAlerts(sample, now).map((a) => [a.task.id, a.kind]),
      [['b', 'blocked'], ['o1', 'overdue'], ['o2', 'overdue'], ['u', 'unassigned']],
    )
  })
})

describe('assigned work and changes', async () => {
  const { assignedWork, recentChanges, timeAgo } = await import('../src/features/delivery/teamDashboard.js')
  it('lists owned open tasks, late ones first', () => {
    assert.deepEqual(assignedWork(tasks, 'all', now).map((t) => t.id), ['1', '3', '2'])
    assert.deepEqual(assignedWork(tasks, 'today', now).map((t) => t.id), ['1', '3'])
    assert.deepEqual(assignedWork(tasks, 'late', now).map((t) => t.id), ['1'])
  })
  it('orders changes newest first and says how long ago', () => {
    const changed = [{ id: 'x', updated_at: '2026-12-06T10:00:00Z' }, { id: 'y', updated_at: '2026-12-07T09:30:00Z' }, { id: 'z' }]
    assert.deepEqual(recentChanges(changed).map((t) => t.id), ['y', 'x'])
    assert.equal(timeAgo('2026-12-07T09:30:00Z', now), '30 mins ago')
    assert.equal(timeAgo('2026-12-06T10:00:00Z', now), '1 day ago')
  })
})

it('a branch covers every team under it', () => {
  const units = [{ id: 'patna' }, { id: 'dev', parent_id: 'patna' }, { id: 'web', parent_id: 'dev' }, { id: 'delhi' }]
  assert.deepEqual(subtreeIds(units, 'patna'), ['patna', 'dev', 'web'])
  assert.deepEqual(subtreeIds(units, 'delhi'), ['delhi'])
})

it('headline counts come from the tasks of all those teams', () => {
  const at = new Date('2026-12-07T12:00:00Z')
  const s = teamStats(
    [
      { status: 'in_progress', priority: 'p1', due_at: '2026-12-01T00:00:00Z', assignee: { id: 'a' } },
      { status: 'open', priority: 'p2', due_at: '2026-12-09T00:00:00Z', assignee: null },
    ],
    [{ status: 'done', assignee: { id: 'a' } }],
    at,
  )
  assert.deepEqual([s.open, s.overdue, s.due_next_7_days, s.unassigned], [2, 1, 1, 1])
  assert.equal(s.by_column.at(-1).count, 1)
  assert.deepEqual(s.people, [{ user_id: 'a', open: 1, overdue: 1, in_progress: 1, in_review: 0, done_recent: 1 }])
})

it('reviews are counted apart from work, and a late task in review is the reviewer\'s', () => {
  const at = new Date('2026-12-07T12:00:00Z')
  const late = '2026-12-01T00:00:00Z'
  const checked = { id: 'w', status: 'in_review', due_at: late, assignee: { id: 'maker' }, reviewer: { id: 'rev' } }
  const s = teamStats(
    [checked],
    [
      { status: 'done', assignee: { id: 'maker' } },
      { status: 'done', assignee: { id: 'rev' }, attributes: { automatic_event: 'delivery.task.review', outcome: 'passed' } },
    ],
    at,
  )
  const by = Object.fromEntries(s.people.map((p) => [p.user_id, p]))
  assert.equal(by.maker.overdue, 0)
  assert.deepEqual([by.rev.open, by.rev.in_review, by.rev.overdue], [1, 1, 1])
  assert.equal(by.maker.done_recent, 1)
  assert.deepEqual([by.rev.done_recent, by.rev.reviews_done], [0, 1])
  assert.equal(s.by_column.at(-1).count, 1)
  assert.equal(s.reviews_done, 1)
  const rows = workloadRows([{ id: 'rev', name: 'R' }], s.people, [checked])
  assert.deepEqual([rows.find((r) => r.id === 'rev').reviews], [1])
})

it('a review task already made for the reviewer stands for the checked task', () => {
  const checked = { id: 'w', status: 'submitted', assignee: { id: 'maker' }, reviewer: { id: 'rev' } }
  const review = { id: 'r', status: 'assigned', assignee: { id: 'rev' }, attributes: { automatic_event: 'delivery.task.review', review_of: 'w' } }
  assert.equal(reviewerOf(checked, [checked]), 'rev')
  assert.equal(reviewerOf(checked, [checked, review]), null)
  const by = Object.fromEntries(teamStats([checked, review], []).people.map((p) => [p.user_id, p]))
  assert.equal(by.rev.open, 1)
})

it('a reviewer is credited for work they passed, even without a review task', () => {
  const s = teamStats([], [{ id: 'w', status: 'done', assignee: { id: 'maker' }, reviewer: { id: 'rev' } }])
  const by = Object.fromEntries(s.people.map((p) => [p.user_id, p]))
  assert.equal(by.maker.done_recent, 1)
  assert.equal(by.rev.reviews_done, 1)
  const both = teamStats([], [
    { id: 'w', status: 'done', assignee: { id: 'maker' }, reviewer: { id: 'rev' } },
    { id: 'r', status: 'done', assignee: { id: 'rev' }, attributes: { automatic_event: 'delivery.task.review', review_of: 'w' } },
  ])
  assert.equal(both.people.find((p) => p.user_id === 'rev').reviews_done, 1)
})
