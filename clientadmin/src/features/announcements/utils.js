// Pure helpers for company announcements (no React, no `@/` imports so Node tests run directly).
import { parseInlineLinks } from '../../shared/text/simpleText.js'

export const ANNOUNCEMENT_POST_PERMISSION = 'communication.announcement.post'
export const ANNOUNCEMENT_MANAGE_PERMISSION = 'communication.announcement.manage'

export const MAX_TITLE_LENGTH = 200
export const MAX_MESSAGE_LENGTH = 5000
export const MAX_FILES = 10
export const MAX_FILE_BYTES = 10 * 1024 * 1024

export const ALLOWED_FILE_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
])

const ALLOWED_EXTENSIONS = new Set(['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp'])

export const ANNOUNCEMENT_LABELS = [
  {
    value: 'info',
    label: 'Info',
    description: 'Shows on the home page with an in-app notification.',
  },
  {
    value: 'important',
    label: 'Important',
    description: 'Pinned at the top of the home page with an in-app notification.',
  },
  {
    value: 'must_read',
    label: 'Must read',
    description: 'Asks everyone to click “I have read this”, with daily in-app reminders for up to 7 days.',
  },
]

const LABEL_MAP = Object.fromEntries(ANNOUNCEMENT_LABELS.map((item) => [item.value, item]))

export const ANNOUNCEMENT_STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'published', label: 'Published' },
  { value: 'ended', label: 'Ended' },
  { value: 'withdrawn', label: 'Withdrawn' },
]

const STATUS_MAP = Object.fromEntries(ANNOUNCEMENT_STATUSES.map((item) => [item.value, item]))

export const labelMeta = (value) => LABEL_MAP[value] || LABEL_MAP.info
export const statusMeta = (value) => STATUS_MAP[value] || { value: value || 'draft', label: String(value || 'Draft') }

// ── Access helpers ───────────────────────────────────────────────────────────────

const isClientAdmin = (user) => user?.user_type === 'client_admin'
const hasPerm = (user, code) => isClientAdmin(user) || (user?.permissions || []).includes(code)

export const canPostAnnouncements = (user) => Boolean(user) && hasPerm(user, ANNOUNCEMENT_POST_PERMISSION)
export const canManageAnnouncements = (user) => Boolean(user) && hasPerm(user, ANNOUNCEMENT_MANAGE_PERMISSION)
export const canViewSentAnnouncements = (user) => canPostAnnouncements(user) || canManageAnnouncements(user)

/**
 * Determines whether the signed-in user's `communication.announcement.post` access is known to
 * be limited to specific units.
 *
 * Returns `{ canPostEveryone: true | false | null, directUnitIds: string[] }`:
 * - `true` for client admins or when effective grants include a company-wide non-self-only grant.
 * - `false` when effective grants are available and every grant for the code is unit-scoped (or self-only).
 * - `null` when the client cannot inspect the user's grants (the server enforces it with 403).
 */
export function postScopeInfo(user, permissionGrants) {
  if (!user) return { canPostEveryone: false, directUnitIds: [] }
  if (isClientAdmin(user)) return { canPostEveryone: true, directUnitIds: [] }
  if (!hasPerm(user, ANNOUNCEMENT_POST_PERMISSION)) return { canPostEveryone: false, directUnitIds: [] }
  if (!Array.isArray(permissionGrants)) return { canPostEveryone: null, directUnitIds: [] }

  const postGrants = permissionGrants.filter((g) => g?.code === ANNOUNCEMENT_POST_PERMISSION && !g.self_only)
  if (postGrants.length === 0) return { canPostEveryone: false, directUnitIds: [] }

  const companyWide = postGrants.some((g) => !g.scope_unit && !g.scope_unit_id)
  if (companyWide) return { canPostEveryone: true, directUnitIds: [] }

  const directUnitIds = [
    ...new Set(postGrants.map((g) => g.scope_unit?.id || g.scope_unit_id).filter(Boolean)),
  ]
  return { canPostEveryone: false, directUnitIds }
}

/**
 * Expands scoped root unit IDs to include every descendant unit using materialized `path`.
 */
export function expandScopedUnitIds(units, rootUnitIds) {
  if (!Array.isArray(units) || !Array.isArray(rootUnitIds) || rootUnitIds.length === 0) return new Set()
  const roots = units.filter((u) => rootUnitIds.includes(u.id))
  const allowed = new Set(rootUnitIds)
  for (const unit of units) {
    if (!unit.path) continue
    if (roots.some((r) => r.path && (unit.path === r.path || unit.path.startsWith(`${r.path}/`)))) {
      allowed.add(unit.id)
    }
  }
  return allowed
}

// ── Plain text + safe links ──────────────────────────────────────────────────────

export { parseInlineLinks }

/**
 * Splits a message into lines, each split into `{ type: 'text' | 'link', value, href? }` segments.
 * Only `http://` and `https://` URLs become links.
 */
export function parseMessageLines(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n')
  return normalized.split('\n').map((line) => parseInlineLinks(line))
}

/**
 * Validates that an external link (such as a signed file URL) uses http or https only.
 */
export function safeExternalUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null
  try {
    const parsed = new URL(url.trim())
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href
    return null
  } catch {
    return null
  }
}

// ── Company time conversion ──────────────────────────────────────────────────────

function validTimeZone(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') return 'UTC'
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone }).format(new Date(0))
    return timeZone
  } catch {
    return 'UTC'
  }
}

function partsInZone(date, timeZone, { hour12 = false } = {}) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: validTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12,
  })
  const map = {}
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = part.value
  }
  return map
}

function parseTimestamp(value) {
  if (!value) return null
  const raw = String(value).trim()
  if (!raw) return null
  const d = new Date(raw)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Converts a UTC ISO timestamp to `"YYYY-MM-DDTHH:mm"` in the company's time zone,
 * suitable for `<input type="datetime-local">`.
 */
export function toNaiveDateTimeInput(utcIso, timeZone) {
  const d = parseTimestamp(utcIso)
  if (!d) return ''
  const parts = partsInZone(d, timeZone, { hour12: false })
  const hour = parts.hour === '24' ? '00' : parts.hour
  return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}`
}

/**
 * Formats a `datetime-local` value as a naive ISO date-time string without offset
 * (`"YYYY-MM-DDTHH:mm:00"`), so the API interprets it in company local time.
 */
export function toNaiveApiDateTime(value) {
  if (!value) return null
  const raw = String(value).trim()
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?/.exec(raw)
  if (!match) return null
  const seconds = match[3] || '00'
  return `${match[1]}T${match[2]}:${seconds}`
}

/**
 * Decides which timestamp fields to include on PATCH and whether to call `/publish`,
 * omitting any timestamp the person did not change so an unknown company time zone
 * can never shift an untouched time.
 *
 * Clearing `ends_at` sends `ends_at: null`. Switching a scheduled notice back to draft
 * sends `publish_at: null`.
 *
 * Returns `{ patchFields, publishAction }` where `publishAction` is one of:
 * - `{ kind: 'none' }`
 * - `{ kind: 'now' }`
 * - `{ kind: 'schedule', publish_at }`
 */
export function buildAnnouncementTimingUpdate({
  status,
  mode,
  publishAt,
  endsAt,
  initialPublishAt = '',
  initialEndsAt = '',
}) {
  const currentPublish = publishAt || ''
  const currentEnds = endsAt || ''
  const basePublish = initialPublishAt || ''
  const baseEnds = initialEndsAt || ''

  const patchFields = {}
  if (currentEnds !== baseEnds) {
    patchFields.ends_at = currentEnds ? toNaiveApiDateTime(currentEnds) : null
  }

  if (status === 'published') {
    return { patchFields, publishAction: { kind: 'none' } }
  }

  if (mode === 'draft') {
    if (status === 'scheduled') {
      patchFields.publish_at = null
    }
    return { patchFields, publishAction: { kind: 'none' } }
  }

  if (mode === 'now') {
    return { patchFields, publishAction: { kind: 'now' } }
  }

  // mode === 'schedule': keep an already-scheduled notice's send time untouched if unchanged.
  if (status === 'scheduled' && currentPublish === basePublish) {
    return { patchFields, publishAction: { kind: 'none' } }
  }

  return {
    patchFields,
    publishAction: { kind: 'schedule', publish_at: toNaiveApiDateTime(currentPublish) },
  }
}

/**
 * Formats a UTC ISO timestamp as `"DD-MM-YYYY hh:mm am"` in the company's time zone.
 */
export function formatInCompanyTime(utcIso, timeZone) {
  const d = parseTimestamp(utcIso)
  if (!d) return '—'
  const parts = partsInZone(d, timeZone, { hour12: true })
  const period = (parts.dayPeriod || '').toLowerCase()
  return `${parts.day}-${parts.month}-${parts.year} ${parts.hour}:${parts.minute}${period ? ` ${period}` : ''}`
}

/**
 * Formats a UTC ISO timestamp as `"DD-MM-YYYY"` in the company's time zone.
 */
export function formatDayInCompanyTime(utcIso, timeZone) {
  const d = parseTimestamp(utcIso)
  if (!d) return '—'
  const parts = partsInZone(d, timeZone, { hour12: false })
  return `${parts.day}-${parts.month}-${parts.year}`
}

// ── Sorting and display text ─────────────────────────────────────────────────────

function noticePriority(item) {
  if (item.label === 'must_read' && item.needs_confirmation) return 0
  if (item.label === 'important') return 1
  return 2
}

/**
 * Mirrors the API sort for current notices: unconfirmed must-read first, then important,
 * then everything else; newest published_at (or created_at) first.
 */
export function sortNotices(items) {
  return [...(items || [])].sort((a, b) => {
    const pDiff = noticePriority(a) - noticePriority(b)
    if (pDiff !== 0) return pDiff
    const aTime = new Date(a.published_at || a.created_at || 0).getTime()
    const bTime = new Date(b.published_at || b.created_at || 0).getTime()
    if (bTime !== aTime) return bTime - aTime
    return String(a.id || '').localeCompare(String(b.id || ''))
  })
}

export function isUpdatedNotice(item) {
  return Boolean(item?.edited_at)
}

export function audiencePreviewText(preview) {
  if (!preview || typeof preview.recipient_count !== 'number') return ''
  const n = preview.recipient_count
  const first = `Goes to ${n} ${n === 1 ? 'person' : 'people'}.`
  if (typeof preview.without_login_count !== 'number') return first
  const m = preview.without_login_count
  const second = `${m} ${m === 1 ? 'employee has' : 'employees have'} no login and will not see it.`
  return `${first} ${second}`
}

export function readSummaryText(totals) {
  if (!totals) return ''
  return `${totals.read} of ${totals.recipients} read`
}

export function confirmedSummaryText(totals) {
  if (!totals) return ''
  return `${totals.confirmed} of ${totals.recipients} confirmed`
}

export function remindResultText(count) {
  const n = Number(count || 0)
  if (n <= 0) return 'No reminders sent. Everyone has already responded or was reminded recently.'
  return `Reminded ${n} ${n === 1 ? 'person' : 'people'}.`
}

// ── File validation & formatting ─────────────────────────────────────────────────

export function formatFileSize(bytes) {
  const size = Number(bytes || 0)
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

export function validateAnnouncementFile(file, existingCount = 0) {
  if (existingCount >= MAX_FILES) {
    return `You can attach at most ${MAX_FILES} files to an announcement.`
  }
  if (!file) return 'Choose a file to attach.'
  if (file.size === 0) return `“${file.name}” is empty. Choose a PDF or image file.`
  if (file.size > MAX_FILE_BYTES) return `“${file.name}” is larger than 10 MB.`
  const type = String(file.type || '').toLowerCase()
  const ext = String(file.name || '').split('.').pop()?.toLowerCase() || ''
  if (type && ALLOWED_FILE_TYPES.has(type)) return null
  if (!type && ALLOWED_EXTENSIONS.has(ext)) return null
  if (ALLOWED_EXTENSIONS.has(ext)) return null
  return `“${file.name}” is not supported. Upload a PDF, PNG, JPEG, GIF, or WebP file.`
}

// ── Error messages ───────────────────────────────────────────────────────────────

export function announcementErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return null
  const code = err.code
  const message = err.message
  if (code === 'PERMISSION_DENIED') {
    return message || 'You do not have permission to post to this audience.'
  }
  if (code === 'INVALID_FILE') {
    return message || 'That file cannot be attached. Upload a PDF or image under 10 MB.'
  }
  if (code === 'INVALID_STATE') {
    return message || 'This announcement cannot be changed from its current state.'
  }
  if (code === 'DOCUMENTS_UNAVAILABLE') {
    return 'File storage could not be reached right now. Please try again shortly.'
  }
  if (code === 'NOT_FOUND') {
    return 'This announcement is no longer available.'
  }
  return message || fallback
}

/**
 * Extracts a specific field error from the Communication service's VALIDATION_FAILED meta.
 */
export function announcementFieldErrors(err) {
  const map = {}
  const items = err?.details?.detail?.meta?.errors
  if (Array.isArray(items)) {
    for (const item of items) {
      if (item?.field && item?.message) map[item.field] = item.message
    }
  }
  if (Array.isArray(err?.fieldErrors)) {
    for (const item of err.fieldErrors) {
      if (item?.field && item?.issue) map[item.field] = item.issue
    }
  }
  return map
}
