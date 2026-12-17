import test from 'node:test'
import assert from 'node:assert/strict'
import {
  NOT_MARKED, dayRegister, monthDays, monthOf, monthRange, monthSummary, shiftDay, shiftMonth, statusCounts, teamToday, workedText,
} from '../src/features/people/attendanceViews.js'

test('months and days step across year ends', () => {
  assert.equal(monthOf('2026-12-16'), '2026-12')
  assert.deepEqual(monthRange('2026-02'), { start: '2026-02-01', end: '2026-02-28' })
  assert.deepEqual(monthRange('2028-02'), { start: '2028-02-01', end: '2028-02-29' })
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01')
  assert.equal(shiftDay('2026-03-01', -1), '2026-02-28')
})

test('a day lists each employee once, with no record shown as not marked', () => {
  const workers = [{ id: 'b', name: 'Bina' }, { id: 'a', name: 'Arun' }, { id: 'c', name: 'Chetan' }]
  const records = [
    { worker_id: 'a', status: 'present' },
    { worker_id: 'c', status: 'absent' },
    { worker_id: 'x', status: 'present' },
  ]
  const rows = dayRegister(workers, records)
  assert.deepEqual(rows.map((r) => [r.worker.id, r.status]), [['a', 'present'], ['b', NOT_MARKED], ['c', 'absent'], ['x', 'present']])
  assert.deepEqual(statusCounts(rows), [{ status: 'present', count: 2 }, { status: 'absent', count: 1 }, { status: NOT_MARKED, count: 1 }])
})

test('a month reads newest first and adds up', () => {
  const records = [
    { work_date: '2026-12-03', status: 'present', working_minutes: 480 },
    { work_date: '2026-12-01', status: 'half_day', working_minutes: 240 },
    { work_date: '2026-12-02', status: 'absent', working_minutes: 0 },
    { work_date: '2026-12-04', status: 'on_leave', working_minutes: null },
  ]
  assert.deepEqual(monthDays(records).map((r) => r.work_date), ['2026-12-04', '2026-12-03', '2026-12-02', '2026-12-01'])
  assert.deepEqual(monthSummary(records), { present: 1, halfDay: 1, absent: 1, onLeave: 1, minutes: 720 })
  assert.equal(workedText(720), '12h 0m')
  assert.equal(workedText(0), '—')
})

test("a team's day splits into in, on leave, absent, not marked and days off", () => {
  const workers = [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Bilal' }, { id: 'c', name: 'Chen' }, { id: 'd', name: 'Dev' }, { id: 'e', name: 'Esha' }, { id: 'f', name: 'Farah' }]
  const records = [
    { worker_id: 'a', status: 'present' },
    { worker_id: 'b', status: 'half_day' },
    { worker_id: 'c', status: 'on_leave' },
    { worker_id: 'd', status: 'weekly_off' },
    { worker_id: 'e', status: 'absent' },
  ]
  const day = teamToday(dayRegister(workers, records))
  assert.deepEqual([day.total, day.in, day.onLeave, day.absent, day.notMarked], [6, 2, 1, 1, 1])
  assert.deepEqual(day.groups.map((g) => [g.key, g.rows.map((r) => r.worker.id)]), [
    ['in', ['a', 'b']], ['leave', ['c']], ['absent', ['e']], ['missing', ['f']], ['off', ['d']],
  ])
  assert.deepEqual(teamToday([]).groups, [])
})
