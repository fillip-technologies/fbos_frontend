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
  'management.committee': 'Committee',
}

export const COMMITTEE_KIND_LABELS = {
  board: 'Board',
  management: 'Management',
  audit: 'Audit',
  other: 'Other',
}

export const COMMITTEE_STATUS_LABELS = {
  active: 'Active',
  dissolved: 'Dissolved',
}

export const COMMITTEE_ROLE_LABELS = {
  chair: 'Chair',
  secretary: 'Secretary',
  member: 'Member',
}

export const STANDALONE_RELATED_TYPES = [
  'revenue.client',
  'delivery.work_unit',
  'management.goal',
  'management.initiative',
  'management.committee',
]

export const PREFILLED_ONLY_RELATED_TYPES = [
  'revenue.lead',
  'revenue.opportunity',
  'revenue.contract',
]

export const isReadonlyRelatedType = (relatedType) => PREFILLED_ONLY_RELATED_TYPES.includes(relatedType)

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
  if (relatedType === 'management.committee') return `/committees/${relatedId}`
  return null
}

// Validates and submits ScheduleMeetingDialog's form while stopping React's synthetic submit event
// from bubbling through portals into any enclosing form (such as ActivityTimeline).
export async function submitScheduleMeeting(
  event,
  {
    form,
    isEdit = false,
    initialMeetingId = null,
    orgId,
    createMeeting,
    updateMeeting,
    onSaved,
    onError,
    setSaving,
  }
) {
  event?.preventDefault?.()
  event?.stopPropagation?.()
  onError(null)
  const startsAt = combineLocalDateTime(form.date, form.startTime)
  const endsAt = combineLocalDateTime(form.date, form.endTime)
  if (!startsAt || !endsAt || endsAt <= startsAt) {
    onError({ message: 'End time must be after start time.' })
    return null
  }
  const relatedType = form.relatedType || null
  const relatedId = relatedType && form.relatedId ? form.relatedId.trim() : null
  if (relatedType && !relatedId) {
    onError({ message: 'Choose the related record or clear the related record type.' })
    return null
  }

  setSaving(true)
  try {
    const base = {
      title: form.title.trim(),
      kind: form.kind,
      starts_at: startsAt,
      ends_at: endsAt,
      location: form.location.trim() || null,
      meeting_link: form.meetingLink.trim() || null,
      chair_user_id: form.chairUserId,
      minute_taker_user_id: form.minuteTakerUserId || null,
      client_id: form.clientId || (relatedType === 'revenue.client' ? relatedId : null),
      related_type: relatedType,
      related_id: relatedId,
      purpose: form.purpose.trim() || null,
    }

    if (isEdit) {
      const updated = await updateMeeting(orgId, initialMeetingId, base)
      onSaved(updated)
      return updated
    }

    const internalIds = new Set(form.internalUserIds)
    if (form.chairUserId) internalIds.add(form.chairUserId)
    if (form.minuteTakerUserId) internalIds.add(form.minuteTakerUserId)

    const attendees = [
      ...[...internalIds].map((uid) => ({ user_id: uid })),
      ...form.guests
        .filter((g) => g.external_email.trim())
        .map((g) => ({
          external_name: g.external_name.trim() || null,
          external_email: g.external_email.trim(),
          external_company: g.external_company.trim() || null,
        })),
    ]
    const agenda = form.agenda
      .filter((a) => a.title.trim())
      .map((a) => ({
        title: a.title.trim(),
        presenter_user_id: a.presenter_user_id || null,
        duration_minutes: a.duration_minutes ? Number(a.duration_minutes) : null,
        standing: Boolean(a.standing),
      }))

    const repeat = repeatRuleFromPreset(form.repeatPreset, form.endsOn || null)
    const created = await createMeeting(orgId, { ...base, attendees, agenda, repeat })
    onSaved(created)
    return created
  } catch (err) {
    onError(err)
    return null
  } finally {
    setSaving(false)
  }
}

export const GOAL_STATUS_LABELS = { active: 'Active', achieved: 'Achieved', missed: 'Missed', cancelled: 'Cancelled' }

// The ids of every goal under `goalId` (its sub-goals, theirs, …) plus itself: none of them can be its parent.
export function goalDescendants(goals = [], goalId) {
  const found = new Set([goalId])
  let grew = true
  while (grew) {
    grew = false
    for (const g of goals) {
      if (g.parent_goal_id && found.has(g.parent_goal_id) && !found.has(g.id)) {
        found.add(g.id)
        grew = true
      }
    }
  }
  return found
}

// What is wrong with a goal's KPI weights (Management takes weights above 0, up to 999), or null.
export function goalKpiProblem(links = []) {
  for (const l of links) {
    const w = Number(l.weight)
    if (l.weight === '' || !Number.isFinite(w) || w <= 0 || w > 999) return 'Each weight must be a number above 0, up to 999.'
  }
  return null
}

// Whether the goal's saved KPIs already match the form's (order doesn't matter).
export function sameGoalKpis(saved = [], items = []) {
  if (saved.length !== items.length) return false
  const byCode = new Map(saved.map((k) => [k.kpi_code, Number(k.weight)]))
  return items.every((i) => byCode.has(i.kpi_code) && byCode.get(i.kpi_code) === Number(i.weight))
}
