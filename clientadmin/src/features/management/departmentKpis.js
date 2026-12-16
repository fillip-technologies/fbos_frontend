// Pure helpers for the Department dashboard's KPIs tab (management/departmentKpis.js).
// Tested with node in tests/department_kpis.test.mjs.

import { DEFAULT_AMBER, DEFAULT_GREEN } from './kpis.js'

// Same green/amber/red thresholds as Scorecard (from kpis.js, never duplicated).
export function ragForAchievement(pct, greenFrom = DEFAULT_GREEN, amberFrom = DEFAULT_AMBER) {
  if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) return null
  const n = Number(pct)
  if (n >= greenFrom) return 'green'
  if (n >= amberFrom) return 'amber'
  return 'red'
}

// A unit's own results. Management's `unit_id` filter matches every scope that names the unit, so a
// target for one person filed under the unit comes back too: that one is the person's, not the unit's.
export function ownUnitResults(results = [], unitId) {
  return (results ?? []).filter((r) => r?.scope?.unit_id === unitId && !r?.scope?.user_id)
}

// Summarizes a unit's KPI results: total count, comparable average achievement, RAG counts, and overall rating.
export function summarizeKpiResults(results = []) {
  let sum = 0
  let comparable = 0
  let green = 0
  let amber = 0
  let red = 0
  let noTarget = 0
  let noData = 0

  for (const r of results) {
    if (!r) continue
    if (r.status === 'green') green += 1
    else if (r.status === 'amber') amber += 1
    else if (r.status === 'red') red += 1
    else if (r.status === 'no_target') noTarget += 1
    else if (r.status === 'no_data') noData += 1

    if (r.achievement_pct !== null && r.achievement_pct !== undefined && Number.isFinite(Number(r.achievement_pct))) {
      sum += Number(r.achievement_pct)
      comparable += 1
    }
  }

  const avgPct = comparable > 0 ? Math.round((sum / comparable) * 10) / 10 : null
  return {
    total: results.length,
    comparable,
    avgPct,
    rag: ragForAchievement(avgPct),
    green,
    amber,
    red,
    noTarget,
    noData,
    hasTargets: results.length > 0 && results.some((r) => r.status !== 'no_target'),
  }
}

// Orders planning periods with the one covering `today` first (preferring a quarter over a whole year/half),
// keeping the rest in chronological order.
export function orderPeriodsCoveringFirst(periods = [], today) {
  if (!periods.length) return []
  const TYPE_PRIORITY = { quarter: 0, month: 1, half: 2, year: 3 }
  const covering = periods
    .filter((p) => p.start_date <= today && today <= p.end_date)
    .sort((a, b) => (TYPE_PRIORITY[a.period_type] ?? 9) - (TYPE_PRIORITY[b.period_type] ?? 9) || a.start_date.localeCompare(b.start_date))
  const first = covering[0] ?? periods[periods.length - 1]
  return [first, ...periods.filter((p) => p.id !== first.id)]
}

// Sums unit budgets (exact `unitId`, or `unitIds` set if provided) without inventing 0 when there are none.
export function summarizeUnitBudgets(summary, unitIds) {
  if (!summary) return null
  const rows = (summary.budgets ?? []).filter((b) => b.scope_unit_id && unitIds.has(b.scope_unit_id))
  if (!rows.length) return { count: 0, planned: 0, approved: 0, actual: 0, usedPct: null, currency: summary.currency || 'INR', rows: [] }
  let planned = 0
  let approved = 0
  let actual = 0
  for (const b of rows) {
    planned += Number(b.planned ?? 0)
    approved += Number(b.approved ?? 0)
    actual += Number(b.actual ?? 0)
  }
  const usedPct = approved > 0 ? Math.round((actual / approved) * 1000) / 10 : null
  return {
    count: rows.length,
    planned,
    approved,
    actual,
    usedPct,
    currency: rows[0].currency || summary.currency || 'INR',
    mixedCurrencies: new Set(rows.map((r) => r.currency)).size > 1,
    rows,
  }
}
