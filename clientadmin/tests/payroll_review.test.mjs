import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  buildLatePermissionPayload,
  buildPayslipLines,
  buildPolicyPayload,
  calculateLateExample,
  canDecideLate,
  canDecideLeave,
  dayKindLabel,
  dayNeedsLook,
  dayPayImpact,
  daysAffectingPay,
  filterReviewWorkers,
  formatClockTime,
  formatPeriod,
  formatWorkDay,
  issueLabel,
  latePermissionScopeLabel,
  lateStatusLabel,
  leavePartLabel,
  neighborWorkers,
  noPayslipReason,
  payrollPostingMessage,
  permissionSpanDays,
  policyFormSignature,
  policySummaryText,
  policyToForm,
  roundMoneyHalfUp,
  runStatusLabel,
  runStepState,
  validateLatePermissionForm,
  validatePolicyForm,
  workerAttentionReasons,
  workerNeedsAttention,
} from '../src/features/people/payrollReview.js'

describe('payroll period, status steps and posting messages', () => {
  it('formats periods and plain-English run statuses', () => {
    assert.equal(formatPeriod(2026, 10), 'October 2026')
    assert.equal(runStatusLabel('calculated'), 'Calculated')
    assert.equal(runStatusLabel('approved'), 'Approved')
    assert.equal(runStatusLabel('disbursed'), 'Paid')
    assert.equal(runStatusLabel('paid'), 'Paid')
  })

  it('tracks step state through calculated -> approved -> disbursed', () => {
    assert.equal(runStepState('calculated', 'calculated'), 'here')
    assert.equal(runStepState('calculated', 'approved'), 'upcoming')
    assert.equal(runStepState('approved', 'calculated'), 'done')
    assert.equal(runStepState('approved', 'approved'), 'here')
    assert.equal(runStepState('approved', 'disbursed'), 'upcoming')
    assert.equal(runStepState('disbursed', 'approved'), 'done')
    assert.equal(runStepState('disbursed', 'disbursed'), 'here')
  })

  it('maps accounts posting errors to plain messages', () => {
    assert.match(payrollPostingMessage('PERIOD_CLOSED'), /closed in the books/i)
    assert.match(payrollPostingMessage('ENTRY_NOT_BALANCED'), /did not balance/i)
    assert.match(payrollPostingMessage('HTTP 403 forbidden'), /Missing access/i)
    assert.equal(payrollPostingMessage('UNKNOWN'), 'The books refused this payroll posting.')
  })
})

describe('issue wording, filtering and worker order', () => {
  it('maps known issue codes to plain English without exposing codes', () => {
    assert.equal(issueLabel('no_salary'), 'No salary structure')
    assert.equal(issueLabel('missing_attendance'), 'Missing attendance')
    assert.equal(issueLabel('pending_bonus'), 'Pending bonus')
    assert.equal(issueLabel('pending_claim'), 'Pending claim')
    assert.equal(issueLabel('pending_overtime'), 'Pending overtime')
    assert.equal(issueLabel('unpaid_leave'), 'Unpaid leave')
  })

  it('flags workers without a payslip even if issues is empty', () => {
    const w = { worker_id: 'w1', name: 'Asha', code: 'E01', payslip: null, issues: [] }
    assert.equal(workerNeedsAttention(w), true)
    assert.deepEqual(workerAttentionReasons(w), ['No payslip'])
    assert.equal(noPayslipReason(w, null), 'No salary structure on file')
  })

  it('filters by All / Needs attention and searches name, code and issues', () => {
    const workers = [
      { worker_id: '1', name: 'Riya Verma', code: 'EMP-1', payslip: { id: 'p1' }, issues: [] },
      { worker_id: '2', name: 'Arjun Nair', code: 'EMP-2', payslip: { id: 'p2' }, issues: ['pending_bonus'] },
      { worker_id: '3', name: 'Neha Das', code: 'EMP-3', payslip: null, issues: ['no_salary'] },
    ]
    assert.equal(filterReviewWorkers(workers, { filter: 'all' }).length, 3)
    assert.deepEqual(
      filterReviewWorkers(workers, { filter: 'attention' }).map((w) => w.worker_id),
      ['2', '3'],
    )
    assert.deepEqual(
      filterReviewWorkers(workers, { query: 'bonus' }).map((w) => w.worker_id),
      ['2'],
    )
    assert.deepEqual(
      filterReviewWorkers(workers, { query: 'emp-1' }).map((w) => w.worker_id),
      ['1'],
    )
  })

  it('finds previous and next employee in the run order', () => {
    const workers = [{ worker_id: 'a' }, { worker_id: 'b' }, { worker_id: 'c' }]
    assert.equal(neighborWorkers(workers, 'a').prev, null)
    assert.equal(neighborWorkers(workers, 'a').next.worker_id, 'b')
    assert.equal(neighborWorkers(workers, 'b').prev.worker_id, 'a')
    assert.equal(neighborWorkers(workers, 'b').next.worker_id, 'c')
    assert.equal(neighborWorkers(workers, 'c').next, null)
    assert.equal(neighborWorkers(workers, 'missing').index, -1)
  })
})

describe('day wording and controls', () => {
  it('labels day kinds, leave parts and late states plainly', () => {
    assert.equal(dayKindLabel('regularized'), 'Corrected')
    assert.equal(dayKindLabel('missing'), 'Not marked')
    assert.equal(dayKindLabel('weekly_off'), 'Weekly off')
    assert.equal(leavePartLabel('first_half'), 'First half')
    assert.equal(leavePartLabel('short_leave'), 'Short leave')
    assert.equal(lateStatusLabel('free'), 'Free late')
    assert.equal(lateStatusLabel('counted'), 'Counted')
  })

  it('distinguishes days needing a look from ordinary present/off days', () => {
    assert.equal(dayNeedsLook({ kind: 'present', cut_days: 0, missing: false, late: null, leave: [] }), false)
    assert.equal(dayNeedsLook({ kind: 'weekly_off', cut_days: 0, missing: false, late: null, leave: [] }), false)
    assert.equal(dayNeedsLook({ kind: 'absent', cut_days: 1, missing: false, late: null, leave: [] }), true)
    assert.equal(dayNeedsLook({ kind: 'present', cut_days: 0, missing: false, late: 'counted', leave: [] }), true)
    assert.equal(dayNeedsLook({ kind: 'missing', cut_days: 0, missing: true, late: null, leave: [] }), true)
    assert.equal(dayNeedsLook({ kind: 'leave', cut_days: 0, missing: false, late: null, leave: [{ plan: 'Sick', part: 'full_day', paid: true }] }), true)
  })

  it('explains pay impact and gates late/leave decision buttons', () => {
    assert.equal(dayPayImpact({ cut_days: 1 }), '1 day cut')
    assert.equal(dayPayImpact({ cut_days: 0.5 }), '0.5 day cut')
    assert.equal(dayPayImpact({ cut_days: 0, late: 'counted' }), 'Late counted')
    assert.equal(dayPayImpact({ cut_days: 0, late: 'allowed' }), 'Late allowed')
    assert.equal(dayPayImpact({ cut_days: 0, missing: true }), 'No cut (not marked)')
    assert.equal(dayPayImpact({ cut_days: 0 }), 'No cut')

    assert.equal(canDecideLate({ late: 'counted', decision: null }), true)
    assert.equal(canDecideLate({ late: null, decision: { late_decision: 'allowed' } }), true)
    assert.equal(canDecideLate({ late: null, decision: null }), false)

    assert.equal(canDecideLeave({ leave: [{ part: 'short_leave' }], decision: null }), false)
    assert.equal(canDecideLeave({ leave: [{ part: 'full_day' }], decision: null }), true)
    assert.equal(canDecideLeave({ leave: [], decision: { leave_paid: true } }), true)
  })

  it('formats plain dates without shifting and UTC clock times in org timezone', () => {
    assert.deepEqual(formatWorkDay('2026-10-05'), { date: '05-10-2026', weekday: 'Mon' })
    const time = formatClockTime('2026-10-05T03:45:00', 'Asia/Kolkata')
    assert.match(time, /9:15/)
    assert.equal(formatClockTime(null, 'Asia/Kolkata'), '—')
  })

  it('summarises policy without internal enum codes', () => {
    assert.equal(policySummaryText({ late_method: 'none' }), 'Late deductions are turned off.')
    const text = policySummaryText({
      late_method: 'per_count',
      free_lates_per_month: 2,
      lates_per_deduction: 3,
      deduction_day_fraction: 0.5,
    })
    assert.match(text, /0\.5 day/)
    assert.match(text, /every 3 counted lates/)
    assert.match(text, /The first 2 lates each month are free/)
    assert.doesNotMatch(text, /per_count/)
  })
})

describe('buildPayslipLines', () => {
  it('sums exactly to gross, deductions and net without double-counting attendance_cut', () => {
    const payslip = {
      basic_earned: '28000.00',
      allowances_earned: '11200.00',
      attendance_cut: '2800.00',
      post_allowance_pay: '1000.00',
      overtime_pay: '500.00',
      bonus_pay: '2000.00',
      reimbursements_pay: '750.00',
      adjustment_earnings: '300.00',
      late_deduction: '400.00',
      adjustment_deductions: '250.00',
      gross_earned: '43100.00', // 28000+11200+1000+500+2000+750+300-400-250
      pf_amount: '1800.00',
      pt_amount: '200.00',
      tds_amount: '1500.00',
      total_deductions: '3500.00',
      net_payable: '39600.00',
    }
    const result = buildPayslipLines(payslip, [{ kind: 'deduction', amount: '250.00' }])
    assert.equal(result.grossMatches, true)
    assert.equal(result.deductionsMatches, true)
    assert.equal(result.netMatches, true)
    assert.equal(result.adjustmentCapped, false)

    const cutLine = result.earningLines.find((l) => l.key === 'attendance_cut')
    assert.equal(cutLine.isInfoOnly, true)
    assert.equal(cutLine.note, 'Already taken off above')

    assert.deepEqual(
      result.deductionLines.map((l) => l.label),
      ['PF', 'PT', 'TDS'],
    )
  })

  it('flags when one-off deductions were reduced to keep pay non-negative', () => {
    const payslip = {
      basic_earned: '1000.00',
      allowances_earned: '0.00',
      attendance_cut: '0.00',
      post_allowance_pay: '0.00',
      overtime_pay: '0.00',
      bonus_pay: '0.00',
      reimbursements_pay: '0.00',
      adjustment_earnings: '0.00',
      late_deduction: '0.00',
      adjustment_deductions: '1000.00',
      gross_earned: '0.00',
      pf_amount: '0.00',
      pt_amount: '0.00',
      tds_amount: '0.00',
      total_deductions: '0.00',
      net_payable: '0.00',
    }
    const result = buildPayslipLines(payslip, [{ kind: 'deduction', amount: '1500.00' }])
    assert.equal(result.grossMatches, true)
    assert.equal(result.adjustmentCapped, true)
    const ded = result.earningLines.find((l) => l.key === 'adjustment_deductions')
    assert.match(ded.note, /below zero/)
  })
})

it('a weekly off or holiday inside a leave has nothing to decide', () => {
  const leave = [{ plan: 'Annual', part: 'full_day', paid: false }]
  for (const kind of ['weekly_off', 'holiday']) {
    assert.equal(canDecideLeave({ kind, leave }), false)
    assert.equal(dayNeedsLook({ kind, leave }), false)
  }
  assert.equal(canDecideLeave({ kind: 'leave', leave }), true)
})

describe('late rules policy validation and payload', () => {
  it('detects unsaved changes with normalized numeric values', () => {
    const a = policyToForm({
      late_method: 'per_count',
      free_lates_per_month: 2,
      lates_per_deduction: 3,
      deduction_day_fraction: '0.50',
      fixed_amount_per_late: '0.00',
      half_day_cut: false,
    })
    assert.equal(policyFormSignature(a), policyFormSignature({ ...a, deduction_day_fraction: '0.5' }))
    assert.notEqual(policyFormSignature(a), policyFormSignature({ ...a, half_day_cut: true }))
  })

  it('validates limits only for the fields the selected method uses', () => {
    assert.equal(validatePolicyForm({ late_method: 'none', free_lates_per_month: '99', fixed_amount_per_late: '-1' }).valid, true)

    assert.equal(validatePolicyForm({ late_method: 'per_count', free_lates_per_month: '0', lates_per_deduction: '3', deduction_day_fraction: '0.5' }).valid, true)
    assert.equal(validatePolicyForm({ late_method: 'per_count', free_lates_per_month: '32', lates_per_deduction: '0', deduction_day_fraction: '0' }).valid, false)
    assert.equal(validatePolicyForm({ late_method: 'per_count', free_lates_per_month: '1.5', lates_per_deduction: '3', deduction_day_fraction: '5.1' }).valid, false)

    assert.equal(validatePolicyForm({ late_method: 'fixed', free_lates_per_month: '2', fixed_amount_per_late: '0' }).valid, false)
    assert.equal(validatePolicyForm({ late_method: 'fixed', free_lates_per_month: '2', fixed_amount_per_late: '150' }).valid, true)

    assert.equal(validatePolicyForm({ late_method: 'minutes', free_lates_per_month: '31', fixed_amount_per_late: '0' }).valid, true)
    assert.equal(validatePolicyForm({ late_method: 'minutes', free_lates_per_month: '-1' }).valid, false)
  })

  it('keeps hidden fields valid when building PUT /payroll/policy payload', () => {
    const saved = {
      late_method: 'fixed',
      free_lates_per_month: 2,
      lates_per_deduction: 3,
      deduction_day_fraction: '0.50',
      fixed_amount_per_late: '200.00',
      half_day_cut: true,
    }
    assert.deepEqual(
      buildPolicyPayload(
        {
          late_method: 'per_count',
          free_lates_per_month: '1',
          lates_per_deduction: '4',
          deduction_day_fraction: '0.25',
          fixed_amount_per_late: '-50',
          half_day_cut: false,
        },
        saved,
      ),
      {
        late_method: 'per_count',
        free_lates_per_month: 1,
        lates_per_deduction: 4,
        deduction_day_fraction: '0.25',
        fixed_amount_per_late: '200.00',
        half_day_cut: false,
      },
    )
    assert.deepEqual(
      buildPolicyPayload(
        {
          late_method: 'none',
          free_lates_per_month: 'bad',
          lates_per_deduction: '0',
          deduction_day_fraction: '9',
          fixed_amount_per_late: '',
          half_day_cut: true,
        },
        null,
      ),
      {
        late_method: 'none',
        free_lates_per_month: 0,
        lates_per_deduction: 3,
        deduction_day_fraction: '0.50',
        fixed_amount_per_late: '0.00',
        half_day_cut: true,
      },
    )
  })
})

describe('calculateLateExample', () => {
  it('rounds half up to two decimal places', () => {
    assert.equal(roundMoneyHalfUp(1.005), 1.01)
    assert.equal(roundMoneyHalfUp(2.345), 2.35)
    assert.equal(roundMoneyHalfUp(10.124), 10.12)
  })

  it('matches services/payroll_rules.py for every late method and half-day switch', () => {
    // none
    const noneRes = calculateLateExample({ late_method: 'none', half_day_cut: false }, { salary: 30000, daysInMonth: 30, totalLates: 7 })
    assert.equal(noneRes.deduction, 0)
    assert.equal(noneRes.halfDayDeduction, 0)

    // per_count: 7 lates - 2 free = 5 counted; floor(5 / 3) = 1 whole group (2 leftover ignored); 1 * 0.5 * 1000 = 500
    const perRes = calculateLateExample(
      { late_method: 'per_count', free_lates_per_month: 2, lates_per_deduction: 3, deduction_day_fraction: 0.5, half_day_cut: true },
      { salary: 30000, daysInMonth: 30, totalLates: 7 },
    )
    assert.equal(perRes.dayRate, 1000)
    assert.equal(perRes.freeUsed, 2)
    assert.equal(perRes.counted, 5)
    assert.equal(perRes.groups, 1)
    assert.equal(perRes.leftover, 2)
    assert.equal(perRes.deduction, 500)
    assert.equal(perRes.halfDayDeduction, 500)

    // fixed: 7 - 10 free = 0 counted -> 0
    const freeCoversAll = calculateLateExample(
      { late_method: 'fixed', free_lates_per_month: 10, fixed_amount_per_late: 250 },
      { salary: 30000, daysInMonth: 30, totalLates: 7 },
    )
    assert.equal(freeCoversAll.freeUsed, 7)
    assert.equal(freeCoversAll.counted, 0)
    assert.equal(freeCoversAll.deduction, 0)

    // fixed: 7 - 2 free = 5 counted * 125.50 = 627.50
    const fixedRes = calculateLateExample(
      { late_method: 'fixed', free_lates_per_month: 2, fixed_amount_per_late: 125.5 },
      { salary: 30000, daysInMonth: 30, totalLates: 7 },
    )
    assert.equal(fixedRes.deduction, 627.5)

    // minutes: (7 - 1 = 6 counted) * 20 min = 120 min; 120 * (30000 / 30) / (8 * 60) = 120 * 1000 / 480 = 250
    const minRes = calculateLateExample(
      { late_method: 'minutes', free_lates_per_month: 1 },
      { salary: 30000, daysInMonth: 30, totalLates: 7, minutesPerLate: 20, shiftHours: 8 },
    )
    assert.equal(minRes.counted, 6)
    assert.equal(minRes.countedMinutes, 120)
    assert.equal(minRes.deduction, 250)

    // minutes rounding half up: 31 days, 30000 salary -> dayRate 967.741935...; 1 * 15 min / 480 = 30.2419... -> 30.24
    const minRound = calculateLateExample(
      { late_method: 'minutes', free_lates_per_month: 0 },
      { salary: 30000, daysInMonth: 31, totalLates: 1, minutesPerLate: 15, shiftHours: 8 },
    )
    assert.equal(minRound.deduction, 30.24)
  })
})

describe('late permissions and employee days affecting pay', () => {
  it('validates scope, self-selection, date span (max 366 days) and reason', () => {
    assert.equal(permissionSpanDays('2026-01-01', '2026-01-01'), 1)
    assert.equal(permissionSpanDays('2026-01-01', '2027-01-01'), 366)
    assert.equal(permissionSpanDays('2026-01-01', '2027-01-02'), 367)

    assert.equal(
      validateLatePermissionForm(
        { scope: 'company', start_date: '2026-10-01', end_date: '2026-10-01', reason: 'Heavy rain' },
      ).valid,
      true,
    )
    assert.equal(
      validateLatePermissionForm(
        { scope: 'company', start_date: '2026-01-01', end_date: '2027-01-02', reason: 'Too long' },
      ).errors.end_date,
      'A late permission can cover at most 366 days.',
    )
    assert.equal(
      validateLatePermissionForm(
        { scope: 'worker', worker_id: 'me', start_date: '2026-10-01', end_date: '2026-10-01', reason: 'Traffic' },
        { myWorkerId: 'me' },
      ).errors.worker_id,
      'You cannot give a late permission to yourself.',
    )
    assert.equal(
      validateLatePermissionForm(
        { scope: 'unit', unit_id: '', start_date: '2026-10-02', end_date: '2026-10-01', reason: '   ' },
      ).valid,
      false,
    )
  })

  it('builds clean payloads and human-readable scope labels', () => {
    assert.deepEqual(
      buildLatePermissionPayload({
        scope: 'company',
        unit_id: 'u1',
        worker_id: 'w1',
        start_date: '2026-10-01',
        end_date: '2026-10-02',
        reason: '  Metro strike  ',
      }),
      {
        scope: 'company',
        unit_id: null,
        worker_id: null,
        start_date: '2026-10-01',
        end_date: '2026-10-02',
        reason: 'Metro strike',
      },
    )
    assert.equal(latePermissionScopeLabel({ scope: 'company' }), 'Everyone')
    assert.equal(
      latePermissionScopeLabel({ scope: 'unit', unit_id: 'u1' }, { unitName: (id) => (id === 'u1' ? 'Engineering' : null) }),
      'Engineering',
    )
    assert.equal(latePermissionScopeLabel({ scope: 'worker', worker_id: 'w1', worker_name: 'Asha Rao' }), 'Asha Rao')
  })

  it('lists only days that affected pay and handles missing day_lines', () => {
    assert.deepEqual(daysAffectingPay(null), [])
    assert.deepEqual(daysAffectingPay(undefined), [])
    const rows = daysAffectingPay([
      { date: '2026-10-01', kind: 'present', cut_days: 0, late: null, leave: [], missing: false },
      { date: '2026-10-02', kind: 'holiday', cut_days: 0, late: null, leave: [{ plan: 'Annual', part: 'full_day', paid: false }], missing: false },
      { date: '2026-10-03', kind: 'present', cut_days: 0, late: 'counted', leave: [], missing: false },
      { date: '2026-10-04', kind: 'absent', cut_days: 1, late: null, leave: [], missing: false },
      { date: '2026-10-05', kind: 'leave', cut_days: 0, late: null, leave: [{ plan: 'Sick', part: 'full_day', paid: true }], missing: false },
    ])
    assert.deepEqual(rows.map((r) => r.date), ['2026-10-03', '2026-10-04', '2026-10-05'])
  })
})
