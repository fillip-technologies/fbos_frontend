// Pure rules for the MIS filter panel (the right-hand Filters on /ceo). No `@/` imports, so
// tests/ceo_filters.test.mjs loads it directly.
//
// The gateway's MIS screens take only a date range, so the dates change every figure. Company,
// department, status and search narrow what holds such rows: the department table, the projects
// needing attention, and the company the one-company parts (watchlist, delivery log) show.
import { matchesSearch } from '../../shared/utils/search.js'
import { isoDay, periodFor } from './utils.js'

export const STATUS_OPTIONS = [
  { key: 'at_risk', label: 'At risk' },
  { key: 'delayed', label: 'Delayed' },
]

export const CUSTOM_RANGE = 'custom'

// The longest period the gateway's MIS screens accept, both ends counted (MAX_PERIOD_DAYS in its ceo_service.py).
const MAX_PERIOD_DAYS = 3 * 366
const daysIn = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000 + 1

export const EMPTY_FILTERS = {
  q: '',
  company: '',
  unit: '',
  status: [],
  range: 'this_month',
  from: '',
  to: '',
  eventType: '',
  channelType: '',
  deliveryStatus: '',
}

// The dates the screens are asked for: a preset's, or the two typed in.
export function periodOf(filters, today = new Date()) {
  if (filters.range === CUSTOM_RANGE) return { from: filters.from, to: filters.to }
  return periodFor(filters.range, today)
}

// Why the typed dates can't be used yet, or null.
export function periodProblem(filters) {
  if (filters.range !== CUSTOM_RANGE) return null
  if (!filters.from || !filters.to) return 'Pick both dates.'
  if (filters.from > filters.to) return 'The start date is after the end date.'
  if (daysIn(filters.from, filters.to) > MAX_PERIOD_DAYS) return 'Pick at most 3 years at a time.'
  return null
}

// A department is at risk with a red KPI or more spent than its budget, and delayed with overdue work.
export function departmentStatuses(row) {
  const statuses = []
  if ((row.kpis_red ?? 0) > 0 || (row.budget_spent_pct ?? 0) > 100) statuses.push('at_risk')
  if ((row.overdue ?? 0) > 0) statuses.push('delayed')
  return statuses
}

// A project is at risk when amber, and delayed when red or past its end date (ongoing work has none).
export function projectStatuses(project, today = new Date()) {
  const statuses = []
  if (project.health === 'amber') statuses.push('at_risk')
  const late = !project.ongoing && Boolean(project.planned_end) && project.planned_end < isoDay(today)
  if (project.health === 'red' || late) statuses.push('delayed')
  return statuses
}

// Ticking both statuses shows either; ticking none shows all.
const statusMatches = (has, wanted) => !wanted?.length || wanted.some((key) => has.includes(key))

// A unit and every unit under it, through `parent_id`.
export function unitsUnder(units, rootId) {
  const ids = new Set([rootId])
  let grew = true
  while (grew) {
    grew = false
    for (const unit of units ?? []) {
      if (!ids.has(unit.id) && unit.parent_id && ids.has(unit.parent_id)) {
        ids.add(unit.id)
        grew = true
      }
    }
  }
  return ids
}

export function filterDepartments(rows, filters) {
  return (rows ?? []).filter((row) =>
    (!filters.company || row.organization_id === filters.company)
    && (!filters.unit || row.unit_id === filters.unit)
    && matchesSearch(filters.q, row.name)
    && statusMatches(departmentStatuses(row), filters.status))
}

// `underUnit` is the department and the units under it, when the company's units can be read;
// without them only projects owned by the department itself count.
export function filterProjects(projects, filters, { underUnit = null, today = new Date() } = {}) {
  return (projects ?? []).filter((project) =>
    (!filters.unit || (underUnit ? underUnit.has(project.owning_unit_id) : project.owning_unit_id === filters.unit))
    && matchesSearch(filters.q, project.name, project.code)
    && statusMatches(projectStatuses(project, today), filters.status))
}

// Whether any filter besides the dates and the delivery log's own is set.
export const narrowsRows = (filters) => Boolean(filters.q || filters.company || filters.unit || filters.status?.length)

// How many filters are set, for the panel's heading. The period always is, so it doesn't count.
export function filterCount(filters) {
  return [filters.q, filters.company, filters.unit, filters.status?.length, filters.eventType, filters.channelType, filters.deliveryStatus]
    .filter(Boolean).length
}

// What Apply keeps: search trimmed, a preset's dates filled in, and a department's company picked with it.
export function settleFilters(draft, departments, today = new Date()) {
  const department = draft.unit ? (departments ?? []).find((row) => row.unit_id === draft.unit) : null
  const dates = draft.range === CUSTOM_RANGE ? { from: draft.from, to: draft.to } : periodFor(draft.range, today)
  return {
    ...draft,
    q: draft.q.trim(),
    company: department ? department.organization_id : draft.company,
    status: STATUS_OPTIONS.map((s) => s.key).filter((key) => draft.status.includes(key)),
    ...dates,
  }
}

// A picked company is also the one the top bar shows. When the top bar moves to another company
// later, the filters follow it, letting go of a department of the old one.
export function followCompany(filters, activeId, departments) {
  if (!filters.company || !activeId || filters.company === activeId) return filters
  const keepUnit = (departments ?? []).some((row) => row.unit_id === filters.unit && row.organization_id === activeId)
  return { ...filters, company: activeId, unit: keepUnit ? filters.unit : '' }
}

// The departments the Department list offers: the picked company's, by name.
export function departmentOptions(rows, company) {
  return (rows ?? [])
    .filter((row) => !company || row.organization_id === company)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
}
