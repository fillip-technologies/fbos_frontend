import test from 'node:test'
import assert from 'node:assert/strict'
import { activityText, cardGroups, compare, finishedSince, fromMeasures, fromPerformance, hoursText, measures, periodDates, priorityCounts, statusParts, tookHours, weeklyCounts } from '../src/features/delivery/personReport.js'

const now = new Date('2026-12-07T12:00:00Z')
const task = (over) => ({ status: 'done', priority: 'p2', review_round: 0, created_at: '2026-12-01T12:00:00Z', ...over })

test('on-time, rework and average days come from finished tasks', () => {
  const done = [
    task({ completed_at: '2026-12-03T12:00:00Z', due_at: '2026-12-04T12:00:00Z' }),
    task({ completed_at: '2026-12-05T12:00:00Z', due_at: '2026-12-04T12:00:00Z', review_round: 2 }),
    task({ completed_at: '2026-12-04T12:00:00Z', due_at: null }),
  ]
  assert.deepEqual(measures(done), { done: 3, dated: 2, onTimePct: 50, reworkPct: 33, avgDays: 3 })
})

test('nothing finished measures nothing, not zero', () => {
  assert.deepEqual(measures([]), { done: 0, dated: 0, onTimePct: null, reworkPct: null, avgDays: null })
})

test('only work finished within the period counts', () => {
  const tasks = [task({ completed_at: '2026-12-06T00:00:00Z' }), task({ completed_at: '2026-09-01T00:00:00Z' }), task({ status: 'in_progress' })]
  assert.equal(finishedSince(tasks, 30, now).length, 1)
})

test('status and priority count open work, cancelled left out', () => {
  const tasks = [task({ status: 'in_progress', priority: 'p1' }), task({ status: 'assigned' }), task({ status: 'cancelled', priority: 'p1' })]
  assert.deepEqual(statusParts(tasks, [{}]).map((p) => p.value), [1, 1, 0, 0, 1])
  assert.deepEqual(priorityCounts(tasks).map((p) => p.count), [1, 1, 0, 0])
})

test('weeks run Monday to Sunday, newest last', () => {
  const weeks = weeklyCounts([task({ created_at: '2026-12-07T09:00:00Z', completed_at: '2026-12-02T09:00:00Z' })], 2, now)
  assert.deepEqual(weeks.map((w) => [w.added, w.finished]), [[0, 1], [1, 0]])
})

test('better depends on which way the figure should go', () => {
  assert.equal(compare(90, 80), 'better')
  assert.equal(compare(30, 10, false), 'worse')
  assert.equal(compare(null, 10), null)
})

test('the period is the last days up to today', () => {
  assert.deepEqual(periodDates(30, new Date(2026, 11, 7)), { from: '2026-11-08', to: '2026-12-07' })
})

test('delivery figures are rounded and null stays null', () => {
  const f = fromPerformance({ completed: 24, on_time_pct: 85.4, on_time_original_pct: null, rework_rate_pct: 25, avg_completion_hours: 24.46, average_rating: 4.25, rating_count: 10 })
  assert.equal(f.onTimePct, 85)
  assert.equal(f.onTimeOriginalPct, null)
  assert.equal(f.avgHours, 24.5)
  assert.equal(f.rating, 4.3)
  assert.equal(fromPerformance({ reason: 'too_few_people', on_time_pct: null }).tooFewPeople, true)
  assert.equal(fromPerformance(null), null)
})

test('the browser fallback speaks in hours', () => {
  assert.equal(fromMeasures({ done: 1, onTimePct: 100, reworkPct: 0, avgDays: 1.5 }).avgHours, 36)
  assert.equal(hoursText(36), '36 h')
  assert.equal(hoursText(72), '3 d')
  assert.equal(hoursText(null), '—')
})

test('activity reads as a sentence', () => {
  const name = (ref) => ref?.name
  assert.equal(activityText({ kind: 'sent_back', actor: { name: 'Priya' }, task: { title: 'Fix login' } }, name), 'Priya sent back “Fix login”')
  assert.equal(activityText({ kind: 'assigned', actor: { name: 'Priya' }, assignee: { name: 'Ravi' }, task: { title: 'X' } }, name), 'Priya assigned “X” to Ravi')
  assert.equal(activityText({ kind: 'status_changed', actor: null, to_status: 'blocked', task: { title: 'X' } }, name, () => 'Blocked'), 'Growth Management moved “X” to blocked')
})

test('each card opens the finished tasks behind it, newest first', () => {
  const review = (outcome, at) => task({ completed_at: at, attributes: { automatic_event: 'delivery.task.review', outcome } })
  const done = [
    task({ id: 'a', completed_at: '2026-12-03T12:00:00Z', due_at: '2026-12-04T12:00:00Z', reviewer: { id: 'r' } }),
    task({ id: 'b', completed_at: '2026-12-05T12:00:00Z', due_at: '2026-12-04T12:00:00Z', review_round: 2 }),
    task({ id: 'c', completed_at: '2026-12-04T12:00:00Z', due_at: null }),
    { ...review('sent_back', '2026-12-06T12:00:00Z'), id: 'r1' },
    { ...review('passed', '2026-12-02T12:00:00Z'), id: 'r2' },
  ]
  const ids = (groups) => groups.map((g) => [g.key, g.rows.map((t) => t.id)])
  assert.deepEqual(ids(cardGroups('completed', { done })), [['done', ['r1', 'b', 'c', 'a', 'r2']]])
  assert.deepEqual(ids(cardGroups('reviews', { done })), [['sent_back', ['r1']], ['passed', ['r2']]])
  assert.deepEqual(ids(cardGroups('rating', { done })), [['reviewed', ['a']]])
  assert.deepEqual(ids(cardGroups('on_time', { done })), [['late', ['b']], ['on_time', ['a']]])
  assert.deepEqual(ids(cardGroups('rework', { done })), [['sent_back', ['b']], ['first_time', ['r1', 'c', 'a', 'r2']]])
  assert.deepEqual(ids(cardGroups('duration', { done }))[0][1].slice(0, 2), ['r1', 'b'])
  assert.equal(cardGroups('open', { done }), null)
})

test('a task took the hours from being added to being finished', () => {
  assert.equal(tookHours(task({ completed_at: '2026-12-01T15:30:00Z' })), 3.5)
  assert.equal(tookHours(task({ completed_at: null })), null)
})
