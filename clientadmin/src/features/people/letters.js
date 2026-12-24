// Pure rules and labels for HR letters and templates (no React, no @/ imports: tested in tests/letters.test.mjs).

export const ISSUE_MANY_MAX = 50
export const LETTER_FILE_MAX_BYTES = 10 * 1024 * 1024
export const LETTER_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg']
export const LETTER_FILE_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg']
export const LETTER_FILE_ACCEPT = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg'

// Matches 10_people/services/letter_types.py
export const LETTER_TYPES = [
  { code: 'increment', label: 'Increment letter', showsPay: true, showsDiscipline: false, isWritten: true },
  { code: 'explanation_notice', label: 'Request for explanation', showsPay: false, showsDiscipline: true, isWritten: true },
  { code: 'warning', label: 'Warning letter', showsPay: false, showsDiscipline: true, isWritten: true },
  { code: 'offer', label: 'Offer letter', showsPay: true, showsDiscipline: false, isWritten: false },
  { code: 'appointment', label: 'Appointment letter', showsPay: true, showsDiscipline: false, isWritten: false },
  { code: 'promotion', label: 'Promotion letter', showsPay: true, showsDiscipline: false, isWritten: false },
  { code: 'confirmation', label: 'Confirmation letter', showsPay: false, showsDiscipline: false, isWritten: false },
  { code: 'experience', label: 'Experience letter', showsPay: false, showsDiscipline: false, isWritten: false },
  { code: 'relieving', label: 'Relieving letter', showsPay: false, showsDiscipline: false, isWritten: false },
  { code: 'other', label: 'Other letter', showsPay: false, showsDiscipline: false, isWritten: false },
]

export function visibleLetterTypes({ canSeePay = true, canSeeDiscipline = false } = {}) {
  return LETTER_TYPES.filter((t) => (!t.showsPay || canSeePay) && (!t.showsDiscipline || canSeeDiscipline))
}

export function isWarningLetter(letter) {
  return letter?.letter_type === 'warning'
}

export const LETTER_TYPE_LABELS = Object.fromEntries(LETTER_TYPES.map((t) => [t.code, t.label]))

export const LETTER_STATUS_TABS = [
  { value: 'draft', label: 'Drafts' },
  { value: 'issued', label: 'Issued' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'refused', label: 'Refused' },
  { value: 'filed', label: 'Filed' },
  { value: 'replaced', label: 'Replaced' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: '', label: 'All' },
]

export const LETTER_STATUS_LABELS = {
  draft: 'Draft',
  issued: 'Issued',
  acknowledged: 'Acknowledged',
  refused: 'Refused',
  filed: 'Filed',
  replaced: 'Replaced',
  cancelled: 'Cancelled',
}

export const ACK_METHOD_LABELS = {
  in_app: 'Acknowledged in app',
  paper: 'Handed over on paper',
  refused: 'Refused to acknowledge',
}

export function letterStatusLabel(status) {
  return LETTER_STATUS_LABELS[status] || (status ? String(status).replace(/_/g, ' ') : 'Unknown')
}

export function ackMethodLabel(method) {
  return ACK_METHOD_LABELS[method] || (method ? String(method).replace(/_/g, ' ') : 'Unknown')
}

export function letterFileError(file) {
  if (!file) return 'Choose a PDF, PNG or JPEG file.'
  const name = String(file.name || '').toLowerCase()
  const mime = String(file.type || '').toLowerCase()
  const mimeAllowed = mime ? LETTER_FILE_TYPES.includes(mime) : LETTER_FILE_EXTENSIONS.some((ext) => name.endsWith(ext))
  if (!mimeAllowed) return 'Use a PDF, PNG or JPEG file.'
  if (!file.size) return 'The file is empty.'
  if (file.size > LETTER_FILE_MAX_BYTES) return 'The file is over 10 MB. Choose a smaller PDF, PNG or JPEG.'
  return null
}

export function stripDataUrlPrefix(dataUrl) {
  const str = String(dataUrl || '')
  const marker = str.indexOf(',')
  return marker >= 0 && str.slice(0, marker).includes(';base64') ? str.slice(marker + 1) : str
}

// Which actions to show on /people/letters/:id (the server always enforces the same rules).
export function letterActions(letter) {
  if (!letter) {
    return {
      edit: false,
      preview: false,
      issue: false,
      cancel: false,
      openFile: false,
      replace: false,
      recordPaper: false,
      recordRefusal: false,
      remove: false,
    }
  }
  const canManage = Boolean(letter.can_manage)
  const status = letter.status
  const hasFile = Boolean(letter.has_file)
  const isIssuedGroup = status === 'issued' || status === 'acknowledged' || status === 'refused'
  return {
    edit: canManage && status === 'draft',
    preview: canManage && status === 'draft',
    issue: canManage && status === 'draft',
    cancel: canManage && status === 'draft',
    openFile: hasFile && (isIssuedGroup || status === 'filed' || status === 'replaced'),
    replace: canManage && isIssuedGroup && !letter.replaced_by_id,
    recordPaper: canManage && (status === 'issued' || status === 'refused'),
    recordRefusal: canManage && status === 'issued',
    remove: canManage && status === 'filed',
  }
}

export function canIssueDraft(letter, { dirty = false } = {}) {
  if (!letter || !letter.can_manage || letter.status !== 'draft') return false
  if (dirty) return false
  return !Array.isArray(letter.missing_fields) || letter.missing_fields.length === 0
}

export function canAcknowledgeMyLetter(letter) {
  return letter?.status === 'issued' || letter?.status === 'refused'
}

export function isWaitingForAcknowledgement(letter) {
  return letter?.status === 'issued'
}

export function countWaitingLetters(letters) {
  if (!Array.isArray(letters)) return 0
  return letters.filter(isWaitingForAcknowledgement).length
}

// Matches 10_people/services/letter_drafts.py `is_raise`.
export function isRaiseRevision(revision) {
  const prev = Number(revision?.previous_annual_ctc)
  const next = Number(revision?.new_annual_ctc)
  return Number.isFinite(prev) && Number.isFinite(next) && prev > 0 && next > prev
}

export function insertAtCursor(text, token, start, end) {
  const source = String(text ?? '')
  const from = typeof start === 'number' && start >= 0 && start <= source.length ? start : source.length
  const to = typeof end === 'number' && end >= from && end <= source.length ? end : from
  const value = `${source.slice(0, from)}${token}${source.slice(to)}`
  return { value, caret: from + token.length }
}

export function safeExternalUrl(raw) {
  if (!raw || typeof raw !== 'string') return null
  try {
    const parsed = new URL(raw)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href
    return null
  } catch {
    return null
  }
}

export function formatIssueManyResults(results, itemsById = {}) {
  const succeeded = []
  const failed = []
  for (const r of Array.isArray(results) ? results : []) {
    const item = itemsById[r.letter_id] || null
    const label = item
      ? [item.worker_name, item.type_label || LETTER_TYPE_LABELS[item.letter_type] || item.subject].filter(Boolean).join(' — ')
      : r.letter_id
    if (r.ok) {
      succeeded.push({ letterId: r.letter_id, label, number: r.number || null, status: r.status || 'issued' })
    } else {
      failed.push({
        letterId: r.letter_id,
        label,
        errorCode: r.error_code || null,
        reason: r.error || 'Could not issue this letter.',
      })
    }
  }
  return { succeeded, failed }
}

export function validateRefusalInput({ note, witnessName }) {
  const errors = {}
  if (!String(note ?? '').trim()) errors.note = 'Describe what happened when the employee refused.'
  if (!String(witnessName ?? '').trim()) errors.witness_name = 'Enter the name of the witness.'
  return errors
}

export function validateFiledLetterInput({ letterType, subject, letterDate, file }) {
  const errors = {}
  if (!letterType) errors.letter_type = 'Choose the letter type.'
  if (!String(subject ?? '').trim()) errors.subject = 'Enter a subject.'
  if (!String(letterDate ?? '').trim()) errors.letter_date = 'Choose the date on the letter.'
  const fileProblem = letterFileError(file)
  if (fileProblem) errors.file = fileProblem
  return errors
}
