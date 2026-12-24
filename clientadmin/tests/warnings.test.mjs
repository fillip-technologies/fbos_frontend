import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  DESCRIPTION_MAX,
  REPLY_MAX,
  WITHDRAW_REASON_MAX,
  activeWarningState,
  buildCaseActivity,
  caseCategoryLabel,
  caseDecisionLabel,
  caseNextStep,
  caseStatusLabel,
  formatMonths,
  isReplyLate,
  myCaseStatusLabel,
  pickableEmployees,
  validateAskExplanation,
  validateCaseCreate,
  validateCaseEdit,
  validateDecision,
  validateMyReply,
  validateRecordReply,
  validateWarningActiveMonths,
  validateWithdraw,
} from '../src/features/people/warnings.js'

describe('labels and formatting', () => {
  it('maps categories, statuses, employee statuses, decisions and months', () => {
    assert.equal(caseCategoryLabel('policy_breach'), 'Policy breach')
    assert.equal(caseStatusLabel('awaiting_reply'), 'Waiting for reply')
    assert.equal(myCaseStatusLabel('awaiting_reply'), 'Waiting for your reply')
    assert.equal(myCaseStatusLabel('under_review'), 'Being reviewed')
    assert.equal(myCaseStatusLabel('closed'), 'Closed')
    assert.equal(myCaseStatusLabel('withdrawn'), 'Withdrawn')
    assert.equal(caseDecisionLabel('final_warning'), 'Final warning')
    assert.equal(formatMonths(1), '1 month')
    assert.equal(formatMonths(12), '12 months')
  })
})

describe('activeWarningState and isReplyLate', () => {
  it('distinguishes active, expired, pending issue and non-warnings', () => {
    assert.equal(activeWarningState({ status: 'decided', decision: 'no_action' }), null)
    assert.equal(activeWarningState({ status: 'decided', decision: 'written_warning', warning_issued_at: null }), 'pending_issue')
    assert.equal(
      activeWarningState({ status: 'decided', decision: 'written_warning', warning_issued_at: '2026-01-01T00:00:00Z', active_until: '2027-01-01', is_active: true }),
      'active',
    )
    assert.equal(
      activeWarningState({ status: 'decided', decision: 'written_warning', warning_issued_at: '2024-01-01T00:00:00Z', active_until: '2025-01-01', is_active: false }),
      'expired',
    )
  })

  it('flags overdue replies accurately', () => {
    assert.equal(isReplyLate({ status: 'awaiting_reply', reply_due_date: '2026-12-20' }, '2026-12-24'), true)
    assert.equal(isReplyLate({ status: 'awaiting_reply', reply_due_date: '2026-12-24' }, '2026-12-24'), false)
    assert.equal(isReplyLate({ status: 'awaiting_reply', reply_due_date: '2026-12-24', reply_overdue: true }, '2026-12-20'), true)
    assert.equal(isReplyLate({ status: 'replied', reply_due_date: '2026-12-20' }, '2026-12-24'), false)
  })
})

describe('caseNextStep', () => {
  it('follows the exact order: ask, issue notice draft, waiting, decide, issue warning draft, outcome, withdrawn', () => {
    // 1. Reported, no draft yet
    const ask = caseNextStep({
      status: 'reported',
      letters: [],
      actions: { ask_explanation: true, decide: false },
    })
    assert.equal(ask.kind, 'ask_explanation')
    assert.equal(ask.canAsk, true)

    // 2. Reported with draft notice letter
    const issueNotice = caseNextStep(
      {
        status: 'reported',
        letters: [{ id: 'l-notice', letter_type: 'explanation_notice', status: 'draft' }],
        actions: { ask_explanation: true, decide: false },
      },
      { canReadLetters: false },
    )
    assert.equal(issueNotice.kind, 'issue_notice')
    assert.equal(issueNotice.letterId, 'l-notice')
    assert.equal(issueNotice.canOpenLetter, false)
    assert.equal(issueNotice.canChangeDueDate, true)

    // 3. Waiting for reply (not overdue, cannot decide yet)
    const waiting = caseNextStep({
      status: 'awaiting_reply',
      worker_name: 'Asha Verma',
      reply_due_date: '2026-12-30',
      reply_overdue: false,
      letters: [],
      actions: { decide: false, record_reply: true },
    })
    assert.equal(waiting.kind, 'waiting')
    assert.equal(waiting.canRecordReply, true)
    assert.equal(waiting.overdue, false)

    // 4. Can decide without reply (overdue)
    const decideNoReply = caseNextStep({
      status: 'awaiting_reply',
      reply_text: null,
      replied_at: null,
      letters: [],
      actions: { decide: true, record_reply: true },
    })
    assert.equal(decideNoReply.kind, 'decide')
    assert.equal(decideNoReply.noReplyReceived, true)
    assert.equal(decideNoReply.canRecordReply, true)

    // 5. Can decide with reply
    const decideWithReply = caseNextStep({
      status: 'replied',
      reply_text: 'Explanation',
      replied_at: '2026-12-22T10:00:00Z',
      letters: [],
      actions: { decide: true, record_reply: false },
    })
    assert.equal(decideWithReply.kind, 'decide')
    assert.equal(decideWithReply.noReplyReceived, false)

    // 6. Decided with unissued warning draft (reporter vs other user)
    const issueWarnReporter = caseNextStep(
      {
        status: 'decided',
        decision: 'written_warning',
        reported_by: 'u-1',
        warning_issued_at: null,
        letters: [{ id: 'l-warn', letter_type: 'warning', status: 'draft' }],
        actions: { decide: false },
      },
      { currentUserId: 'u-1', canReadLetters: true },
    )
    assert.equal(issueWarnReporter.kind, 'issue_warning')
    assert.equal(issueWarnReporter.isReporter, true)
    assert.equal(issueWarnReporter.canOpenLetter, true)

    // 7. Decided outcome (active warning) even if a replacement draft exists after issue
    const outcome = caseNextStep({
      status: 'decided',
      decision: 'written_warning',
      warning_issued_at: '2026-12-23T10:00:00Z',
      active_until: '2027-12-23',
      is_active: true,
      letters: [{ id: 'l-repl', letter_type: 'warning', status: 'draft' }],
      actions: { decide: false },
    })
    assert.equal(outcome.kind, 'outcome')
    assert.equal(outcome.warningState, 'active')

    // 8. Withdrawn
    const withdrawn = caseNextStep({ status: 'withdrawn', letters: [], actions: {} })
    assert.equal(withdrawn.kind, 'withdrawn')

    // 9. Replied but blocked for reporter
    const blocked = caseNextStep({
      status: 'replied',
      letters: [],
      actions: { decide: false, decide_blocked_reason: 'You reported this case, so someone else must decide it.' },
    })
    assert.equal(blocked.kind, 'waiting_decision')
    assert.match(blocked.summary, /someone else/)
  })
})

describe('validators', () => {
  const workers = [
    { id: 'w-self', user_id: 'u-1', first_name: 'Self' },
    { id: 'w-other', user_id: 'u-2', first_name: 'Asha' },
  ]

  it('validates case creation and prevents reporting self, future dates and template braces', () => {
    const selfErr = validateCaseCreate({
      workerId: 'w-self',
      category: 'attendance',
      incidentDate: '2026-12-25',
      description: 'Hello {{name}}',
      internalNote: '',
      today: '2026-12-24',
      currentUserId: 'u-1',
      workers,
    })
    assert.ok(selfErr.worker_id)
    assert.ok(selfErr.incident_date)
    assert.ok(selfErr.description)

    const ok = validateCaseCreate({
      workerId: 'w-other',
      category: 'attendance',
      incidentDate: '2026-12-24',
      description: 'Late three days in a row.',
      internalNote: 'Spoke briefly.',
      today: '2026-12-24',
      currentUserId: 'u-1',
      workers,
    })
    assert.deepEqual(ok, {})
    assert.deepEqual(pickableEmployees(workers, 'u-1').map((w) => w.id), ['w-other'])
  })

  it('validates edit, ask explanation, record reply, decision, withdraw, my reply and duration setting', () => {
    assert.ok(validateCaseEdit({ category: 'other', incidentDate: '2026-12-24', description: 'a'.repeat(DESCRIPTION_MAX + 1), today: '2026-12-24' }).description)
    assert.ok(validateAskExplanation({ replyDueDate: '2026-12-24', today: '2026-12-24' }).reply_due_date)
    assert.deepEqual(validateAskExplanation({ replyDueDate: '2026-12-25', today: '2026-12-24' }), {})

    assert.ok(validateRecordReply({ text: 'Reply', repliedOn: '2026-12-10', noticeIssuedDate: '2026-12-15', today: '2026-12-24' }).replied_on)
    assert.ok(validateRecordReply({ text: 'Reply', repliedOn: '2026-12-25', noticeIssuedDate: '2026-12-15', today: '2026-12-24' }).replied_on)
    assert.deepEqual(validateRecordReply({ text: 'Written note', repliedOn: '2026-12-20', noticeIssuedDate: '2026-12-15', today: '2026-12-24' }), {})

    assert.ok(validateDecision({ decision: '', reason: '  ' }).decision)
    assert.ok(validateDecision({ decision: 'written_warning', reason: '{{bad}}' }).reason)
    assert.deepEqual(validateDecision({ decision: 'no_action', reason: 'Explained clearly.' }), {})

    assert.ok(validateWithdraw({ reason: 'a'.repeat(WITHDRAW_REASON_MAX + 1) }).reason)
    assert.ok(validateMyReply({ text: 'a'.repeat(REPLY_MAX + 1) }).text)
    assert.deepEqual(validateMyReply({ text: 'My explanation.' }), {})

    assert.ok(validateWarningActiveMonths('0'))
    assert.ok(validateWarningActiveMonths('61'))
    assert.ok(validateWarningActiveMonths('12.5'))
    assert.ok(validateWarningActiveMonths(''))
    assert.equal(validateWarningActiveMonths('12'), null)
    assert.equal(validateWarningActiveMonths(60), null)
  })
})

describe('buildCaseActivity', () => {
  it('returns chronological events including HR-recorded reply', () => {
    const events = buildCaseActivity({
      worker_name: 'Asha Verma',
      created_at: '2026-12-01T08:00:00Z',
      reported_by: 'u-1',
      notice_issued_at: '2026-12-02T09:00:00Z',
      notice_issued_by: 'u-2',
      replied_at: '2026-12-04T10:00:00Z',
      reply_recorded_by: 'u-2',
      decided_at: '2026-12-05T11:00:00Z',
      decided_by: 'u-3',
      decision: 'verbal_warning',
      warning_issued_at: '2026-12-06T12:00:00Z',
    })
    assert.deepEqual(
      events.map((e) => e.key),
      ['reported', 'notice_issued', 'replied', 'decided', 'warning_issued'],
    )
    assert.equal(events[2].label, 'Paper reply recorded')
  })
})
