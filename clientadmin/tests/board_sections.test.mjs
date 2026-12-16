import test from 'node:test'
import assert from 'node:assert/strict'
import { isLateTask, lateCount, openSection, urgencyBands } from '../src/features/delivery/boardSections.js'

const columns = [
  { key: 'todo', count: 116 },
  { key: 'in_progress', count: 12 },
  { key: 'in_review', count: 0 },
  { key: 'done', count: 40 },
]

test('In progress opens first when it has work', () => {
  assert.equal(openSection(columns, undefined), 'in_progress')
})

test('otherwise the first section with unfinished work, then any with work, then the first', () => {
  assert.equal(openSection(columns.map((c) => (c.key === 'in_progress' ? { ...c, count: 0 } : c)), undefined), 'todo')
  assert.equal(openSection([{ key: 'todo', count: 0 }, { key: 'done', count: 5 }], undefined), 'done')
  assert.equal(openSection([{ key: 'todo', count: 0 }, { key: 'done', count: 0 }], undefined), 'todo')
  assert.equal(openSection([], undefined), null)
})

test('the one picked stays open; a pick the board no longer has falls back', () => {
  assert.equal(openSection(columns, 'done'), 'done')
  assert.equal(openSection(columns, 'p1'), 'in_progress')
})

test('a workflow board says which stages are finished and which one is in progress', () => {
  const stages = [
    { key: 'brief', count: 3, status_category: 'open' },
    { key: 'build', count: 2, status_category: 'in_progress' },
    { key: 'shipped', count: 9, status_category: 'done' },
  ]
  const isFinished = (c) => c.status_category === 'done'
  assert.equal(openSection(stages, undefined, { isFinished, preferred: 'build' }), 'build')
  assert.equal(openSection(stages, undefined, { isFinished, preferred: undefined }), 'brief')
})

const now = new Date(2026, 11, 16, 12, 0) // 16 Dec, noon, local time
const at = (day, hour = 18) => new Date(2026, 11, day, hour, 0).toISOString()
const task = (id, over) => ({ id, status: 'assigned', ...over })

test('late means still open and past its due time', () => {
  assert.equal(isLateTask(task('a', { due_at: at(15) }), now), true)
  assert.equal(isLateTask(task('b', { due_at: at(15), status: 'done' }), now), false)
  assert.equal(isLateTask(task('c', { due_at: null }), now), false)
  assert.equal(lateCount([task('a', { due_at: at(15) }), task('d', { due_at: at(17) })], now), 1)
})

test('a lane groups tasks by how soon they are due, nearest first, finished last', () => {
  const tasks = [
    task('later', { due_at: at(30) }),
    task('late-2', { due_at: at(14) }),
    task('none', { due_at: null }),
    task('today', { due_at: at(16) }),
    task('late-1', { due_at: at(10) }),
    task('week', { due_at: at(20) }),
    task('old', { status: 'done', completed_at: at(11) }),
    task('new', { status: 'done', completed_at: at(15) }),
  ]
  assert.deepEqual(
    urgencyBands(tasks, now).map((b) => [b.key, b.rows.map((t) => t.id)]),
    [['late', ['late-1', 'late-2']], ['today', ['today']], ['week', ['week']], ['later', ['later']], ['undated', ['none']], ['finished', ['new', 'old']]],
  )
})

test('empty groups are left out', () => {
  assert.deepEqual(urgencyBands([task('x', { due_at: null })], now).map((b) => b.key), ['undated'])
  assert.deepEqual(urgencyBands([], now), [])
})
