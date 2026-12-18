// Pure training rules, labels, validators and summary helpers. Kept free of React, DOM and HTTP imports
// so every rule runs straight under Node's test runner.

export const COURSE_CATEGORIES = [
  ['technical', 'Technical'],
  ['soft_skills', 'Soft skills'],
  ['compliance', 'Compliance'],
  ['security', 'Security'],
  ['onboarding', 'Onboarding'],
  ['leadership', 'Leadership'],
  ['other', 'Other'],
]
export const CATEGORY_LABEL = Object.fromEntries(COURSE_CATEGORIES)

export const COURSE_DELIVERIES = [
  ['classroom', 'Classroom'],
  ['online', 'Online'],
  ['on_the_job', 'On the job'],
  ['external', 'External'],
]
export const DELIVERY_LABEL = Object.fromEntries(COURSE_DELIVERIES)

export const COURSE_STATUS_LABEL = {
  active: 'Active',
  retired: 'Retired',
}

export const SESSION_STATUSES = [
  ['planned', 'Planned'],
  ['open', 'Open'],
  ['in_progress', 'In progress'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
]
export const SESSION_STATUS_LABEL = Object.fromEntries(SESSION_STATUSES)

export const ENROLLMENT_STATUS_LABEL = {
  nominated: 'Nominated',
  enrolled: 'Enrolled',
  attended: 'Attended',
  completed: 'Completed',
  failed: 'Failed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
}

export const NEED_PRIORITIES = [
  ['high', 'High'],
  ['medium', 'Medium'],
  ['low', 'Low'],
]
export const PRIORITY_LABEL = Object.fromEntries(NEED_PRIORITIES)

export const SOURCE_LABEL = {
  self: 'Requested',
  manager: 'Manager',
  appraisal: 'Appraisal',
  hr: 'HR',
  job_requirement: 'Job requirement',
}

// The statuses People gives a need: open, planned (a session is booked), done, dropped.
export const NEED_STATUSES = [
  ['open', 'Open'],
  ['planned', 'Planned'],
  ['done', 'Done'],
  ['dropped', 'Dropped'],
]
export const NEED_STATUS_LABEL = Object.fromEntries(NEED_STATUSES)

// Any enrolment People still holds for the person (all but cancelled): signing up again is refused.
const ACTIVE_ENROLLMENT_STATUSES = new Set(['nominated', 'enrolled', 'attended', 'completed', 'failed', 'no_show'])
const MS_PER_DAY = 86_400_000
export const EXPIRING_SOON_DAYS = 60
export const MAX_SUMMARY_DAYS = 366

function startOfUtcDay(date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

function parseIsoDateUtc(value) {
  if (!value) return null
  const text = String(value).slice(0, 10)
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return null
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return Number.isNaN(dt.getTime()) ? null : dt
}

// Normalizes certificate expiry across summary rows (`expired`/`expires_soon`),
// person-training rows (`certificate_expired`/`certificate_expires_soon`) and raw dates.
export function expiryState(row, now = new Date()) {
  if (!row) return { status: 'none', label: 'No certificate', days: null }
  const expiresOn = row.certificate_expires_on
  let days = typeof row.days_until_expiry === 'number' ? row.days_until_expiry : null
  if (days === null && expiresOn) {
    const exp = parseIsoDateUtc(expiresOn)
    if (exp) days = Math.round((startOfUtcDay(exp) - startOfUtcDay(now)) / MS_PER_DAY)
  }

  const isExpired = row.expired === true || row.certificate_expired === true || (days !== null && days < 0)
  if (isExpired) {
    return {
      status: 'expired',
      label: days !== null ? `Expired ${Math.abs(days)}d ago` : 'Expired',
      days,
    }
  }

  const isSoon =
    row.expires_soon === true ||
    row.certificate_expires_soon === true ||
    (days !== null && days >= 0 && days <= EXPIRING_SOON_DAYS)
  if (isSoon) {
    return {
      status: 'expiring',
      label: days === 0 ? 'Expires today' : days !== null ? `Expires in ${days}d` : 'Expiring soon',
      days,
    }
  }

  if (expiresOn || row.certificate_number || row.certificate_document_id) {
    return {
      status: 'active',
      label: expiresOn ? 'Valid' : 'No expiry',
      days,
    }
  }

  return { status: 'none', label: 'No certificate', days: null }
}

export function completionRateLabel(rate) {
  if (rate === null || rate === undefined || Number.isNaN(Number(rate))) return '—'
  return `${Math.round(Number(rate) * 100)}%`
}

export function seatsLeftLabel(session) {
  if (!session) return '—'
  const count = Number(session.enrolled_count ?? 0)
  if (session.capacity === null || session.capacity === undefined || session.capacity === '') {
    return `${count} enrolled`
  }
  const left = Math.max(0, Number(session.capacity) - count)
  return left === 0 ? 'Full' : `${left} of ${session.capacity} seats left`
}

// People keeps training times in UTC and answers them without a zone, which the browser would
// read as local time. Every time in a session, enrolment or training record gets its "Z" here.
const UTC_TIME_KEYS = new Set(['starts_at', 'ends_at', 'session_starts_at', 'session_ends_at', 'completed_at'])
const NO_ZONE = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?$/

export function withUtcTimes(body) {
  if (Array.isArray(body)) return body.map(withUtcTimes)
  if (!body || typeof body !== 'object') return body
  return Object.fromEntries(
    Object.entries(body).map(([key, value]) => [
      key,
      UTC_TIME_KEYS.has(key) && typeof value === 'string' && NO_ZONE.test(value) ? `${value}Z` : withUtcTimes(value),
    ]),
  )
}

function sessionNotStarted(row, now) {
  if (!row?.session_starts_at && !row?.starts_at) return true
  const starts = new Date(row.session_starts_at || row.starts_at)
  return Number.isNaN(starts.getTime()) ? true : starts.getTime() > now.getTime()
}

export function canAcceptEnrollment(row, now = new Date()) {
  return row?.status === 'nominated' && sessionNotStarted(row, now)
}

export function canCancelEnrollment(row, now = new Date()) {
  return (row?.status === 'nominated' || row?.status === 'enrolled') && sessionNotStarted(row, now)
}

// People takes feedback only on a completed enrolment, once.
export function canGiveFeedback(row) {
  return row?.status === 'completed' && row?.feedback_rating == null
}

export function canDropNeed(need) {
  return need?.status === 'open' || need?.status === 'planned'
}

// Attendance once the session has started; a result once the person attended. Never one's own.
export function canMarkAttendance(row, session, isSelf, now = new Date()) {
  if (isSelf || !['nominated', 'enrolled', 'attended', 'no_show'].includes(row?.status)) return false
  return !sessionNotStarted(session, now)
}

export function canRecordResult(row, isSelf) {
  return !isSelf && row?.status === 'attended'
}

export function canEditAppraisalNeed(appraisal) {
  return appraisal?.my_part === 'manager' || appraisal?.my_part === 'hr'
}

export function canSelfEnroll(session, myWorkerId, enrollments = [], now = new Date()) {
  if (!session || !myWorkerId || session.status !== 'open') return false
  if (!sessionNotStarted(session, now)) return false
  if (session.capacity != null && Number(session.enrolled_count ?? 0) >= Number(session.capacity)) return false
  return !enrollments.some(
    (e) =>
      e.session_id === session.id &&
      (!e.worker_id || e.worker_id === myWorkerId) &&
      ACTIVE_ENROLLMENT_STATUSES.has(e.status),
  )
}

export function defaultSummaryRange(now = new Date()) {
  const year = now.getUTCFullYear()
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const day = String(now.getUTCDate()).padStart(2, '0')
  return {
    from: `${year}-01-01`,
    to: `${year}-${month}-${day}`,
  }
}

export function validateSummaryRange(from, to) {
  const f = parseIsoDateUtc(from)
  const t = parseIsoDateUtc(to)
  if (!f || !t) return 'Pick both a start date and an end date.'
  if (t.getTime() < f.getTime()) return 'End date must be on or after the start date.'
  const days = Math.round((t.getTime() - f.getTime()) / MS_PER_DAY) + 1
  if (days > MAX_SUMMARY_DAYS) return `Choose a range of at most ${MAX_SUMMARY_DAYS} days.`
  return null
}

export function buildCoursePayload(form) {
  const code = String(form.code || '').trim()
  const title = String(form.title || '').trim()
  const hours = Number(form.duration_hours)
  if (!title) return { body: null, problem: 'Enter a course title.' }
  if (!Number.isFinite(hours) || hours <= 0) return { body: null, problem: 'Duration must be greater than zero hours.' }

  let validity = null
  if (form.validity_months !== '' && form.validity_months !== null && form.validity_months !== undefined) {
    validity = Number(form.validity_months)
    if (!Number.isInteger(validity) || validity <= 0) {
      return { body: null, problem: 'Validity must be a whole number of months.' }
    }
  }

  const skillCodes = Array.isArray(form.skill_codes)
    ? [...new Set(form.skill_codes.map((s) => String(s).trim()).filter(Boolean))]
    : []

  const body = {
    // Blank: left out, and the server assigns the next code (TRN-0001).
    ...(code ? { code } : {}),
    title,
    description: String(form.description || '').trim() || null,
    category: form.category || 'technical',
    delivery: form.delivery || 'classroom',
    provider: String(form.provider || '').trim() || null,
    duration_hours: hours,
    validity_months: validity,
    skill_codes: skillCodes,
    link_url: String(form.link_url || '').trim() || null,
  }
  return { body, problem: null }
}

export function buildSessionPayload(form) {
  if (!form.course_id) return { body: null, problem: 'Choose a course.' }
  if (!form.starts_at || !form.ends_at) return { body: null, problem: 'Set both start and end date/time.' }
  const start = new Date(form.starts_at)
  const end = new Date(form.ends_at)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { body: null, problem: 'Enter valid start and end date/time values.' }
  }
  if (end.getTime() <= start.getTime()) {
    return { body: null, problem: 'End time must be after start time.' }
  }

  let capacity = null
  if (form.capacity !== '' && form.capacity !== null && form.capacity !== undefined) {
    capacity = Number(form.capacity)
    if (!Number.isInteger(capacity) || capacity <= 0) {
      return { body: null, problem: 'Capacity must be a positive whole number.' }
    }
  }

  const unitIds = Array.isArray(form.unit_ids) ? [...new Set(form.unit_ids.filter(Boolean))] : []
  const body = {
    course_id: form.course_id,
    title: String(form.title || '').trim() || null,
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
    location: String(form.location || '').trim() || null,
    trainer_user_id: form.trainer_user_id || null,
    trainer_name: String(form.trainer_name || '').trim() || null,
    capacity,
    unit_ids: unitIds,
    status: form.status === 'planned' ? 'planned' : 'open',
    notes: String(form.notes || '').trim() || null,
  }
  return { body, problem: null }
}

export function buildCompletionPayload(form) {
  const result = form.result === 'failed' ? 'failed' : 'completed'
  let score = null
  if (form.score !== '' && form.score !== null && form.score !== undefined) {
    score = Number(form.score)
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      return { body: null, problem: 'Score must be between 0 and 100.' }
    }
  }

  // A failed result carries no certificate: People refuses certificate details on it.
  const failed = result === 'failed'
  const certNumber = failed ? null : String(form.certificate_number || '').trim() || null
  const issuedOn = failed ? null : String(form.certificate_issued_on || '').trim() || null
  const expiresOn = failed ? null : String(form.certificate_expires_on || '').trim() || null
  if (issuedOn && expiresOn && expiresOn < issuedOn) {
    return { body: null, problem: 'Certificate expiry date must be on or after the issue date.' }
  }

  return {
    body: {
      result,
      score,
      completed_at: form.completed_at ? new Date(form.completed_at).toISOString() : null,
      certificate_number: certNumber,
      certificate_issued_on: issuedOn,
      certificate_expires_on: expiresOn,
      certificate_document_id: failed ? null : form.certificate_document_id || null,
    },
    problem: null,
  }
}

export function buildNeedPayload(form) {
  const courseId = form.course_id || null
  const topic = String(form.topic || '').trim() || null
  if (!courseId && !topic) {
    return { body: null, problem: 'Choose a course or enter a training topic.' }
  }
  return {
    body: {
      ...(form.worker_id ? { worker_id: form.worker_id } : {}),
      course_id: courseId,
      topic,
      priority: form.priority || 'medium',
      ...(form.source ? { source: form.source } : {}),
      ...(form.appraisal_id ? { appraisal_id: form.appraisal_id } : {}),
      due_by: String(form.due_by || '').trim() || null,
      note: String(form.note || '').trim() || null,
    },
    problem: null,
  }
}

export function summaryUnitRows(summary, unitName) {
  const units = summary?.units || []
  return units.map((u) => {
    const needs = u.open_needs_by_priority || {}
    return {
      unit_id: u.unit_id,
      name: unitName ? unitName(u.unit_id, 'No unit') : u.unit_id || 'No unit',
      people_trained: Number(u.people_trained || 0),
      hours: Number(u.hours || 0),
      completed: Number(u.completed || 0),
      failed: Number(u.failed || 0),
      no_show: Number(u.no_show || 0),
      completion_rate: u.completion_rate,
      open_needs_high: Number(needs.high || 0),
      open_needs_medium: Number(needs.medium || 0),
      open_needs_low: Number(needs.low || 0),
      open_needs_total: Number(needs.high || 0) + Number(needs.medium || 0) + Number(needs.low || 0),
    }
  })
}

export function summaryCategoryRows(summary) {
  return (summary?.by_category || []).map((row) => ({
    category: row.category,
    label: CATEGORY_LABEL[row.category] || row.category,
    people_trained: Number(row.people_trained || 0),
    hours: Number(row.hours || 0),
    completed: Number(row.completed || 0),
    failed: Number(row.failed || 0),
    no_show: Number(row.no_show || 0),
    completion_rate: row.completion_rate,
  }))
}
