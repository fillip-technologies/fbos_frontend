import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  buildPayslipLines,
  canDecideLate,
  canDecideLeave,
  dayKindLabel,
  dayNeedsLook,
  dayPayImpact,
  filterReviewWorkers,
  formatClockTime,
  formatPeriod,
  formatWorkDay,
  issueLabel,
  lateStatusLabel,
  leavePartLabel,
  neighborWorkers,
  noPayslipReason,
  payrollPostingMessage,
  policySummaryText,
  runStatusLabel,
  runStepState,
  workerAttentionReasons,
  workerNeedsAttention,
} from '../src/features/people/payrollReview.js'

describe('payroll period, status steps and posting messages', () => {
  it('formats periods and plain-English run statuses', () => {
    assert.equal(formatPeriod(2026, 10), 'October 2026')
    assert.equal(runStatusLabel('calculated'), 'Calculated')
    assert.equal(runStatusLabel('approved'), 'Approved')
    assert.equal(runStatusLabel('disbursed'), 'Paid')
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
    assert.match(text, /First 2 lates are free/)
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
