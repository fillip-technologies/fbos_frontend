// Balanced scorecard perspectives (no React, no imports — tested in tests/scorecard_perspective.test.mjs).

export const PERSPECTIVES = [
  { key: 'financial', label: 'Financial' },
  { key: 'customer', label: 'Customer' },
  { key: 'process', label: 'Process' },
  { key: 'people', label: 'People' },
  { key: 'growth', label: 'Growth' },
]

export const PERSPECTIVE_LABELS = Object.fromEntries(PERSPECTIVES.map((p) => [p.key, p.label]))

export const DEFAULT_GREEN = 90
export const DEFAULT_AMBER = 70

export function ragForAverage(avgPct, greenFrom = DEFAULT_GREEN, amberFrom = DEFAULT_AMBER) {
  if (avgPct === null || avgPct === undefined || !Number.isFinite(Number(avgPct))) return null
  const n = Number(avgPct)
  if (n >= greenFrom) return 'green'
  if (n >= amberFrom) return 'amber'
  return 'red'
}

// A goal for the whole company: not for one unit (branch, department, team) nor one business line (vertical).
export function isCompanyWideGoal(goal) {
  return !goal?.scope || (!goal.scope.unit_id && !goal.scope.vertical_id)
}

export function averageScore(goals = []) {
  const scored = goals
    .map((g) => g?.score_pct)
    .filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)))
    .map(Number)
  if (scored.length === 0) return null
  const sum = scored.reduce((acc, v) => acc + v, 0)
  return sum / scored.length
}

// Groups scorecard goals by balanced-scorecard perspective with per-perspective count, average score
// (leaving unscored goals out of the average) and RAG.
// - `companyOnly`: keeps only company-wide goals (no unit), as the CEO Balanced scorecard card needs.
// - `includeUnassigned`: keeps goals with no perspective under `{ key: 'unassigned', label: 'Not themed' }`
//   (when there are any) so the Scorecard view never hides unthemed goals.
export function summarizeByPerspective(goals = [], { companyOnly = false, includeUnassigned = false } = {}) {
  const source = companyOnly ? goals.filter(isCompanyWideGoal) : goals
  const byKey = new Map(PERSPECTIVES.map((p) => [p.key, []]))
  const unassigned = []

  for (const goal of source) {
    const key = goal?.perspective
    if (key && byKey.has(key)) byKey.get(key).push(goal)
    else unassigned.push(goal)
  }

  const buildRow = (key, label, items) => {
    const avg = averageScore(items)
    return {
      key,
      label,
      goals: items,
      count: items.length,
      average_pct: avg,
      rag: ragForAverage(avg),
    }
  }

  const rows = PERSPECTIVES.map((p) => buildRow(p.key, p.label, byKey.get(p.key)))
  if (includeUnassigned && unassigned.length > 0) {
    rows.push(buildRow('unassigned', 'Not themed', unassigned))
  }
  return rows
}

export function hasAnyThemedGoal(goals = [], { companyOnly = false } = {}) {
  const source = companyOnly ? goals.filter(isCompanyWideGoal) : goals
  return source.some((g) => Boolean(g?.perspective && PERSPECTIVE_LABELS[g.perspective]))
}
