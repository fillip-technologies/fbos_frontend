// Words and rules for KPIs, their targets and the values recorded against them. No React, no imports,
// so the rules can be tested with node (tests/kpis.test.mjs).

export const KPI_UNITS = {
  number: 'Number',
  count: 'Count',
  pct: 'Percent (%)',
  currency: 'Money',
  hours: 'Hours',
  minutes: 'Minutes',
  ratio: 'Ratio',
}

export const KPI_DIRECTIONS = { higher_is_better: 'Higher is better', lower_is_better: 'Lower is better' }

// How the values recorded in a period become the period's one number.
export const KPI_AGGREGATIONS = {
  sum: 'Add them up',
  avg: 'Average',
  last: 'Latest value',
  min: 'Lowest value',
  max: 'Highest value',
  count_distinct: 'Count different …',
  ratio: 'One KPI divided by another',
}

export const KPI_FREQUENCIES = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' }

// What count_distinct may count (Management's `kpi_engine.DIMENSIONS`).
export const DISTINCT_ON = {
  user_id: 'people',
  unit_id: 'teams or departments',
  vertical_id: 'business lines',
  client_id: 'customers',
  offering_id: 'services',
}

export const TARGET_STATUS = {
  draft: 'Draft',
  pending_approval: 'Waiting for approval',
  approved: 'Approved',
  rejected: 'Rejected',
  superseded: 'Replaced',
}

export const RESULT_STATUS = {
  green: 'On track',
  amber: 'At risk',
  red: 'Off track',
  no_target: 'No approved target',
  no_data: 'Nothing recorded',
  not_comparable: 'Target is zero',
}

// Management's defaults when a KPI has no thresholds of its own (`kpi_engine.DEFAULT_GREEN/AMBER`).
export const DEFAULT_GREEN = 90
export const DEFAULT_AMBER = 70

// A KPI's code from its name: what people would type, in the API's allowed length.
export function kpiCodeFrom(name) {
  return String(name || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100)
}

// The formula the API expects for the chosen way of adding up, or null when none is needed.
export function kpiFormula({ aggregation, distinctOn, numerator, denominator, scale }) {
  if (aggregation === 'count_distinct') return { distinct_on: distinctOn }
  if (aggregation === 'ratio') {
    const formula = { numerator, denominator }
    const n = Number(scale)
    if (scale !== '' && scale !== undefined && scale !== null && Number.isFinite(n) && n !== 1) formula.scale = n
    return formula
  }
  return null
}

// What is wrong with a KPI form before it is sent, or null. Codes and fields match the API's.
export function kpiFormProblem({ code, name, aggregation, distinctOn, numerator, denominator }) {
  if (!String(name || '').trim()) return 'Give the KPI a name.'
  if (code !== undefined && !String(code || '').trim()) return 'Give the KPI a code.'
  if (aggregation === 'count_distinct' && !DISTINCT_ON[distinctOn]) return 'Choose what to count.'
  if (aggregation === 'ratio') {
    if (!numerator || !denominator) return 'Choose the two KPIs to divide.'
    if (numerator === denominator) return 'Divide two different KPIs.'
    if (code && (numerator === code || denominator === code)) return 'A KPI cannot divide itself.'
  }
  return null
}

// The company-wide thresholds of a KPI (the row without a unit), or the defaults.
export function companyThresholds(kpi) {
  const row = (kpi?.thresholds ?? []).find((t) => !t.scope_unit_id)
  return row
    ? { id: row.id, green: row.green_from_pct, amber: row.amber_from_pct, own: true }
    : { id: null, green: DEFAULT_GREEN, amber: DEFAULT_AMBER, own: false }
}

export function thresholdProblem(green, amber) {
  const g = Number(green)
  const a = Number(amber)
  if (green === '' || amber === '' || !Number.isFinite(g) || !Number.isFinite(a)) return 'Enter both percentages.'
  if (g < 0 || a < 0 || g > 999 || a > 999) return 'Use percentages from 0 to 999.'
  if (g <= a) return 'On track must start above At risk.'
  return null
}

// How a KPI's colour reads, in one line. Achievement already allows for "lower is better".
export function thresholdText({ green, amber }) {
  return `On track from ${green}% of target, at risk from ${amber}%, else off track`
}

// Values are entered by hand unless an enabled automatic source feeds the KPI; ratio KPIs are
// always worked out from their two parts (Management's `_check_manual`).
export function isEnteredByHand(kpi) {
  if (!kpi) return false
  if (kpi.aggregation === 'ratio') return false
  return !(kpi.sources ?? []).some((s) => s.enabled && s.source_type !== 'manual')
}

// Who a target or result is for: 'company', 'unit', 'person' (a vertical alone is shown as company-wide
// with its business line; the console doesn't set vertical scopes).
export function scopeKind(scope) {
  if (scope?.user_id) return 'person'
  if (scope?.unit_id) return 'unit'
  return 'company'
}

export function scopeLabel(scope, { unitName, personName } = {}) {
  if (scope?.user_id) return personName?.(scope.user_id) || 'A person'
  if (scope?.unit_id) return unitName?.(scope.unit_id) || 'A unit'
  return 'Whole company'
}

// Targets ordered as people read them: by KPI, then company, units, people.
const KIND_ORDER = { company: 0, unit: 1, person: 2 }
export function sortTargets(targets = [], label = () => '') {
  return [...targets].sort(
    (a, b) =>
      (a.kpi?.name || '').localeCompare(b.kpi?.name || '') ||
      KIND_ORDER[scopeKind(a.scope)] - KIND_ORDER[scopeKind(b.scope)] ||
      label(a.scope).localeCompare(label(b.scope)) ||
      (b.revision_no ?? 0) - (a.revision_no ?? 0)
  )
}

// What can be done with a target in its status.
export function targetActions(target) {
  switch (target?.status) {
    case 'draft':
      return ['edit', 'submit']
    case 'approved':
    case 'rejected':
      return ['revise']
    default:
      return []
  }
}

export function targetProblem(target, stretch, direction = 'higher_is_better') {
  if (target === '' || target === null || target === undefined || !Number.isFinite(Number(target))) return 'Enter the target.'
  if (stretch === '' || stretch === null || stretch === undefined) return null
  if (!Number.isFinite(Number(stretch))) return 'The stretch target must be a number.'
  const t = Number(target)
  const s = Number(stretch)
  if (direction === 'lower_is_better' ? s > t : s < t) return 'A stretch target should be harder than the target.'
  return null
}

// A number as people read it, with the KPI's unit.
export function kpiValue(value, unit) {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return String(value)
  const text = Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 2 })
  if (unit === 'pct') return `${text}%`
  if (unit === 'hours') return `${text} h`
  if (unit === 'minutes') return `${text} min`
  return text
}

// The dimensions a recorded value is filed under; only what was chosen is sent.
export function measurementDimensions({ unitId, userId, clientId }) {
  const dims = {}
  if (unitId) dims.unit_id = unitId
  if (userId) dims.user_id = userId
  if (clientId) dims.client_id = clientId
  return dims
}
