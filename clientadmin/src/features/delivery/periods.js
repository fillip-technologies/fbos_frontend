// Months of ongoing work (a retainer), as GET /work-units/{id}/periods gives them. No React:
// tested in tests/project_periods.test.mjs.

// The month open now, and the last one that is over.
export const openPeriod = (periods = []) => periods.find((p) => p.status === 'open') ?? null
export const lastClosedPeriod = (periods = []) => periods.find((p) => p.status === 'closed') ?? null

// "9 of 12 done" for one repeating rule in a month.
export function ruleProgress(rule) {
  const expected = Math.max(rule.expected ?? 0, rule.made ?? 0)
  return `${rule.done ?? 0} of ${expected} done`
}

// A month's tasks in words: "8 of 10 done · 2 carried over" (open) or "9 of 12 done · 3 missed" (over).
export function periodLine(period) {
  const tasks = period?.tasks ?? {}
  const counted = (tasks.total ?? 0) - (tasks.cancelled ?? 0)
  const parts = [`${tasks.done ?? 0} of ${counted} done`]
  if (period?.status === 'closed' && tasks.missed) parts.push(`${tasks.missed} missed`)
  if (period?.status === 'open' && tasks.carried_over) parts.push(`${tasks.carried_over} carried over`)
  return parts.join(' · ')
}
