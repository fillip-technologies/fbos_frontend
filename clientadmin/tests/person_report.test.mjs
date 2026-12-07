import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, finishedSince, measures, priorityCounts, statusParts, weeklyCounts } from '../src/features/delivery/personReport.js'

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
