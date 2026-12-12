// Words and numbers for the management pages.

export const RAG_LABELS = { green: 'On track', amber: 'At risk', red: 'Off track' }
export const INITIATIVE_STATUS = { planned: 'Planned', in_progress: 'In progress', on_hold: 'On hold', completed: 'Completed', cancelled: 'Cancelled' }
export const MILESTONE_STATUS = { pending: 'Pending', in_progress: 'In progress', done: 'Done', missed: 'Missed' }
export const ROADMAP_STATUS = { planned: 'Planned', in_progress: 'In progress', done: 'Done', cancelled: 'Cancelled' }
export const BAND_LABELS = { confident: 'Confident', at_risk: 'At risk', change_approach: 'Change approach' }
export const BUDGET_STATUS_LABELS = {
  draft: 'Draft',
  pending_approval: 'Waiting for approval',
  approved: 'Approved',
  rejected: 'Rejected',
}
export const PRIORITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' }
export const CORRECTIVE_ACTION_STATUS = { open: 'Open', in_progress: 'In progress', done: 'Done', cancelled: 'Cancelled' }
export const ALLOCATION_STATUS = { proposed: 'Proposed', confirmed: 'Confirmed', active: 'Active', completed: 'Completed', cancelled: 'Cancelled' }

// The API counts capacity in minutes; people read hours.
export function hours(minutes) {
  if (minutes === null || minutes === undefined) return '—'
  const h = minutes / 60
  return `${Number.isInteger(h) ? h : h.toFixed(1)} h`
}

export function percent(value) {
  if (value === null || value === undefined) return '—'
  return `${Number(value).toFixed(1)}%`
}

export function money(value, currency) {
  if (value === null || value === undefined) return '—'
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(value)
  } catch {
    return `${currency || ''} ${Number(value).toFixed(2)}`.trim()
  }
}

export const personName = (ref) => ref?.name || 'Unknown'

// The first and last day of the current month, as the capacity pages' default window.
export function thisMonth(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)) }
}

// Management lists come back in id order; people read years and periods by date (a quarter before
// the months inside it).
const TYPE_ORDER = { year: 0, half: 1, quarter: 2, month: 3 }
export function byStart(items = []) {
  return [...items].sort(
    (a, b) => a.start_date.localeCompare(b.start_date) || (TYPE_ORDER[a.period_type] ?? 9) - (TYPE_ORDER[b.period_type] ?? 9)
  )
}

// What a page opens on: the item that covers today, else the latest one (`items` sorted by byStart).
export function covering(items, today) {
  if (!items?.length) return null
  return items.find((i) => i.start_date <= today && today <= i.end_date) ?? items[items.length - 1]
}

export const MEETING_KIND_LABELS = {
  internal: 'Internal',
  client: 'Client',
  board: 'Board',
  review: 'Review',
}

export const MEETING_STATUS_LABELS = {
  scheduled: 'Scheduled',
  held: 'Held',
  minutes_review: 'Waiting for approval',
  approved: 'Approved',
  cancelled: 'Cancelled',
}

export const ATTENDANCE_LABELS = {
  invited: 'Invited',
  present: 'Present',
  absent: 'Absent',
  apologies: 'Apologies',
}

export const ACTION_STATUS_LABELS = {
  open: 'Open',
  in_progress: 'In progress',
  done: 'Done',
  dropped: 'Dropped',
}

export const ACTION_PRIORITY_LABELS = {
  p1: 'P1 · Urgent',
  p2: 'P2 · High',
  p3: 'P3 · Normal',
  p4: 'P4 · Low',
}

export const RELATED_TYPE_LABELS = {
  'revenue.client': 'Customer',
  'revenue.lead': 'Lead',
  'revenue.opportunity': 'Opportunity',
  'revenue.contract': 'Contract',
  'delivery.work_unit': 'Project',
  'management.goal': 'Goal',
  'management.initiative': 'Initiative',
}

export const STANDALONE_RELATED_TYPES = [
  'revenue.client',
  'delivery.work_unit',
  'management.goal',
  'management.initiative',
]

// Sales lead/opportunity/contract links appear in ScheduleMeetingDialog only when prefilled from that record.
export function visibleRelatedTypes(currentType = '', prefilledType = '') {
  return Object.entries(RELATED_TYPE_LABELS).filter(
    ([key]) => STANDALONE_RELATED_TYPES.includes(key) || key === currentType || key === prefilledType
  )
}

// Combines YYYY-MM-DD and HH:MM local inputs into an ISO timestamp with explicit offset.
export function combineLocalDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null
  const [y, m, d] = dateStr.split('-').map(Number)
  const [hh, mm] = timeStr.split(':').map(Number)
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0)
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString()
}

export function splitIsoLocal(iso) {
  if (!iso) return { date: '', time: '' }
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return { date: '', time: '' }
  const pad = (n) => String(n).padStart(2, '0')
  return {
    date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`,
    time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
  }
}

export function repeatRuleFromPreset(preset, endsOn = null) {
  if (!preset || preset === 'none') return null
  const base = endsOn ? { ends_on: endsOn } : {}
  if (preset === 'weekly') return { frequency: 'weekly', interval: 1, ...base }
  if (preset === 'biweekly') return { frequency: 'weekly', interval: 2, ...base }
  if (preset === 'monthly') return { frequency: 'monthly', interval: 1, ...base }
  return null
}

export function relatedRecordPath(relatedType, relatedId) {
  if (!relatedType || !relatedId) return null
  if (relatedType === 'revenue.client') return `/customers/${relatedId}`
  if (relatedType === 'revenue.lead') return `/leads/${relatedId}`
  if (relatedType === 'revenue.opportunity') return `/opportunities/${relatedId}`
  if (relatedType === 'revenue.contract') return `/contracts/${relatedId}`
  if (relatedType === 'delivery.work_unit') return `/projects/${relatedId}`
  if (relatedType === 'management.goal') return '/planning'
  if (relatedType === 'management.initiative') return '/initiatives'
  return null
}
