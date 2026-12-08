import { describe, it } from 'node:test'
import assert from 'node:assert'

import { asUtc, daysBetween, nextCheck } from '../src/features/people/selfService.js'

describe('check-in and check-out', () => {
  it('offers one step at a time and never a second check-in', () => {
    assert.equal(nextCheck(undefined), 'in')
    assert.equal(nextCheck({ clock_in_time: '2026-12-08T03:30:00' }), 'out')
    assert.equal(nextCheck({ clock_in_time: '2026-12-08T03:30:00', clock_out_time: '2026-12-08T12:30:00' }), null)
  })

  it('reads a time with no zone as UTC and leaves a zoned one alone', () => {
    assert.equal(asUtc('2026-12-08T03:30:00'), '2026-12-08T03:30:00Z')
    assert.equal(asUtc('2026-12-08T03:30:00Z'), '2026-12-08T03:30:00Z')
    assert.equal(asUtc('2026-12-08T09:00:00+05:30'), '2026-12-08T09:00:00+05:30')
    assert.equal(asUtc(null), null)
  })
})

describe('leave days', () => {
  it('counts both ends, and nothing for a backwards range', () => {
    assert.equal(daysBetween('2026-12-10', '2026-12-10'), 1)
    assert.equal(daysBetween('2026-12-30', '2027-01-02'), 4)
    assert.equal(daysBetween('2026-12-10', '2026-12-09'), 0)
    assert.equal(daysBetween('', '2026-12-09'), 0)
  })
})
