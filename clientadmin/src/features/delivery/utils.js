import { toDisplayDateTime, toIsoDate } from '@/shared/utils/dates.js'
import { departmentUnitParams, OPEN_TASK_STATUSES } from './projectTasks.js'

// Labels for delivery's statuses and priorities. Badges take their colour from the status
// code itself (`.badge.<code>` in styles.css), so these maps only carry the words.

export const PROJECT_STATUS_LABELS = {
  draft: 'Draft',
  planned: 'Planned',
  active: 'Active',
  on_hold: 'On hold',
  completed: 'Completed',
  closed: 'Closed',
  cancelled: 'Cancelled',
}
// What a project can move to from each status (mirrors the backend's WORK_UNIT_TRANSITIONS).
export const PROJECT_NEXT_STATUSES = {
  draft: ['planned', 'active', 'cancelled'],
  planned: ['active', 'on_hold', 'cancelled'],
  active: ['on_hold', 'completed', 'cancelled'],
  on_hold: ['active', 'cancelled'],
  completed: ['closed'],
  closed: [],
  cancelled: [],
}
export const PROJECT_PRIORITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' }
export const HEALTH_LABELS = { green: 'On track', amber: 'At risk', red: 'Off track', unknown: 'Unknown' }

export const TASK_STATUS_LABELS = {
  draft: 'Draft',
  open: 'Open',
  assigned: 'Assigned',
  in_progress: 'In progress',
  blocked: 'Blocked',
  on_hold: 'On hold',
  submitted: 'Submitted',
  in_review: 'In review',
  rework: 'Needs rework',
  done: 'Done',
  cancelled: 'Cancelled',
}
export { departmentUnitParams, OPEN_TASK_STATUSES }
export const TASK_PRIORITY_LABELS = { p1: 'Urgent', p2: 'High', p3: 'Normal', p4: 'Low' }

export const MILESTONE_STATUS_LABELS = {
  pending: 'Pending',
  in_progress: 'In progress',
  submitted: 'Submitted',
  accepted: 'Accepted',
  rejected: 'Rejected',
  completed: 'Completed',
}
export const RISK_STATUS_LABELS = { open: 'Open', mitigating: 'Mitigating', closed: 'Closed', occurred: 'Occurred' }
export const CHANGE_REQUEST_STATUS_LABELS = {
  draft: 'Draft',
  submitted: 'Waiting for a decision',
  approved: 'Approved',
  rejected: 'Rejected',
  implemented: 'Implemented',
  withdrawn: 'Withdrawn',
}
export const HANDOVER_STATUS_LABELS = {
  requested: 'Requested',
  accepted: 'Accepted',
  rejected: 'Rejected',
  returned: 'Returned',
  cancelled: 'Cancelled',
  completed: 'Completed',
}

// Where a linked handover's result stands for the team that sent it.
export const HANDOVER_RESULT_LABELS = {
  in_progress: 'They are working on it',
  awaiting_verification: 'Done: waiting for you to check it',
  verified: 'Checked and accepted',
}

// What a task or handover is about, as identity's object-type registry names it.
export const SUBJECT_TYPES = { project: 'work.work_unit', task: 'task.task', lead: 'revenue.lead' }
export const SUBJECT_LABELS = {
  'work.work_unit': 'Project',
  'task.task': 'Task',
  'delivery.task': 'Task to review',
  'revenue.lead': 'Lead',
  'revenue.opportunity': 'Opportunity',
  'revenue.quotation': 'Quotation',
  'revenue.deal': 'Deal',
  'revenue.contract': 'Contract',
  'revenue.campaign': 'Campaign',
  'revenue.ad_campaign': 'Campaign',
  'billing.invoice': 'Invoice',
  'people.requisition': 'Job opening',
  'people.interview': 'Interview',
  'people.offer': 'Offer',
  'people.worker': 'Employee',
}
// The console page of a task's subject, when it has one (other services' records link by route).
const SUBJECT_ROUTES = {
  'work.work_unit': '/projects/',
  'task.task': '/tasks/',
  'delivery.task': '/tasks/', // a review task's subject: the task it checks
  'revenue.lead': '/leads/',
  'revenue.opportunity': '/opportunities/',
  'revenue.quotation': '/quotations/',
  'revenue.contract': '/contracts/',
  'revenue.campaign': '/marketing/campaigns/',
  'revenue.ad_campaign': '/marketing/campaigns/',
  'billing.invoice': '/invoices/',
  'people.requisition': '/people/jobs/',
  'people.worker': '/people/employees/',
}
export const subjectPath = (subject) => {
  if (!subject) return null
  if (subject.type === 'people.interview') return '/people/interviews'
  if (subject.type === 'people.offer') return '/people/jobs'
  return SUBJECT_ROUTES[subject.type] ? `${SUBJECT_ROUTES[subject.type]}${subject.id}` : null
}
export const subjectLabel = (subject) => (subject ? SUBJECT_LABELS[subject.type] || subject.type : null)

// 90 -> "1h 30m", 45 -> "45m", 0/null -> "0m".
export function formatMinutes(minutes) {
  const total = Math.max(0, Math.round(minutes || 0))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (!hours) return `${rest}m`
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

// "1h 30m", "1.5h", "90m" or "90" -> 90. Null when it isn't a duration.
export function parseDuration(text) {
  const value = String(text ?? '').trim().toLowerCase()
  if (!value) return null
  if (/^\d+$/.test(value)) return Number(value)
  const match = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m)?$/.exec(value)
  if (!match || (match[1] === undefined && match[2] === undefined)) return null
  return Math.round(Number(match[1] ?? 0) * 60) + Number(match[2] ?? 0)
}

// A name -> a code the backend accepts (letters, digits, - and _): "Beta live" -> "BETA-LIVE".
export const toUpperCode = (text) =>
  text.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100)

// ISO date-time -> local "06-10-2026 10:15 am", or "—".
export function formatDateTime(iso) {
  if (!iso) return '—'
  return toDisplayDateTime(iso) ?? iso
}

export function isOverdue(task) {
  return Boolean(task.due_at) && OPEN_TASK_STATUSES.includes(task.status) && new Date(task.due_at) < new Date()
}

// A due date picked as a day means "by the end of that day", local time.
export function dueAtFromDate(isoDate) {
  return isoDate ? new Date(`${isoDate}T23:59:00`).toISOString() : null
}

// ISO date-time -> the local day for a date input ("2026-10-06").
export function toDateInput(iso) {
  return iso ? toIsoDate(new Date(iso)) : ''
}

// ISO date-time -> "6 Oct" (day first, whatever the browser's locale), or "—".
export function formatDay(iso) {
  return iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—'
}
