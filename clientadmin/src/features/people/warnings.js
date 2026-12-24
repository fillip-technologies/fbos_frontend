// Pure rules, labels and validators for disciplinary cases and warnings
// (no React, no @/ imports: tested in tests/warnings.test.mjs).

export const DESCRIPTION_MAX = 5000
export const INTERNAL_NOTE_MAX = 5000
export const REPLY_MAX = 5000
export const REASON_MAX = 5000
export const WITHDRAW_REASON_MAX = 2000
export const WARNING_ACTIVE_MONTHS_MIN = 1
export const WARNING_ACTIVE_MONTHS_MAX = 60

// Matches 10_people/services/discipline_rules.py
export const CASE_CATEGORIES = [
  { value: 'attendance', label: 'Attendance' },
  { value: 'misconduct', label: 'Misconduct' },
  { value: 'performance', label: 'Performance' },
  { value: 'policy_breach', label: 'Policy breach' },
  { value: 'safety', label: 'Safety' },
  { value: 'other', label: 'Other' },
]

export const CASE_CATEGORY_LABELS = Object.fromEntries(CASE_CATEGORIES.map((c) => [c.value, c.label]))

export const CASE_DECISION_OPTIONS = [
  {
    value: 'no_action',
    label: 'No action',
    description: 'Close the case without a warning. The employee is told right away.',
  },
  {
    value: 'verbal_warning',
    label: 'Verbal warning',
    description: 'Record a verbal warning on file. A warning letter is drafted to issue.',
  },
  {
    value: 'written_warning',
    label: 'Written warning',
    description: 'Place a formal written warning on file. A warning letter is drafted to issue.',
  },
  {
    value: 'final_warning',
    label: 'Final warning',
    description: 'Place a final warning on file before stronger action. A warning letter is drafted to issue.',
  },
]

export const CASE_DECISION_LABELS = Object.fromEntries(CASE_DECISION_OPTIONS.map((d) => [d.value, d.label]))

export const WARNING_DECISIONS = new Set(['verbal_warning', 'written_warning', 'final_warning'])

export const CASE_STATUS_TABS = [
  { value: 'reported', label: 'Reported' },
  { value: 'awaiting_reply', label: 'Waiting for reply' },
  { value: 'replied', label: 'Replied' },
  { value: 'decided', label: 'Decided' },
  { value: 'withdrawn', label: 'Withdrawn' },
  { value: '', label: 'All' },
]

export const CASE_STATUS_LABELS = {
  reported: 'Reported',
  awaiting_reply: 'Waiting for reply',
  replied: 'Replied',
  decided: 'Decided',
  withdrawn: 'Withdrawn',
}

export const MY_CASE_STATUS_LABELS = {
  awaiting_reply: 'Waiting for your reply',
  under_review: 'Being reviewed',
  closed: 'Closed',
  withdrawn: 'Withdrawn',
}

export function caseCategoryLabel(category) {
  return CASE_CATEGORY_LABELS[category] || (category ? String(category).replace(/_/g, ' ') : 'Other')
}

export function caseStatusLabel(status) {
  return CASE_STATUS_LABELS[status] || (status ? String(status).replace(/_/g, ' ') : 'Unknown')
}

export function myCaseStatusLabel(status) {
  return MY_CASE_STATUS_LABELS[status] || (status ? String(status).replace(/_/g, ' ') : 'Unknown')
}

export function caseDecisionLabel(decision) {
  return CASE_DECISION_LABELS[decision] || (decision ? String(decision).replace(/_/g, ' ') : '')
}

export function isWarningDecision(decision) {
  return WARNING_DECISIONS.has(decision)
}

export function formatMonths(months) {
  const n = Number(months)
  if (!Number.isFinite(n) || n <= 0) return ''
  return n === 1 ? '1 month' : `${n} months`
}

// Active / expired state for a decided warning case.
export function activeWarningState(caseItem) {
  if (!caseItem || caseItem.status !== 'decided' || !isWarningDecision(caseItem.decision)) return null
  if (!caseItem.warning_issued_at || !caseItem.active_until) return 'pending_issue'
  return caseItem.is_active ? 'active' : 'expired'
}

export function isReplyLate(caseItem, today) {
  if (!caseItem || caseItem.status !== 'awaiting_reply' || !caseItem.reply_due_date) return false
  if (typeof caseItem.reply_overdue === 'boolean') return caseItem.reply_overdue
  return Boolean(today && today > caseItem.reply_due_date)
}

function findDraftLetter(caseItem, letterType) {
  const letters = Array.isArray(caseItem?.letters) ? caseItem.letters : []
  return letters.find((l) => l.letter_type === letterType && l.status === 'draft') || null
}

// Computes the single clear "Next step" state for /people/warnings/:id, in plan order.
export function caseNextStep(caseItem, { currentUserId = null, canReadLetters = false } = {}) {
  if (!caseItem) return null
  const actions = caseItem.actions || {}
  const status = caseItem.status
  const isReporter = Boolean(currentUserId && caseItem.reported_by === currentUserId)

  if (status === 'withdrawn') {
    return {
      kind: 'withdrawn',
      title: 'Case withdrawn',
      tone: 'muted',
      summary: 'This case was withdrawn and is kept for the record.',
    }
  }

  if (status === 'reported') {
    const noticeDraft = findDraftLetter(caseItem, 'explanation_notice')
    if (noticeDraft) {
      return {
        kind: 'issue_notice',
        title: 'Check and issue the request letter',
        tone: 'info',
        letterId: noticeDraft.id,
        canOpenLetter: Boolean(canReadLetters),
        canChangeDueDate: Boolean(actions.ask_explanation),
        summary: 'A draft request for explanation is ready. Issuing it sends the request to the employee and starts the reply clock.',
      }
    }
    return {
      kind: 'ask_explanation',
      title: 'Ask for an explanation',
      tone: 'info',
      canAsk: Boolean(actions.ask_explanation),
      summary: 'Set a reply due date after today to draft the request for explanation letter.',
    }
  }

  if (status === 'awaiting_reply' && !actions.decide) {
    return {
      kind: 'waiting',
      title: 'Waiting for the employee’s reply',
      tone: caseItem.reply_overdue ? 'warning' : 'info',
      dueDate: caseItem.reply_due_date || null,
      overdue: Boolean(caseItem.reply_overdue),
      canRecordReply: Boolean(actions.record_reply),
      summary: caseItem.reply_due_date
        ? `Waiting for ${caseItem.worker_name || 'the employee'} to reply.`
        : `Waiting for ${caseItem.worker_name || 'the employee'} to reply.`,
    }
  }

  if (actions.decide) {
    const noReplyReceived = !caseItem.reply_text && !caseItem.replied_at
    return {
      kind: 'decide',
      title: 'Decide this case',
      tone: 'action',
      noReplyReceived,
      canRecordReply: Boolean(actions.record_reply),
      summary: noReplyReceived
        ? 'No reply was received by the due date. You can decide this case now, or record a late paper reply first.'
        : 'The employee’s reply is ready to review. Choose an outcome and explain your reason.',
    }
  }

  if (status === 'decided') {
    const warningDraft = findDraftLetter(caseItem, 'warning')
    if (warningDraft && !caseItem.warning_issued_at) {
      return {
        kind: 'issue_warning',
        title: 'Check and issue the warning letter',
        tone: 'warning',
        letterId: warningDraft.id,
        canOpenLetter: Boolean(canReadLetters),
        isReporter,
        summary: 'The warning counts only from when the warning letter is issued.',
      }
    }
    return {
      kind: 'outcome',
      title: caseDecisionLabel(caseItem.decision) || 'Case decided',
      tone: activeWarningState(caseItem) === 'active' ? 'active' : 'muted',
      warningState: activeWarningState(caseItem),
      activeUntil: caseItem.active_until || null,
      summary:
        caseItem.decision === 'no_action'
          ? 'Closed with no warning issued.'
          : activeWarningState(caseItem) === 'active'
            ? 'This warning is active on the employee’s record.'
            : activeWarningState(caseItem) === 'expired'
              ? 'This warning has expired and stays on file.'
              : 'Decision recorded.',
    }
  }

  // Fallback (for example, replied status viewed by someone without manage rights or by the reporter).
  return {
    kind: 'waiting_decision',
    title: status === 'replied' ? 'Waiting for a decision' : caseStatusLabel(status),
    tone: 'info',
    canRecordReply: Boolean(actions.record_reply),
    summary: actions.decide_blocked_reason || 'No action is available for your account right now.',
  }
}

export function validateCaseCreate({ workerId, category, incidentDate, description, internalNote, today, currentUserId, workers }) {
  const errors = {}
  if (!workerId) {
    errors.worker_id = 'Choose an employee.'
  } else if (currentUserId && Array.isArray(workers)) {
    const chosen = workers.find((w) => w.id === workerId)
    if (chosen && chosen.user_id && chosen.user_id === currentUserId) {
      errors.worker_id = 'You cannot report an incident about yourself.'
    }
  }
  if (!category || !CASE_CATEGORY_LABELS[category]) {
    errors.category = 'Choose a category.'
  }
  if (!incidentDate) {
    errors.incident_date = 'Choose the date of the incident.'
  } else if (today && incidentDate > today) {
    errors.incident_date = 'Incident date cannot be in the future.'
  }
  const desc = String(description ?? '').trim()
  if (!desc) {
    errors.description = 'Describe what happened.'
  } else if (desc.length > DESCRIPTION_MAX) {
    errors.description = `Keep this to ${DESCRIPTION_MAX.toLocaleString()} characters or fewer.`
  } else if (desc.includes('{{')) {
    errors.description = "Must not contain '{{'."
  }
  if (String(internalNote ?? '').length > INTERNAL_NOTE_MAX) {
    errors.internal_note = `Keep this to ${INTERNAL_NOTE_MAX.toLocaleString()} characters or fewer.`
  }
  return errors
}

export function validateCaseEdit({ category, incidentDate, description, internalNote, today }) {
  const errors = {}
  if (!category || !CASE_CATEGORY_LABELS[category]) {
    errors.category = 'Choose a category.'
  }
  if (!incidentDate) {
    errors.incident_date = 'Choose the date of the incident.'
  } else if (today && incidentDate > today) {
    errors.incident_date = 'Incident date cannot be in the future.'
  }
  const desc = String(description ?? '').trim()
  if (!desc) {
    errors.description = 'Describe what happened.'
  } else if (desc.length > DESCRIPTION_MAX) {
    errors.description = `Keep this to ${DESCRIPTION_MAX.toLocaleString()} characters or fewer.`
  } else if (desc.includes('{{')) {
    errors.description = "Must not contain '{{'."
  }
  if (String(internalNote ?? '').length > INTERNAL_NOTE_MAX) {
    errors.internal_note = `Keep this to ${INTERNAL_NOTE_MAX.toLocaleString()} characters or fewer.`
  }
  return errors
}

export function validateAskExplanation({ replyDueDate, today }) {
  const errors = {}
  if (!replyDueDate) {
    errors.reply_due_date = 'Choose a reply due date.'
  } else if (today && replyDueDate <= today) {
    errors.reply_due_date = 'Reply due date must be after today.'
  }
  return errors
}

export function validateRecordReply({ text, repliedOn, noticeIssuedDate, today }) {
  const errors = {}
  const cleaned = String(text ?? '').trim()
  if (!cleaned) {
    errors.text = 'Enter the employee’s reply.'
  } else if (cleaned.length > REPLY_MAX) {
    errors.text = `Keep the reply to ${REPLY_MAX.toLocaleString()} characters or fewer.`
  }
  if (!repliedOn) {
    errors.replied_on = 'Choose the date the reply was received.'
  } else {
    if (today && repliedOn > today) errors.replied_on = 'Reply date cannot be in the future.'
    else if (noticeIssuedDate && repliedOn < noticeIssuedDate) {
      errors.replied_on = 'Reply date cannot be before the request letter date.'
    }
  }
  return errors
}

export function validateDecision({ decision, reason }) {
  const errors = {}
  if (!decision || !CASE_DECISION_LABELS[decision]) {
    errors.decision = 'Choose a decision.'
  }
  const cleaned = String(reason ?? '').trim()
  if (!cleaned) {
    errors.reason = 'Give a reason for this decision.'
  } else if (cleaned.length > REASON_MAX) {
    errors.reason = `Keep the reason to ${REASON_MAX.toLocaleString()} characters or fewer.`
  } else if (cleaned.includes('{{')) {
    errors.reason = "Must not contain '{{'."
  }
  return errors
}

export function validateWithdraw({ reason }) {
  const errors = {}
  const cleaned = String(reason ?? '').trim()
  if (!cleaned) {
    errors.reason = 'Give a reason for withdrawing this case.'
  } else if (cleaned.length > WITHDRAW_REASON_MAX) {
    errors.reason = `Keep the reason to ${WITHDRAW_REASON_MAX.toLocaleString()} characters or fewer.`
  }
  return errors
}

export function validateMyReply({ text }) {
  const errors = {}
  const cleaned = String(text ?? '').trim()
  if (!cleaned) {
    errors.text = 'Write your reply before sending.'
  } else if (cleaned.length > REPLY_MAX) {
    errors.text = `Keep your reply to ${REPLY_MAX.toLocaleString()} characters or fewer.`
  }
  return errors
}

export function validateWarningActiveMonths(raw) {
  const str = String(raw ?? '').trim()
  if (!str) return 'Enter a number of months from 1 to 60.'
  const num = Number(str)
  if (!Number.isInteger(num) || num < WARNING_ACTIVE_MONTHS_MIN || num > WARNING_ACTIVE_MONTHS_MAX) {
    return 'Enter a whole number of months between 1 and 60.'
  }
  return null
}

// Chronological list of who did what and when on a case detail page.
export function buildCaseActivity(caseItem) {
  if (!caseItem) return []
  const items = []
  if (caseItem.created_at) {
    items.push({
      key: 'reported',
      label: 'Incident reported',
      at: caseItem.created_at,
      userId: caseItem.reported_by || null,
      note: null,
    })
  }
  if (caseItem.notice_issued_at) {
    items.push({
      key: 'notice_issued',
      label: 'Request for explanation issued',
      at: caseItem.notice_issued_at,
      userId: caseItem.notice_issued_by || null,
      note: null,
    })
  }
  if (caseItem.replied_at) {
    items.push({
      key: 'replied',
      label: caseItem.reply_recorded_by ? 'Paper reply recorded' : 'Employee replied',
      at: caseItem.replied_at,
      userId: caseItem.reply_recorded_by || null,
      note: caseItem.reply_recorded_by ? null : caseItem.worker_name || 'Employee',
    })
  }
  if (caseItem.decided_at) {
    items.push({
      key: 'decided',
      label: `Decided: ${caseDecisionLabel(caseItem.decision) || 'Closed'}`,
      at: caseItem.decided_at,
      userId: caseItem.decided_by || null,
      note: null,
    })
  }
  if (caseItem.warning_issued_at) {
    items.push({
      key: 'warning_issued',
      label: 'Warning letter issued',
      at: caseItem.warning_issued_at,
      userId: null,
      note: null,
    })
  }
  if (caseItem.withdrawn_at) {
    items.push({
      key: 'withdrawn',
      label: 'Case withdrawn',
      at: caseItem.withdrawn_at,
      userId: caseItem.withdrawn_by || null,
      note: caseItem.withdraw_reason || null,
    })
  }
  return items.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
}

// Filters out the signed-in caller from the employee picker list.
export function pickableEmployees(workers, currentUserId) {
  if (!Array.isArray(workers)) return []
  return workers.filter((w) => !currentUserId || !w.user_id || w.user_id !== currentUserId)
}
