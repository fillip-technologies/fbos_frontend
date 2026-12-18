// Pure helpers for the CEO Command Center's Departments tab: columns, worst-first sorting,
// and reason tooltips when a downstream source is hidden or unavailable. No imports; tested
// directly in tests/ceo_departments.test.mjs.

export const CEO_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'departments', label: 'Departments' },
]

export const DEPARTMENT_COLUMNS = [
  { key: 'name', label: 'Department', source: null, type: 'string', defaultDir: 'asc', align: 'left' },
  { key: 'headcount', label: 'People', source: 'people', type: 'number', defaultDir: 'desc', align: 'right' },
  { key: 'open_tasks', label: 'Open', source: 'delivery', type: 'number', defaultDir: 'desc', align: 'right' },
  { key: 'overdue', label: 'Overdue', source: 'delivery', type: 'number', defaultDir: 'desc', align: 'right' },
  { key: 'finished', label: 'Done', source: 'delivery', type: 'number', defaultDir: 'desc', align: 'right' },
  { key: 'time_limit_met_pct', label: 'Time-limit met %', source: 'delivery', type: 'pct', defaultDir: 'asc', align: 'right' },
  { key: 'kpi_average_pct', label: 'KPI avg %', source: 'management', type: 'pct', defaultDir: 'asc', align: 'right' },
  { key: 'kpis_red', label: 'Red KPIs', source: 'management', type: 'number', defaultDir: 'desc', align: 'right' },
  { key: 'budget_spent_pct', label: 'Budget spent %', source: 'budget', type: 'pct', defaultDir: 'desc', align: 'right' },
]

export const SOURCE_TOOLTIPS = {
  no_access: 'Hidden — your role does not have access to this data.',
  unavailable: 'Unavailable — could not load this source right now.',
  not_set_up: 'Not set up yet.',
}

export const SOURCE_LABELS = {
  delivery: 'Delivery',
  management: 'KPIs',
  people: 'People',
  budget: 'Budget / Financials',
}

// Returns true when the column's backend source failed or is denied for this viewer.
export function isColumnUnavailable(column, sources) {
  if (!column?.source) return false
  const src = sources?.[column.source]
  return Boolean(src && !src.available)
}

// Human-readable header tooltip explaining why a column displays "—".
export function columnTooltip(column, sources) {
  if (!isColumnUnavailable(column, sources)) return null
  const reason = sources?.[column.source]?.reason
  return SOURCE_TOOLTIPS[reason] ?? SOURCE_TOOLTIPS.unavailable
}

// List of unavailable/hidden sources with plain explanations for the tab notice.
export function unavailableSources(sources) {
  if (!sources) return []
  return Object.entries(SOURCE_LABELS)
    .filter(([key]) => sources[key] && !sources[key].available)
    .map(([key, label]) => ({
      key,
      label,
      reason: sources[key].reason,
      tooltip: SOURCE_TOOLTIPS[sources[key].reason] ?? SOURCE_TOOLTIPS.unavailable,
    }))
}

export function formatDepartmentValue(value, type, unavailable = false) {
  if (unavailable || value === null || value === undefined) return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  if (type === 'pct') return `${n.toFixed(1).replace(/\.0$/, '')}%`
  return Math.round(n).toLocaleString()
}

// Worst first: most overdue descending, then lowest % meeting time limit ascending,
// then most open tasks descending, then alphabetically by name. Nulls sink to the bottom.
export function compareWorstFirst(a, b) {
  const aOver = a?.overdue ?? null
  const bOver = b?.overdue ?? null
  if (aOver !== bOver) {
    if (aOver === null) return 1
    if (bOver === null) return -1
    if (bOver !== aOver) return bOver - aOver
  }

  const aMet = a?.time_limit_met_pct ?? null
  const bMet = b?.time_limit_met_pct ?? null
  if (aMet !== bMet) {
    if (aMet === null) return 1
    if (bMet === null) return -1
    if (aMet !== bMet) return aMet - bMet
  }

  const aOpen = a?.open_tasks ?? null
  const bOpen = b?.open_tasks ?? null
  if (aOpen !== bOpen) {
    if (aOpen === null) return 1
    if (bOpen === null) return -1
    if (bOpen !== aOpen) return bOpen - aOpen
  }

  return String(a?.name ?? '').localeCompare(String(b?.name ?? ''))
}

// Sorts department rows according to `{ key, dir }` (default `'worst'` puts worst first).
// Missing/null values always sort last so blank cells never float to the top.
export function sortDepartments(rows, sort = { key: 'worst', dir: 'desc' }) {
  const list = [...(rows ?? [])]
  if (!sort?.key || sort.key === 'worst') return list.sort(compareWorstFirst)

  const col = DEPARTMENT_COLUMNS.find((c) => c.key === sort.key)
  if (!col) return list.sort(compareWorstFirst)
  const sign = sort.dir === 'asc' ? 1 : -1

  return list.sort((a, b) => {
    const va = a?.[col.key] ?? null
    const vb = b?.[col.key] ?? null
    if (va === null && vb === null) return compareWorstFirst(a, b)
    if (va === null) return 1
    if (vb === null) return -1

    if (col.type === 'string') {
      const cmp = String(va).localeCompare(String(vb))
      if (cmp !== 0) return cmp * sign
      return compareWorstFirst(a, b)
    }

    const diff = Number(va) - Number(vb)
    if (diff !== 0) return diff * sign
    return compareWorstFirst(a, b)
  })
}

export function nextDepartmentSort(current, key) {
  const col = DEPARTMENT_COLUMNS.find((c) => c.key === key)
  if (current?.key === key) {
    return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  }
  return { key, dir: col?.defaultDir ?? 'desc' }
}
