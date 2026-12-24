// Pure rules and helpers for employee background verification (V2).
// No React, no @/ imports (tested in tests/verification.test.mjs).

import {
  LETTER_FILE_ACCEPT,
  LETTER_FILE_MAX_BYTES,
  letterFileError,
} from './letters.js'

export {
  LETTER_FILE_ACCEPT as VERIFICATION_FILE_ACCEPT,
  LETTER_FILE_MAX_BYTES as VERIFICATION_FILE_MAX_BYTES,
  letterFileError as verificationFileError,
}

export const NOTE_MAX_LENGTH = 2000

export const CHECK_TYPE_ORDER = ['identity', 'address', 'education', 'employment', 'reference']

export const CHECK_LABELS = {
  identity: 'Identity',
  address: 'Address',
  education: 'Education',
  employment: 'Past employment',
  reference: 'Reference',
}

export const EDUCATION_LEVEL_LABELS = {
  phd: 'PhD',
  post_graduation: 'Post-graduation',
  graduation: 'Graduation',
  diploma: 'Diploma',
  iti: 'ITI',
  class_12: '12th',
  class_10: '10th',
  other: 'Other',
}

export const OVERALL_RESULT_META = {
  consent_needed: {
    label: 'Consent needed',
    badgeStatus: 'ver-consent-needed',
    summary: 'Background verification has not finished yet because active consent is needed.',
  },
  in_progress: {
    label: 'In progress',
    badgeStatus: 'ver-in-progress',
    summary: 'Checks are underway. Complete the remaining items to finish verification.',
  },
  mismatch: {
    label: 'Mismatch found',
    badgeStatus: 'ver-mismatch',
    summary: 'All checks are finished, and at least one item did not match. This only informs HR; nothing changes automatically on the employee record.',
  },
  incomplete: {
    label: 'Finished, incomplete',
    badgeStatus: 'ver-incomplete',
    summary: 'All checks are finished, though at least one item could not be verified.',
  },
  verified: {
    label: 'Verified',
    badgeStatus: 'verified',
    summary: 'All required verification checks are complete.',
  },
}

export const CHECK_STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'verified', label: 'Verified' },
  { value: 'mismatch', label: 'Mismatch' },
  { value: 'could_not_verify', label: 'Could not verify' },
  { value: 'not_needed', label: 'Not needed' },
]

export const CHECK_STATUS_LABELS = Object.fromEntries(
  CHECK_STATUS_OPTIONS.map((item) => [item.value, item.label]),
)

export const NOTE_REQUIRED_STATUSES = new Set(['mismatch', 'could_not_verify', 'not_needed'])
export const NO_EDUCATION_ENTRY_STATUSES = new Set(['not_needed', 'could_not_verify'])

export const CHECK_DETAIL_FIELDS = {
  identity: [],
  education: [],
  address: [
    { key: 'address', label: 'Address checked', maxLength: 500, multiline: true, placeholder: 'Street, city and PIN code' },
    { key: 'period', label: 'Period stayed', maxLength: 150, placeholder: 'e.g. 2022–2026' },
  ],
  employment: [
    { key: 'company', label: 'Company', maxLength: 200 },
    { key: 'designation', label: 'Designation', maxLength: 150 },
    { key: 'from', label: 'From', maxLength: 50, placeholder: 'e.g. Jan 2020' },
    { key: 'to', label: 'To', maxLength: 50, placeholder: 'e.g. Dec 2022' },
    { key: 'contact', label: 'HR or manager contact', maxLength: 200, placeholder: 'Email or phone' },
  ],
  reference: [
    { key: 'name', label: 'Reference name', maxLength: 200 },
    { key: 'relation', label: 'Relation', maxLength: 150, placeholder: 'e.g. Former manager' },
    { key: 'contact', label: 'Contact', maxLength: 200, placeholder: 'Email or phone' },
  ],
}

export function overallResultMeta(result) {
  return OVERALL_RESULT_META[result] || {
    label: result ? String(result).replace(/_/g, ' ') : 'Unknown',
    badgeStatus: 'open',
    summary: '',
  }
}

export function checkStatusLabel(status) {
  return CHECK_STATUS_LABELS[status] || (status ? String(status).replace(/_/g, ' ') : 'Open')
}

export function checkBadgeStatus(status) {
  if (status === 'verified') return 'verified'
  if (status === 'mismatch') return 'ver-mismatch'
  if (status === 'could_not_verify') return 'ver-incomplete'
  if (status === 'not_needed') return 'ver-not-needed'
  return 'ver-open'
}

export function consentMethodLabel(method) {
  if (method === 'in_app') return 'Given in app'
  if (method === 'paper') return 'Signed paper form'
  return method ? String(method).replace(/_/g, ' ') : 'Unknown'
}

export function employeeStageLabel(stage) {
  if (stage === 'finished') return 'Finished'
  if (stage === 'in_progress') return 'In progress'
  return 'Waiting'
}

export function employeeStageBadge(stage) {
  if (stage === 'finished') return 'verified'
  if (stage === 'in_progress') return 'ver-in-progress'
  return 'ver-open'
}

// Onboarding checklist status for the employee's OWN view (never says "verified" because
// the backend marks all-finished including mismatch as "verified" for onboarding completion).
export function onboardingVerificationStage(status) {
  if (status === 'verified') return { stage: 'finished', label: 'Finished', badgeStatus: 'verified' }
  if (status === 'uploaded') return { stage: 'in_progress', label: 'In progress', badgeStatus: 'ver-in-progress' }
  return { stage: 'waiting', label: 'Waiting', badgeStatus: 'ver-open' }
}

export function noteRequiredForStatus(status) {
  return NOTE_REQUIRED_STATUSES.has(status)
}

export function statusOptionsForCheck(checkType, { hasEducationEntry = true } = {}) {
  if (checkType === 'education' && !hasEducationEntry) {
    return CHECK_STATUS_OPTIONS.filter((opt) => NO_EDUCATION_ENTRY_STATUSES.has(opt.value))
  }
  return CHECK_STATUS_OPTIONS
}

export function actionLockReason({ canManage = false, hasActiveConsent = false, closed = false } = {}) {
  if (closed) return 'This employee has left, so verification records are read only.'
  if (!canManage) return 'You can view these checks, but you do not have permission to record changes.'
  if (!hasActiveConsent) return 'Record consent before adding results or proof files.'
  return ''
}

export function nextStepMessage(data) {
  if (!data) return ''
  const hasConsent = Boolean(data.active_consent)
  const canManage = Boolean(data.can_manage)
  const checks = Array.isArray(data.checks) ? data.checks : []
  const openLabels = checks.filter((c) => c.status === 'open').map((c) => c.label || CHECK_LABELS[c.check_type] || c.check_type)

  if (data.overall_result === 'verified') {
    return 'All checks are complete. No further action is needed.'
  }
  if (data.overall_result === 'mismatch') {
    return 'Review the mismatched items and follow your company policy. Nothing changes automatically.'
  }
  if (data.overall_result === 'incomplete') {
    return 'Some items could not be verified. Follow up with the employee or record an updated result when available.'
  }
  if (!hasConsent) {
    if (!canManage) return 'Waiting for active employee consent before HR can continue verification.'
    return data.has_login
      ? 'Ask the employee for consent, or record a signed paper consent form.'
      : 'Record a signed paper consent form to begin the checks.'
  }
  if (openLabels.length === 1) {
    return canManage
      ? `Record the result for ${openLabels[0]} to finish verification.`
      : `Waiting for HR to finish ${openLabels[0]}.`
  }
  if (openLabels.length > 1) {
    return canManage
      ? `Record results for the remaining ${openLabels.length} checks: ${openLabels.join(', ')}.`
      : `Waiting for HR to finish ${openLabels.length} remaining checks.`
  }
  return 'Checks are up to date.'
}

export function initialCheckForm(checkType, row, { hasEducationEntry = true } = {}) {
  const options = statusOptionsForCheck(checkType, { hasEducationEntry })
  const currentStatus = row?.status && options.some((opt) => opt.value === row.status)
    ? row.status
    : options[0]?.value || 'open'
  const fields = CHECK_DETAIL_FIELDS[checkType] || []
  const details = {}
  for (const field of fields) {
    details[field.key] = row?.details?.[field.key] || ''
  }
  return {
    status: currentStatus,
    note: row?.result_note || '',
    details,
  }
}

export function validateCheckForm(checkType, { status, note, details, hasEducationEntry = true } = {}) {
  const errors = {}
  const allowedOptions = statusOptionsForCheck(checkType, { hasEducationEntry })
  if (!allowedOptions.some((opt) => opt.value === status)) {
    errors.status = checkType === 'education' && !hasEducationEntry
      ? 'Without education entries, choose Not needed or Could not verify.'
      : 'Choose a valid result.'
  }
  const trimmedNote = String(note || '').trim()
  if (NOTE_REQUIRED_STATUSES.has(status) && !trimmedNote) {
    errors.note = `Add a short note explaining why this is marked "${checkStatusLabel(status)}".`
  } else if (trimmedNote.length > NOTE_MAX_LENGTH) {
    errors.note = `Keep the note to ${NOTE_MAX_LENGTH} characters or fewer.`
  }

  for (const field of CHECK_DETAIL_FIELDS[checkType] || []) {
    const val = String(details?.[field.key] || '').trim()
    if (val.length > field.maxLength) {
      errors[`details.${field.key}`] = `Keep ${field.label.toLowerCase()} to ${field.maxLength} characters or fewer.`
    }
  }
  return errors
}

export function buildCheckPayload(checkType, { status, note, details, educationEntryId } = {}) {
  const payload = {
    status,
    note: String(note || '').trim() || null,
  }
  const fields = CHECK_DETAIL_FIELDS[checkType] || []
  if (fields.length > 0) {
    const cleaned = {}
    let hasValue = false
    for (const field of fields) {
      const value = String(details?.[field.key] || '').trim()
      cleaned[field.key] = value || null
      if (value) hasValue = true
    }
    payload.details = hasValue ? cleaned : null
  }
  if (checkType === 'education' && educationEntryId) {
    payload.education_entry_id = educationEntryId
  }
  return payload
}

export function buildDetailsSummary(checkType, details) {
  if (!details || typeof details !== 'object') return []
  const fields = CHECK_DETAIL_FIELDS[checkType] || []
  return fields
    .map((field) => ({ key: field.key, label: field.label, value: details[field.key] }))
    .filter((item) => item.value && String(item.value).trim())
}

export function validatePaperConsentForm({ givenOn, note, scanFile } = {}, todayIso = '') {
  const errors = {}
  const dateStr = String(givenOn || '').trim()
  if (!dateStr) {
    errors.given_on = 'Choose the date the employee signed the consent form.'
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    errors.given_on = 'Enter a valid date.'
  } else if (todayIso && dateStr > todayIso) {
    errors.given_on = 'Consent date cannot be in the future.'
  }
  const trimmedNote = String(note || '').trim()
  if (trimmedNote.length > NOTE_MAX_LENGTH) {
    errors.note = `Keep the note to ${NOTE_MAX_LENGTH} characters or fewer.`
  }
  if (scanFile) {
    const fileProblem = letterFileError(scanFile)
    if (fileProblem) errors.scan = fileProblem
  }
  return errors
}

export function educationEntryTitle(entry) {
  if (!entry) return 'Education entry'
  const level = EDUCATION_LEVEL_LABELS[entry.level] || String(entry.level || 'Education').replace(/_/g, ' ')
  const detail = entry.degree || entry.board
  return detail ? `${level} · ${detail}` : level
}

export function formatEducationEntryMeta(entry) {
  if (!entry) return ''
  const parts = []
  if (entry.specialisation) parts.push(entry.specialisation)
  else if (entry.stream) parts.push(entry.stream)
  if (entry.institution) parts.push(entry.institution)
  if (entry.still_studying) {
    parts.push(entry.start_year ? `${entry.start_year}–now` : 'Studying now')
  } else if (entry.start_year && entry.end_year) {
    parts.push(entry.start_year === entry.end_year ? String(entry.start_year) : `${entry.start_year}–${entry.end_year}`)
  } else if (entry.end_year) {
    parts.push(String(entry.end_year))
  } else if (entry.start_year) {
    parts.push(String(entry.start_year))
  }
  return parts.join(' · ')
}

export function latestWithdrawalTimestamp(history) {
  if (!Array.isArray(history)) return null
  let latest = null
  for (const item of history) {
    if (!item?.withdrawn_at) continue
    if (!latest || String(item.withdrawn_at) > String(latest)) {
      latest = item.withdrawn_at
    }
  }
  return latest
}
