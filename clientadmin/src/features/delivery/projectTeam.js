// A project's team as delivery's GET /work-units/{id}/team gives it: the manager, people added by
// hand, and everyone with a task of the project, who join by themselves. No React: tested in
// tests/project_team.test.mjs.

const SOURCE_LABELS = { manager: 'Manager', manual: 'Added', tasks: 'From tasks' }

// How someone is on the team, e.g. "Added · From tasks".
export function teamSourceText(sources = []) {
  return sources.map((s) => SOURCE_LABELS[s] || s).join(' · ')
}

// Logged minutes as hours: "—" for none, "45 min" under an hour, else "1.5 h".
export function teamHoursText(minutes) {
  const mins = Number(minutes) || 0
  if (mins <= 0) return '—'
  if (mins < 60) return `${mins} min`
  const hours = Math.round((mins / 60) * 10) / 10
  return `${hours} h`
}

// The rows "Edit team" changes: only the people added by hand. Everyone else is on the team
// because of their tasks or as the manager, so editing can't take them off.
export function manualTeamRows(team = []) {
  return team
    .filter((m) => (m.sources || []).includes('manual'))
    .map((m) => ({ user_id: m.user.id, member_role: m.member_role || 'member', allocation_pct: m.allocation_pct ?? 100 }))
}
