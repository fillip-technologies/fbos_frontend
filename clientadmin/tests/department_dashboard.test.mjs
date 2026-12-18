import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  childBucketFor,
  directChildUnits,
  formatClockRate,
  hasAnyTimeLimit,
  loadLevel,
  mergeClockCounts,
  openClockTotal,
  periodRange,
  rollupTimeLimitsByChild,
  rollupWorkloadByChild,
  subtreeIds,
  workloadRowsFromStats,
} from '../src/features/delivery/departmentDashboard.js'

const units = [
  { id: 'eng', name: 'Engineering', parent_id: null },
  { id: 'be', name: 'Backend', parent_id: 'eng' },
  { id: 'api', name: 'API', parent_id: 'be' },
  { id: 'fe', name: 'Frontend', parent_id: 'eng' },
  { id: 'sales', name: 'Sales', parent_id: null },
]

describe('departmentDashboard periods', () => {
  const now = new Date(2026, 10, 18) // 18 Nov 2026
  it('computes preset date ranges', () => {
    assert.deepEqual(periodRange('this_month', {}, now), { from: '2026-11-01', to: '2026-11-18', days: 18, weeks: 4, doneDays: 18, endsToday: true })
    assert.deepEqual(periodRange('last_month', {}, now), { from: '2026-10-01', to: '2026-10-31', days: 31, weeks: 5, doneDays: 49, endsToday: false })
    assert.deepEqual(periodRange('this_quarter', {}, now), { from: '2026-10-01', to: '2026-11-18', days: 49, weeks: 7, doneDays: 49, endsToday: true })
    assert.deepEqual(periodRange('last_90', {}, now), { from: '2026-08-21', to: '2026-11-18', days: 90, weeks: 13, doneDays: 90, endsToday: true })
  })

  it('handles custom range and reverses swapped dates', () => {
    const r = periodRange('custom', { from: '2026-11-10', to: '2026-11-01' }, now)
    assert.deepEqual(r, { from: '2026-11-01', to: '2026-11-10', days: 10, weeks: 4, doneDays: 18, endsToday: false })
  })

  it('keeps the done window within what /tasks/stats takes (365 days)', () => {
    const r = periodRange('custom', { from: '2025-11-01', to: '2026-11-01' }, now)
    assert.equal(r.days, 366)
    assert.equal(r.doneDays, 365)
  })
})

describe('unit tree and child rollup', () => {
  it('finds subtree and direct children', () => {
    assert.deepEqual(subtreeIds(units, 'eng'), ['eng', 'be', 'fe', 'api'])
    assert.deepEqual(directChildUnits(units, 'eng').map((u) => u.id), ['be', 'fe'])
  })

  it('maps deep descendants to their direct child under the picked department', () => {
    assert.equal(childBucketFor(units, 'eng', 'api'), 'be')
    assert.equal(childBucketFor(units, 'eng', 'be'), 'be')
    assert.equal(childBucketFor(units, 'eng', 'eng'), 'eng')
  })

  it('rolls up workload stats to direct children and keeps direct tasks separate when present', () => {
    const rows = rollupWorkloadByChild(units, 'eng', 'Engineering', [
      { unit_id: 'api', open: 4, overdue: 1, in_progress: 2, done_recent: 3 },
      { unit_id: 'be', open: 2, overdue: 0, in_progress: 1, done_recent: 1 },
      { unit_id: 'eng', open: 1, overdue: 0, done_recent: 0 },
    ])
    assert.deepEqual(rows.map((r) => [r.id, r.open, r.overdue, r.done_recent]), [
      ['be', 6, 1, 4],
      ['eng', 1, 0, 0],
      ['fe', 0, 0, 0],
    ])
  })

  it('builds person workload rows from stats people including current_task', () => {
    const rows = workloadRowsFromStats(
      [{ id: 'a', name: 'Asha' }, { id: 'c', name: 'Dev' }],
      [{ user_id: 'a', open: 2, overdue: 1, in_progress: 1, current_task: { id: 't1', code: 'T-1', title: 'Fix' } }],
      [{ user: { id: 'a' }, planned_pct: 82 }],
    )
    assert.deepEqual(rows.map((r) => r.id), ['a', 'c'])
    assert.equal(rows[0].now.code, 'T-1')
    assert.equal(loadLevel(rows[0].booked).key, 'high')
    assert.equal(rows[1].open, 0)
  })
})

describe('time limits helpers', () => {
  it('recomputes met_pct when merging ClockCounts instead of averaging percentages', () => {
    const merged = mergeClockCounts([
      { open_running: 1, open_at_risk: 0, open_breached: 1, open_paused: 0, met: 1, missed: 0, no_limit: 2 },
      { open_running: 2, open_at_risk: 1, open_breached: 0, open_paused: 1, met: 1, missed: 2, no_limit: 0 },
    ])
    assert.equal(merged.met, 2)
    assert.equal(merged.missed, 2)
    assert.equal(merged.met_pct, 50.0)
    assert.equal(merged.no_limit, 2)
    assert.equal(openClockTotal(merged), 6)
  })

  it('detects empty departments with no time limits', () => {
    assert.equal(hasAnyTimeLimit({ resolution: { open_running: 0, open_at_risk: 0, open_breached: 0, open_paused: 0, met: 0, missed: 0, no_limit: 5 }, response: { open_running: 0, open_at_risk: 0, open_breached: 0, open_paused: 0, met: 0, missed: 0, no_limit: 5 } }), false)
    assert.equal(hasAnyTimeLimit({ resolution: { open_running: 1, open_at_risk: 0, open_breached: 0, open_paused: 0, met: 0, missed: 0, no_limit: 0 }, response: {} }), true)
  })

  it('formats clock rate cleanly with null met_pct', () => {
    assert.deepEqual(formatClockRate({ met: 0, missed: 0, met_pct: null, no_limit: 4 }), {
      pctText: '—',
      detailText: 'Nothing finished in this period',
      noLimitText: 'No time limit: 4',
    })
  })

  it('rolls up unit time limits to direct children sorted worst first', () => {
    const rolled = rollupTimeLimitsByChild(units, 'eng', 'Engineering', [
      {
        unit_id: 'api',
        resolution: { open_running: 0, open_at_risk: 0, open_breached: 2, open_paused: 0, met: 1, missed: 1, no_limit: 0 },
        response: { open_running: 1, open_at_risk: 0, open_breached: 0, open_paused: 0, met: 2, missed: 0, no_limit: 0 },
      },
      {
        unit_id: 'fe',
        resolution: { open_running: 1, open_at_risk: 0, open_breached: 0, open_paused: 0, met: 3, missed: 0, no_limit: 0 },
        response: { open_running: 1, open_at_risk: 0, open_breached: 0, open_paused: 0, met: 3, missed: 0, no_limit: 0 },
      },
    ])
    assert.deepEqual(rolled.map((r) => [r.id, r.resolution.open_breached, r.resolution.met_pct]), [
      ['be', 2, 50],
      ['fe', 0, 100],
    ])
  })
})
