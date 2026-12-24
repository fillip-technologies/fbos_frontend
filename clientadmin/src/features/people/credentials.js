// Pure rules and helpers for employee education, certificates, and additional documents (E3).
// No React, no @/ imports (tested in tests/credentials.test.mjs).

import {
  LETTER_FILE_ACCEPT,
  LETTER_FILE_MAX_BYTES,
  letterFileError,
  safeExternalUrl,
} from './letters.js'

export {
  LETTER_FILE_ACCEPT as CREDENTIAL_FILE_ACCEPT,
  LETTER_FILE_MAX_BYTES as CREDENTIAL_FILE_MAX_BYTES,
  safeExternalUrl,
}

export const CREDENTIAL_MAX_FILES = 10
export const CREDENTIAL_MAX_ENTRIES = 50
export const CREDENTIAL_MIN_YEAR = 1950
export const CREDENTIAL_MAX_YEAR_OFFSET = 10
export const DEFAULT_CGPA_OUT_OF = 10
export const DOCUMENT_NOTE_MAX = 5000
export const REJECT_REASON_MAX = 500

// Matches 10_people/services/credentials.py LEVEL_RANK (highest first).
export const EDUCATION_LEVELS = [
  { value: 'phd', label: 'PhD', rank: 0, school: false },
  { value: 'post_graduation', label: 'Post-graduation', rank: 1, school: false },
  { value: 'graduation', label: 'Graduation', rank: 2, school: false },
  { value: 'diploma', label: 'Diploma', rank: 3, school: false },
  { value: 'iti', label: 'ITI', rank: 4, school: false },
  { value: 'class_12', label: '12th', rank: 5, school: true },
  { value: 'class_10', label: '10th', rank: 6, school: true },
  { value: 'other', label: 'Other', rank: 7, school: false },
]

export const EDUCATION_LEVEL_LABELS = Object.fromEntries(EDUCATION_LEVELS.map((l) => [l.value, l.label]))
const LEVEL_RANK = Object.fromEntries(EDUCATION_LEVELS.map((l) => [l.value, l.rank]))

export const EDUCATION_FILE_LABELS = [
  { value: 'marksheet', label: 'Marksheet' },
  { value: 'degree', label: 'Degree' },
  { value: 'provisional', label: 'Provisional' },
  { value: 'transfer_certificate', label: 'Transfer certificate' },
  { value: 'other', label: 'Other' },
]

export const EDUCATION_FILE_LABEL_MAP = Object.fromEntries(EDUCATION_FILE_LABELS.map((l) => [l.value, l.label]))

export const EXTRA_DOCUMENT_TYPES = [
  { value: 'medical', label: 'Medical' },
  { value: 'previous_job', label: 'Previous job' },
  { value: 'family', label: 'Family' },
  { value: 'other', label: 'Other' },
]

export const EXTRA_DOCUMENT_TYPE_LABELS = Object.fromEntries(EXTRA_DOCUMENT_TYPES.map((t) => [t.value, t.label]))

export const CREDENTIAL_STATUS_LABELS = {
  to_verify: 'To verify',
  verified: 'Verified',
  rejected: 'Rejected',
}

export const MARKS_TYPES = [
  { value: '', label: 'None' },
  { value: 'percent', label: 'Percentage (%)' },
  { value: 'cgpa', label: 'CGPA' },
]

export const educationLevelLabel = (level) => EDUCATION_LEVEL_LABELS[level] || (level ? String(level).replace(/_/g, ' ') : 'Other')
export const educationFileLabel = (label) => EDUCATION_FILE_LABEL_MAP[label] || (label === 'file' ? 'File' : String(label || 'File').replace(/_/g, ' '))
export const extraDocTypeLabel = (type) => EXTRA_DOCUMENT_TYPE_LABELS[type] || (type ? String(type).replace(/_/g, ' ') : 'Other')
export const credentialStatusLabel = (status) => CREDENTIAL_STATUS_LABELS[status] || (status ? String(status).replace(/_/g, ' ') : 'To verify')

export function educationFieldsForLevel(level) {
  const isSchool = level === 'class_10' || level === 'class_12'
  const showBoard = isSchool
  const showStream = level === 'class_12'
  const showDegree = !isSchool
  const showSpecialisation = !isSchool
  const allowed = [
    ...(showBoard ? ['board'] : []),
    ...(showStream ? ['stream'] : []),
    ...(showDegree ? ['degree'] : []),
    ...(showSpecialisation ? ['specialisation'] : []),
  ]
  return {
    isSchool,
    institutionLabel: isSchool ? 'School' : 'University or institute',
    showBoard,
    showStream,
    showDegree,
    showSpecialisation,
    allowed,
  }
}

export function sortEducation(entries) {
  if (!Array.isArray(entries)) return []
  return [...entries].sort((a, b) => {
    const rankDiff = (LEVEL_RANK[a.level] ?? 99) - (LEVEL_RANK[b.level] ?? 99)
    if (rankDiff !== 0) return rankDiff
    const endA = a.end_year ?? 9999
    const endB = b.end_year ?? 9999
    if (endB !== endA) return endB - endA
    const timeA = a.created_at ? new Date(a.created_at).getTime() : 0
    const timeB = b.created_at ? new Date(b.created_at).getTime() : 0
    return timeB - timeA
  })
}

export function formatEducationYears(entry) {
  if (!entry) return ''
  const start = entry.start_year ? String(entry.start_year) : ''
  const end = entry.end_year ? String(entry.end_year) : ''
  if (entry.still_studying) {
    return start ? `${start}–now` : 'Studying now'
  }
  if (start && end) return start === end ? start : `${start}–${end}`
  if (start) return `${start}–`
  if (end) return end
  return ''
}

function formatNumberTrim(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return ''
  return String(Number(num.toFixed(2)))
}

export function formatEducationMarks(entry) {
  if (!entry || !entry.marks_type || entry.marks_value == null || entry.marks_value === '') return ''
  const val = formatNumberTrim(entry.marks_value)
  if (!val) return ''
  if (entry.marks_type === 'percent') return `${val}%`
  if (entry.marks_type === 'cgpa') {
    const outOf = formatNumberTrim(entry.marks_out_of ?? DEFAULT_CGPA_OUT_OF) || String(DEFAULT_CGPA_OUT_OF)
    return `${val} of ${outOf} CGPA`
  }
  return ''
}

export function formatFileSize(bytes) {
  const size = Number(bytes)
  if (!Number.isFinite(size) || size <= 0) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`
}

const cleanText = (v) => {
  const s = String(v ?? '').trim()
  return s || null
}

const parseOptionalInt = (v) => {
  const s = String(v ?? '').trim()
  if (!s) return null
  if (!/^\d{4}$/.test(s)) return Number.NaN
  return Number(s)
}

const parseOptionalDecimal = (v) => {
  const s = String(v ?? '').trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : Number.NaN
}

export function initialEducationForm(entry) {
  return {
    level: entry?.level || 'graduation',
    institution: entry?.institution || '',
    board: entry?.board || '',
    stream: entry?.stream || '',
    degree: entry?.degree || '',
    specialisation: entry?.specialisation || '',
    start_year: entry?.start_year != null ? String(entry.start_year) : '',
    end_year: entry?.end_year != null && !entry?.still_studying ? String(entry.end_year) : '',
    still_studying: Boolean(entry?.still_studying),
    marks_type: entry?.marks_type || '',
    marks_value: entry?.marks_value != null ? String(entry.marks_value) : '',
    marks_out_of: entry?.marks_out_of != null ? String(entry.marks_out_of) : String(DEFAULT_CGPA_OUT_OF),
    roll_number: entry?.roll_number || '',
  }
}

export function initialCertificateForm(entry) {
  return {
    name: entry?.name || '',
    issued_by: entry?.issued_by || '',
    certificate_number: entry?.certificate_number || '',
    issued_on: entry?.issued_on || '',
    expires_on: entry?.expires_on || '',
    link: entry?.link || '',
  }
}

export function initialDocumentForm(entry) {
  return {
    name: entry?.name || '',
    document_type: entry?.document_type || 'other',
    note: entry?.note || '',
    issued_on: entry?.issued_on || '',
    expires_on: entry?.expires_on || '',
    hr_only: Boolean(entry?.hr_only),
  }
}

export function validateEducationForm(form, currentYear = new Date().getFullYear()) {
  const errors = {}
  const rules = educationFieldsForLevel(form.level)
  const maxYear = currentYear + CREDENTIAL_MAX_YEAR_OFFSET

  if (!form.level || !(form.level in EDUCATION_LEVEL_LABELS)) {
    errors.level = 'Choose an education level.'
  }
  if (!cleanText(form.institution)) {
    errors.institution = `Enter the ${rules.institutionLabel.toLowerCase()}.`
  }
  if (rules.showBoard && !cleanText(form.board)) {
    errors.board = 'Enter the board.'
  }
  if (rules.showDegree && !cleanText(form.degree)) {
    errors.degree = 'Enter the degree name.'
  }

  const startYear = parseOptionalInt(form.start_year)
  const endYear = form.still_studying ? null : parseOptionalInt(form.end_year)
  if (startYear !== null && (Number.isNaN(startYear) || startYear < CREDENTIAL_MIN_YEAR || startYear > maxYear)) {
    errors.start_year = `Enter a year between ${CREDENTIAL_MIN_YEAR} and ${maxYear}.`
  }
  if (!form.still_studying && endYear !== null && (Number.isNaN(endYear) || endYear < CREDENTIAL_MIN_YEAR || endYear > maxYear)) {
    errors.end_year = `Enter a year between ${CREDENTIAL_MIN_YEAR} and ${maxYear}.`
  }
  if (
    !errors.start_year &&
    !errors.end_year &&
    startYear !== null &&
    endYear !== null &&
    endYear < startYear
  ) {
    errors.end_year = 'End year cannot be before start year.'
  }

  const marksType = form.marks_type || ''
  if (marksType === 'percent') {
    const val = parseOptionalDecimal(form.marks_value)
    if (val !== null && (Number.isNaN(val) || val < 0 || val > 100)) {
      errors.marks_value = 'Percentage must be between 0 and 100.'
    }
  } else if (marksType === 'cgpa') {
    const outOf = String(form.marks_out_of ?? '').trim() ? parseOptionalDecimal(form.marks_out_of) : DEFAULT_CGPA_OUT_OF
    if (outOf === null || Number.isNaN(outOf) || outOf <= 0) {
      errors.marks_out_of = 'Out of must be greater than 0.'
    } else {
      const val = parseOptionalDecimal(form.marks_value)
      if (val !== null && (Number.isNaN(val) || val < 0 || val > outOf)) {
        errors.marks_value = `CGPA must be between 0 and ${outOf}.`
      }
    }
  }

  return errors
}

export function buildEducationPayload(form, { isCreate = true } = {}) {
  const rules = educationFieldsForLevel(form.level)
  const payload = {
    level: form.level,
    institution: cleanText(form.institution),
    start_year: cleanText(form.start_year) ? Number(form.start_year) : null,
    still_studying: Boolean(form.still_studying),
    end_year: form.still_studying ? null : (cleanText(form.end_year) ? Number(form.end_year) : null),
    roll_number: cleanText(form.roll_number),
  }

  // Only send fields allowed for the current level. On edit, explicitly send null
  // for disallowed fields so switching levels clears stale values on the server.
  const restricted = ['board', 'stream', 'degree', 'specialisation']
  for (const field of restricted) {
    if (rules.allowed.includes(field)) {
      payload[field] = cleanText(form[field])
    } else if (!isCreate) {
      payload[field] = null
    }
  }

  const marksType = form.marks_type || null
  payload.marks_type = marksType
  if (!marksType) {
    payload.marks_value = null
    payload.marks_out_of = null
  } else if (marksType === 'percent') {
    payload.marks_value = cleanText(form.marks_value) ? Number(form.marks_value) : null
    payload.marks_out_of = null
  } else {
    payload.marks_value = cleanText(form.marks_value) ? Number(form.marks_value) : null
    payload.marks_out_of = cleanText(form.marks_out_of) ? Number(form.marks_out_of) : DEFAULT_CGPA_OUT_OF
  }

  return payload
}

export function validateCertificateForm(form) {
  const errors = {}
  if (!cleanText(form.name)) errors.name = 'Enter the certificate name.'
  if (form.issued_on && form.expires_on && form.expires_on < form.issued_on) {
    errors.expires_on = 'Expiry date cannot be before issue date.'
  }
  const link = cleanText(form.link)
  if (link) {
    if (link.length > 500) {
      errors.link = 'Link must be 500 characters or fewer.'
    } else if (!safeExternalUrl(link)) {
      errors.link = 'Link must start with http:// or https://.'
    }
  }
  return errors
}

export function buildCertificatePayload(form) {
  return {
    name: cleanText(form.name),
    issued_by: cleanText(form.issued_by),
    certificate_number: cleanText(form.certificate_number),
    issued_on: cleanText(form.issued_on),
    expires_on: cleanText(form.expires_on),
    link: cleanText(form.link),
  }
}

export function validateDocumentForm(form) {
  const errors = {}
  if (!cleanText(form.name)) errors.name = 'Enter the document name.'
  if (!form.document_type || !(form.document_type in EXTRA_DOCUMENT_TYPE_LABELS)) {
    errors.document_type = 'Choose a document type.'
  }
  if (form.issued_on && form.expires_on && form.expires_on < form.issued_on) {
    errors.expires_on = 'Expiry date cannot be before issue date.'
  }
  if (String(form.note ?? '').length > DOCUMENT_NOTE_MAX) {
    errors.note = `Keep the note within ${DOCUMENT_NOTE_MAX.toLocaleString()} characters.`
  }
  return errors
}

export function buildDocumentPayload(form, { canMarkHrOnly = false } = {}) {
  const payload = {
    name: cleanText(form.name),
    document_type: form.document_type,
    note: cleanText(form.note),
    issued_on: cleanText(form.issued_on),
    expires_on: cleanText(form.expires_on),
  }
  if (canMarkHrOnly) {
    payload.hr_only = Boolean(form.hr_only)
  }
  return payload
}

export function credentialFileError(file) {
  return letterFileError(file)
}

export function validatePendingFiles(items, existingCount = 0, { requireLabel = false } = {}) {
  const errors = {}
  const list = Array.isArray(items) ? items : []
  const remaining = Math.max(0, CREDENTIAL_MAX_FILES - Number(existingCount || 0))
  if (list.length > remaining) {
    errors.limit =
      remaining === 0
        ? `This entry already has ${CREDENTIAL_MAX_FILES} files. Remove one before adding another.`
        : `You can add at most ${remaining} more ${remaining === 1 ? 'file' : 'files'} (${CREDENTIAL_MAX_FILES} per entry).`
  }
  const byId = {}
  for (const item of list) {
    const fileErr = credentialFileError(item.file)
    if (fileErr) byId[item.id] = fileErr
    else if (requireLabel && !item.label) byId[item.id] = 'Choose a label for this file.'
  }
  if (Object.keys(byId).length > 0) errors.byId = byId
  return errors
}

export function canVerifyEntry(entry, kind) {
  if (!entry) return { ok: false, reason: '' }
  const hasFile = Array.isArray(entry.files) && entry.files.length > 0
  const hasLink = kind === 'certificate' && Boolean(safeExternalUrl(entry.link))
  if (hasFile || hasLink) return { ok: true, reason: '' }
  return {
    ok: false,
    reason: kind === 'certificate' ? 'Add a file or link before verifying' : 'Add a file before verifying',
  }
}

export function removalHint(item) {
  if (!item || item.can_remove) return ''
  // A file does not say who added it, only that the reader may not remove it.
  if (item.created_by_self === undefined) return 'Only HR can remove this'
  if (item.created_by_self === false) return 'Added by HR'
  return 'Verified, so only HR can remove it'
}

export function checklistEducationUsesEntries(item) {
  return Boolean(item && item.code === 'education' && !item.document_id && item.status !== 'pending')
}

export function isCredentialsFormDirty(form, initial, pendingFiles = []) {
  if (Array.isArray(pendingFiles) && pendingFiles.some((f) => f.status !== 'sent')) return true
  const keys = new Set([...Object.keys(form || {}), ...Object.keys(initial || {})])
  for (const k of keys) {
    if (form?.[k] !== initial?.[k]) return true
  }
  return false
}

export function partitionUploadResults(items) {
  const list = Array.isArray(items) ? items : []
  return {
    sent: list.filter((item) => item.status === 'sent'),
    failed: list.filter((item) => item.status === 'failed'),
    pending: list.filter((item) => item.status !== 'sent' && item.status !== 'failed'),
  }
}

// Uploads queued files one after another, skipping any already marked 'sent'.
// Returns the updated queue list and the last saved entry returned by the server.
export async function runSequentialUploads({ items, uploadOne, formatError = (e) => e?.message || 'Upload failed.', onUpdate }) {
  const next = items.map((item) => (item.status === 'sent' ? item : { ...item, status: 'pending', error: '' }))
  const toSend = next.filter((item) => item.status !== 'sent')
  let latestEntry = null
  let sentNow = 0

  for (let idx = 0; idx < toSend.length; idx += 1) {
    const target = toSend[idx]
    target.status = 'uploading'
    target.error = ''
    onUpdate?.([...next], { current: idx + 1, total: toSend.length, fileName: target.file?.name || '' })
    try {
      latestEntry = await uploadOne(target)
      target.status = 'sent'
      target.error = ''
      sentNow += 1
    } catch (err) {
      target.status = 'failed'
      target.error = formatError(err)
    }
    onUpdate?.([...next], { current: idx + 1, total: toSend.length, fileName: target.file?.name || '' })
  }

  return {
    items: next,
    latestEntry,
    sentNow,
    failedCount: next.filter((i) => i.status === 'failed').length,
    allSent: next.every((i) => i.status === 'sent'),
  }
}
