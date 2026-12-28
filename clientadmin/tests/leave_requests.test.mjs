import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  buildLeavePlanBody,
  buildLeaveRequestBody,
  canCancelLeaveRequest,
  dayPartOf,
  defaultLeavePlanId,
  eligibleBalances,
  formatLeaveDuration,
  formatRequestDays,
  formatShortLeaveThisYear,
  formatTakenThisYear,
  formatTimeHHMM,
  halfDayWindow,
  hasUnlimitedPlan,
  isLimitedPlan,
  isUnlimited,
  planOptionLabel,
  shortLeaveMinutes,
} from '../src/features/people/leaveRequests.js'

describe('defaults for pre-migration payloads', () => {
  it('treats missing day_part as full_day and missing is_unlimited as false', () => {
    assert.equal(dayPartOf({}), 'full_day')
    assert.equal(dayPartOf({ day_part: null }), 'full_day')
    assert.equal(dayPartOf({ day_part: 'first_half' }), 'first_half')
    assert.equal(isUnlimited({}), false)
    assert.equal(isUnlimited(null), false)
    assert.equal(isUnlimited({ is_unlimited: true }), true)
    assert.equal(isLimitedPlan({}), true)
    assert.equal(isLimitedPlan({ is_unlimited: true }), false)
  })
})

describe('time and duration helpers', () => {
  it('normalizes HH:MM and HH:MM:SS and rejects invalid times', () => {
    assert.equal(formatTimeHHMM('10:00:00'), '10:00')
    assert.equal(formatTimeHHMM('9:05'), '09:05')
    assert.equal(formatTimeHHMM('25:00'), '')
    assert.equal(formatTimeHHMM(''), '')
    assert.equal(formatTimeHHMM(null), '')
  })

  it('computes short leave minutes only when end is after start', () => {
    assert.equal(shortLeaveMinutes('10:00', '11:20'), 80)
    assert.equal(shortLeaveMinutes('10:00:00', '10:45:00'), 45)
    assert.equal(shortLeaveMinutes('11:00', '11:00'), null)
    assert.equal(shortLeaveMinutes('12:00', '11:00'), null)
    assert.equal(shortLeaveMinutes('10:00', ''), null)
  })

  it('formats durations compactly', () => {
    assert.equal(formatLeaveDuration(80), '1 h 20 min')
    assert.equal(formatLeaveDuration(60), '1 h')
    assert.equal(formatLeaveDuration(45), '45 min')
    assert.equal(formatLeaveDuration(0), '')
    assert.equal(formatLeaveDuration(null), '')
    assert.equal(formatLeaveDuration(-10), '')
  })
})

describe('request display labels', () => {
  it('formats Days column for each day part', () => {
    assert.equal(formatRequestDays({ days_count: 3 }), '3')
    assert.equal(formatRequestDays({ day_part: 'full_day', days_count: 1.5 }), '1.5')
    assert.equal(formatRequestDays({ day_part: 'first_half', days_count: 0.5 }), 'First half')
    assert.equal(formatRequestDays({ day_part: 'second_half', days_count: 0.5 }), 'Second half')
    assert.equal(
      formatRequestDays({
        day_part: 'short_leave',
        start_time: '10:00:00',
        end_time: '11:20:00',
        minutes: 80,
      }),
      '10:00 to 11:20 (1 h 20 min)',
    )
    assert.equal(
      formatRequestDays({
        day_part: 'short_leave',
        start_time: '10:00',
        end_time: '10:30',
      }),
      '10:00 to 10:30 (30 min)',
    )
  })

  it('returns the shift window only on half days with both times', () => {
    assert.equal(halfDayWindow({ day_part: 'first_half', start_time: '09:00:00', end_time: '13:00:00' }), '09:00 to 13:00')
    assert.equal(halfDayWindow({ day_part: 'second_half', start_time: '14:00:00', end_time: '18:00:00' }), '14:00 to 18:00')
    assert.equal(halfDayWindow({ day_part: 'first_half', start_time: null, end_time: null }), '')
    assert.equal(halfDayWindow({ day_part: 'short_leave', start_time: '10:00:00', end_time: '11:00:00' }), '')
  })

  it('formats plan options and unlimited usage summaries', () => {
    assert.equal(planOptionLabel({ plan_name: 'Paid leave', is_unlimited: true, current_balance: 0 }), 'Paid leave (no limit)')
    assert.equal(planOptionLabel({ plan_name: 'Earned leave', current_balance: 7.5 }), 'Earned leave (7.5 days left)')
    assert.equal(formatTakenThisYear({ taken_this_year: 0 }), '0 days taken this year')
    assert.equal(formatTakenThisYear({ taken_this_year: 1 }), '1 day taken this year')
    assert.equal(formatTakenThisYear({ taken_this_year: 4.5 }), '4.5 days taken this year')
    assert.equal(formatShortLeaveThisYear({ short_leave_minutes_this_year: 0 }), '')
    assert.equal(formatShortLeaveThisYear({ short_leave_minutes_this_year: 80 }), '1 h 20 min short leave')
  })
})

describe('plan selection rules', () => {
  const mixed = [
    { leave_plan_id: 'lim-1', plan_name: 'Carry', is_unlimited: false, current_balance: 4 },
    { leave_plan_id: 'unl-1', plan_name: 'Flexible', is_unlimited: true, current_balance: 0 },
    { leave_plan_id: 'unl-2', plan_name: 'Care', is_unlimited: true, current_balance: 0 },
  ]
  const limitedOnly = [{ leave_plan_id: 'lim-1', plan_name: 'Annual', current_balance: 5 }]

  it('detects and filters unlimited plans for short leave', () => {
    assert.equal(hasUnlimitedPlan(mixed), true)
    assert.equal(hasUnlimitedPlan(limitedOnly), false)
    assert.deepEqual(eligibleBalances(mixed, 'full_day').map((b) => b.leave_plan_id), ['lim-1', 'unl-1', 'unl-2'])
    assert.deepEqual(eligibleBalances(mixed, 'short_leave').map((b) => b.leave_plan_id), ['unl-1', 'unl-2'])
    assert.deepEqual(eligibleBalances(limitedOnly, 'short_leave'), [])
  })

  it('preselects the first unlimited plan when one exists', () => {
    assert.equal(defaultLeavePlanId(mixed, 'full_day'), 'unl-1')
    assert.equal(defaultLeavePlanId(mixed, 'short_leave'), 'unl-1')
    assert.equal(defaultLeavePlanId(limitedOnly, 'full_day'), '')
    assert.equal(defaultLeavePlanId(limitedOnly, 'short_leave'), '')
  })
})

describe('request and plan payload builders', () => {
  it('sends only fields belonging to the selected day_part', () => {
    assert.deepEqual(
      buildLeaveRequestBody({
        workerId: 'w1',
        dayPart: 'full_day',
        leavePlanId: 'p1',
        startDate: '2026-12-28',
        endDate: '2026-12-29',
        days: '',
        span: 2,
        startTime: '10:00',
        endTime: '11:00',
        reason: '  Trip  ',
      }),
      {
        worker_id: 'w1',
        leave_plan_id: 'p1',
        day_part: 'full_day',
        start_date: '2026-12-28',
        end_date: '2026-12-29',
        days_count: 2,
        reason: 'Trip',
      },
    )

    assert.deepEqual(
      buildLeaveRequestBody({
        workerId: 'w1',
        dayPart: 'first_half',
        leavePlanId: 'p1',
        startDate: '2026-12-28',
        endDate: '2026-12-30',
        days: '3',
        startTime: '10:00',
        endTime: '11:00',
        reason: 'Dentist',
      }),
      {
        worker_id: 'w1',
        leave_plan_id: 'p1',
        day_part: 'first_half',
        start_date: '2026-12-28',
        end_date: '2026-12-28',
        reason: 'Dentist',
      },
    )

    assert.deepEqual(
      buildLeaveRequestBody({
        workerId: 'w1',
        dayPart: 'short_leave',
        leavePlanId: 'unl-1',
        startDate: '2026-12-28',
        endDate: '2026-12-30',
        days: '1',
        startTime: '10:00:00',
        endTime: '11:20:00',
        reason: 'Errand',
      }),
      {
        worker_id: 'w1',
        leave_plan_id: 'unl-1',
        day_part: 'short_leave',
        start_date: '2026-12-28',
        end_date: '2026-12-28',
        start_time: '10:00',
        end_time: '11:20',
        reason: 'Errand',
      },
    )
  })

  it('forces is_encashable false and safe defaults for unlimited plans', () => {
    assert.deepEqual(
      buildLeavePlanBody({
        code: 'paid_leave',
        name: '  Paid leave ',
        is_unlimited: true,
        annual_quota: 12,
        accrual_frequency: 'monthly',
        carryforward_max: 5,
        is_encashable: true,
      }),
      {
        code: 'PAID_LEAVE',
        name: 'Paid leave',
        is_unlimited: true,
        annual_quota: 0,
        accrual_frequency: 'annual',
        carryforward_max: 0,
        is_encashable: false,
        is_paid: false,
      },
    )

    assert.deepEqual(
      buildLeavePlanBody(
        {
          code: 'EARNED',
          name: 'Earned leave',
          is_unlimited: false,
          is_paid: true,
          annual_quota: '15',
          accrual_frequency: 'quarterly',
          carryforward_max: '6',
          is_encashable: true,
        },
        { editing: true },
      ),
      {
        name: 'Earned leave',
        is_unlimited: false,
        annual_quota: 15,
        accrual_frequency: 'quarterly',
        carryforward_max: 6,
        is_encashable: true,
        is_paid: true,
      },
    )
  })
})

describe('canCancelLeaveRequest', () => {
  it('allows cancelling own pending requests and future approved requests', () => {
    const today = '2026-12-25'
    assert.equal(
      canCancelLeaveRequest({ worker_id: 'me', status: 'pending', start_date: '2026-12-25' }, { myWorkerId: 'me', today }),
      true,
    )
    assert.equal(
      canCancelLeaveRequest({ worker_id: 'me', status: 'approved', start_date: '2026-12-26' }, { myWorkerId: 'me', today }),
      true,
    )
    assert.equal(
      canCancelLeaveRequest({ worker_id: 'me', status: 'approved', start_date: '2026-12-25' }, { myWorkerId: 'me', today }),
      false,
    )
    assert.equal(
      canCancelLeaveRequest({ worker_id: 'me', status: 'approved', start_date: '2026-12-20' }, { myWorkerId: 'me', today }),
      false,
    )
    assert.equal(
      canCancelLeaveRequest({ worker_id: 'me', status: 'rejected', start_date: '2026-12-30' }, { myWorkerId: 'me', today }),
      false,
    )
    assert.equal(
      canCancelLeaveRequest({ worker_id: 'me', status: 'cancelled', start_date: '2026-12-30' }, { myWorkerId: 'me', today }),
      false,
    )
  })

  it('allows cancelling approved part-day leave today only before start_time', () => {
    const today = '2026-12-25'
    // Before start_time -> allowed (half day and short leave, HH:MM and HH:MM:SS)
    assert.equal(
      canCancelLeaveRequest(
        { worker_id: 'me', status: 'approved', start_date: today, day_part: 'second_half', start_time: '14:00:00' },
        { myWorkerId: 'me', today, now: '13:59' },
      ),
      true,
    )
    assert.equal(
      canCancelLeaveRequest(
        { worker_id: 'me', status: 'approved', start_date: today, day_part: 'short_leave', start_time: '15:30' },
        { myWorkerId: 'me', today, now: '15:00' },
      ),
      true,
    )
    // Equal to start_time -> denied
    assert.equal(
      canCancelLeaveRequest(
        { worker_id: 'me', status: 'approved', start_date: today, day_part: 'second_half', start_time: '14:00:00' },
        { myWorkerId: 'me', today, now: '14:00' },
      ),
      false,
    )
    // After start_time -> denied
    assert.equal(
      canCancelLeaveRequest(
        { worker_id: 'me', status: 'approved', start_date: today, day_part: 'short_leave', start_time: '14:00' },
        { myWorkerId: 'me', today, now: '14:01' },
      ),
      false,
    )
    // Missing start_time -> denied
    assert.equal(
      canCancelLeaveRequest(
        { worker_id: 'me', status: 'approved', start_date: today, day_part: 'first_half', start_time: null },
        { myWorkerId: 'me', today, now: '08:00' },
      ),
      false,
    )
    assert.equal(
      canCancelLeaveRequest(
        { worker_id: 'me', status: 'approved', start_date: today, day_part: 'short_leave' },
        { myWorkerId: 'me', today, now: '08:00' },
      ),
      false,
    )
    // Full day today (explicit or omitted) -> denied even before start_time
    assert.equal(
      canCancelLeaveRequest(
        { worker_id: 'me', status: 'approved', start_date: today, day_part: 'full_day', start_time: '14:00' },
        { myWorkerId: 'me', today, now: '08:00' },
      ),
      false,
    )
    assert.equal(
      canCancelLeaveRequest(
        { worker_id: 'me', status: 'approved', start_date: today, start_time: '14:00' },
        { myWorkerId: 'me', today, now: '08:00' },
      ),
      false,
    )
  })

  it('denies others unless canApprove is granted', () => {
    const today = '2026-12-25'
    const other = { worker_id: 'other', status: 'pending', start_date: '2026-12-30' }
    assert.equal(canCancelLeaveRequest(other, { myWorkerId: 'me', today }), false)
    assert.equal(canCancelLeaveRequest(other, { myWorkerId: 'me', canApprove: true, today }), true)
  })
})
