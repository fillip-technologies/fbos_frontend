// Amounts with no currency of their own (pay run totals) are in the company's, rupees.
export function formatCurrency(amount, currency = 'INR') {
  if (amount == null || amount === '') return '-'
  const num = Number(amount)
  if (Number.isNaN(num)) return '-'
  try {
    const code = currency || 'INR'
    // Rupees group the Indian way (₹1,23,456.00); other currencies keep the international grouping.
    return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 2,
    }).format(num)
  } catch {
    return `${currency || 'INR'} ${num.toFixed(2)}`
  }
}

export function formatDate(val) {
  if (!val) return '-'
  try {
    const d = new Date(val)
    if (Number.isNaN(d.getTime())) return String(val)
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return String(val)
  }
}

export function formatDateTime(val) {
  if (!val) return '-'
  try {
    const d = new Date(val)
    if (Number.isNaN(d.getTime())) return String(val)
    return d.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return String(val)
  }
}

export function toList(res) {
  if (Array.isArray(res)) return res
  if (Array.isArray(res?.data)) return res.data
  return []
}

export function toItem(res) {
  if (!res) return null
  if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)) return res.data
  return res
}

// "on_leave" -> "on leave": the words a status badge shows (colour comes from `.badge.<status>`).
export const statusLabel = (status) => (status ? String(status).replace(/_/g, ' ') : '')

export const todayISO = () => new Date().toISOString().split('T')[0]

// Where a document stands in verification; the badge colour comes from `.badge.<status>`.
export const DOC_STATUS_LABELS = { pending: 'missing', uploaded: 'to verify', verified: 'verified', rejected: 'rejected' }

// An error from the API as one line, for places that show it outside a form.
export const errorText = (err) => err?.message || 'Something went wrong.'

// The kinds of post a person can hold, and what a role change does to one.
export const POST_TYPE_LABELS = {
  primary: 'Primary',
  concurrent: 'Concurrent',
  additional_charge: 'Additional charge',
  acting: 'Acting',
}
export const CHANGE_LABELS = {
  promotion: 'Promotion',
  demotion: 'Demotion',
  transfer: 'Transfer',
  correction: 'Correction',
  salary_revision: 'Salary revision',
  add_post: 'New post',
  end_post: 'End post',
  make_primary: 'Make primary',
}
// A share of working time as the screens show it: 40 -> "40%"; empty for posts that carry none.
export const formatShare = (share) => (share == null || share === '' ? '' : `${Number(share)}%`)

export const workerDisplayName = (w) =>
  w?.name || [w?.first_name, w?.last_name].filter(Boolean).join(' ')

export function identitySyncBadge(status) {
  if (status === 'pending') return { status: 'pending', label: 'Update waiting' }
  if (status === 'failed') return { status: 'failed', label: 'Not accepted' }
  if (status === 'drift') return { status: 'amber', label: 'Differs' }
  return null
}

export const WORKER_EDIT_FIELDS = [
  'first_name', 'last_name', 'work_email', 'personal_email', 'phone', 'date_of_birth', 'gender', 'blood_group',
  'residential_address', 'emergency_contact_name', 'emergency_contact_relation', 'emergency_contact_phone',
  'job_title', 'employment_type', 'date_of_joining', 'probation_end_date', 'confirmation_date',
  'worker_code', 'attendance_code', 'unit_id', 'manager_id',
]

// Empty string clears worker_code / attendance_code on the backend and keeps optional last_name as "" rather than null.
const BLANK_STRING_FIELDS = new Set(['worker_code', 'attendance_code', 'last_name'])

export const workerToEditForm = (worker) =>
  Object.fromEntries(WORKER_EDIT_FIELDS.map((f) => [f, worker?.[f] ?? '']))

export function buildWorkerUpdateBody(worker, form, { markComplete = false, confirmJoiningDate = false } = {}) {
  const original = workerToEditForm(worker)
  const body = {}
  for (const field of WORKER_EDIT_FIELDS) {
    if (form[field] === original[field]) continue
    const isBlank = typeof form[field] === 'string' && form[field].trim() === ''
    body[field] = isBlank ? (BLANK_STRING_FIELDS.has(field) ? '' : null) : form[field]
  }
  if (confirmJoiningDate && worker?.joining_date_needs_check && !('joining_date_needs_check' in body)) {
    body.joining_date_needs_check = false
  }
  if (markComplete && worker?.needs_completion) {
    body.needs_completion = false
  }
  return body
}
