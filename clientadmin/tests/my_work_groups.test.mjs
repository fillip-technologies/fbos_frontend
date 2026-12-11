import assert from 'node:assert/strict'
import test from 'node:test'
import { groupMyWorkByDay } from '../src/features/delivery/myWork.js'

const now = new Date(2026, 11, 10, 15, 0) // 10 Dec 2026, 3 pm
const at = (d, h = 10) => new Date(2026, 11, d, h).toISOString()

test('puts work into late, today, next 7 days, later and no date; decisions come first', () => {
  const items = [
    { id: 'a', source: 'projects', due: at(9) },
    { id: 'b', source: 'projects', due: at(10, 9) },
    { id: 'c', source: 'sales', due: at(12) },
    { id: 'd', source: 'sales', due: at(25) },
    { id: 'e', source: 'projects' },
    { id: 'f', source: 'decisions', due: at(1) },
  ]
  const g = groupMyWorkByDay(items, now)
  assert.deepEqual(g.decide.map((i) => i.id), ['f'])
  assert.deepEqual(g.overdue.map((i) => i.id), ['a'])
  assert.deepEqual(g.today.map((i) => i.id), ['b'])
  assert.deepEqual(g.week.map((i) => i.id), ['c'])
  assert.deepEqual(g.later.map((i) => i.id), ['d'])
  assert.deepEqual(g.nodate.map((i) => i.id), ['e'])
})

test('copes with nothing', () => {
  const g = groupMyWorkByDay(undefined, now)
  assert.equal(Object.values(g).flat().length, 0)
})
