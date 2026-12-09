export const REPORT_POLL_INTERVAL_MS = 2500

export const ACTIVE_RUN_STATUSES = new Set(['queued', 'running'])

const STATUS_BADGE_MAP = {
  queued: 'pending',
  running: 'in_progress',
  done: 'done',
  completed: 'done',
  failed: 'failed',
}

const STATUS_LABEL_MAP = {
  queued: 'Queued',
  running: 'Running',
  done: 'Done',
  completed: 'Done',
  failed: 'Failed',
}

export function hasActiveRuns(runs) {
  return Array.isArray(runs) && runs.some((r) => ACTIVE_RUN_STATUSES.has(r?.status))
}

export function runBadgeStatus(status) {
  return STATUS_BADGE_MAP[status] || 'draft'
}

export function runStatusLabel(status) {
  return STATUS_LABEL_MAP[status] || (status ? formatOptionLabel(status) : 'Unknown')
}

export function formatOptionLabel(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function cleanFilters(rawFilters, allowedKeys = null) {
  if (!rawFilters || typeof rawFilters !== 'object') return {}
  const allowed = allowedKeys ? new Set(allowedKeys) : null
  const out = {}
  for (const [k, rawVal] of Object.entries(rawFilters)) {
    if (allowed && !allowed.has(k)) continue
    if (rawVal === undefined || rawVal === null) continue
    if (typeof rawVal === 'string') {
      const trimmed = rawVal.trim()
      if (!trimmed) continue
      out[k] = trimmed
      continue
    }
    out[k] = rawVal
  }
  return out
}

export function orderSelectedColumns(selectedKeys, sourceColumns = []) {
  const selectedSet = new Set(Array.isArray(selectedKeys) ? selectedKeys : [])
  const ordered = []
  for (const col of sourceColumns) {
    if (selectedSet.has(col.key)) ordered.push(col.key)
  }
  return ordered
}

export function validateDateFilterPair(filters, fromKey, toKey) {
  const fromVal = filters[fromKey]
  const toVal = filters[toKey]
  if (fromVal && toVal && String(fromVal) > String(toVal)) {
    return 'Start date cannot be after end date.'
  }
  return null
}

export function buildReportPayload({ name, source, columns, filters }, catalogSource) {
  const trimmedName = String(name || '').trim()
  if (!trimmedName) {
    return { ok: false, error: 'Enter a report name.' }
  }
  if (!source || !catalogSource) {
    return { ok: false, error: 'Choose a data source.' }
  }
  const orderedColumns = orderSelectedColumns(columns, catalogSource.columns || [])
  if (orderedColumns.length === 0) {
    return { ok: false, error: 'Select at least one column.' }
  }
  const allowedFilterKeys = (catalogSource.filters || []).map((f) => f.key)
  const cleaned = cleanFilters(filters, allowedFilterKeys)
  const dateErr =
    validateDateFilterPair(cleaned, 'from_date', 'to_date') ||
    validateDateFilterPair(cleaned, 'issue_from', 'issue_to')
  if (dateErr) {
    return { ok: false, error: dateErr }
  }
  return {
    ok: true,
    payload: {
      name: trimmedName,
      source: catalogSource.key,
      columns: orderedColumns,
      filters: cleaned,
    },
  }
}

export function summarizeColumns(columnKeys, sourceMeta, maxShown = 3) {
  const keys = Array.isArray(columnKeys) ? columnKeys : []
  if (keys.length === 0) return 'All columns'
  const labelsByKey = Object.fromEntries((sourceMeta?.columns || []).map((c) => [c.key, c.label]))
  const shown = keys.slice(0, maxShown).map((k) => labelsByKey[k] || formatOptionLabel(k))
  const extra = keys.length - shown.length
  return extra > 0 ? `${shown.join(', ')} +${extra} more` : shown.join(', ')
}

export function summarizeFilters(filters, sourceMeta) {
  const entries = Object.entries(cleanFilters(filters))
  if (entries.length === 0) return 'None'
  const labelsByKey = Object.fromEntries((sourceMeta?.filters || []).map((f) => [f.key, f.label]))
  return entries
    .map(([k, v]) => `${labelsByKey[k] || formatOptionLabel(k)}: ${v}`)
    .join(' · ')
}

export function sortRunsNewestFirst(runs, recentIds = []) {
  const list = Array.isArray(runs) ? [...runs] : []
  const recentOrder = new Map(recentIds.map((id, idx) => [String(id), idx]))
  const ts = (r) => {
    const raw = r.finished_at || r.started_at
    return raw ? Date.parse(raw) || 0 : 0
  }
  return list.sort((a, b) => {
    const aRecent = recentOrder.has(String(a.id)) ? recentOrder.get(String(a.id)) : Infinity
    const bRecent = recentOrder.has(String(b.id)) ? recentOrder.get(String(b.id)) : Infinity
    if (aRecent !== bRecent) return aRecent - bRecent
    const aActive = ACTIVE_RUN_STATUSES.has(a.status) ? 1 : 0
    const bActive = ACTIVE_RUN_STATUSES.has(b.status) ? 1 : 0
    if (aActive !== bActive) return bActive - aActive
    const timeDiff = ts(b) - ts(a)
    if (timeDiff !== 0) return timeDiff
    return 0
  })
}
