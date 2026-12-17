// A project's tabs, grouped by the phases of the Fillip enterprise plan (10.3 to 10.6). No React:
// tested in tests/project_tabs.test.mjs. Every tab keeps its own ?tab= address.
export const PROJECT_PHASES = [
  ['Overview', [['overview', 'Overview']]],
  ['Initiation', [['details', 'Details'], ['stakeholders', 'Stakeholders'], ['documents', 'Documents'], ['services', 'Subscriptions']]],
  ['Planning', [['plan', 'Plan'], ['milestones', 'Milestones'], ['workstreams', 'Workstreams'], ['team', 'Team']]],
  ['Execution', [['tasks', 'Tasks'], ['board', 'Board'], ['credentials', 'Credentials']]],
  ['Monitoring', [['months', 'Months'], ['insights', 'Insights'], ['risks', 'Risks'], ['changes', 'Change requests'], ['lessons', 'Lessons']]],
]

// The phases with only the tabs this project and person have, and the tab to show.
// `ongoing`: work run month by month (a retainer), which has its Months tab.
export function projectTabs(requested, { workstream = false, services = false, credentials = false, ongoing = false } = {}) {
  const hidden = new Set([workstream && 'workstreams', !services && 'services', !credentials && 'credentials', !ongoing && 'months'].filter(Boolean))
  const phases = PROJECT_PHASES.map(([label, tabs]) => ({ label, tabs: tabs.filter(([key]) => !hidden.has(key)) }))
  const phase = phases.find((p) => p.tabs.some(([key]) => key === requested)) ?? phases[0]
  const tab = phase.tabs.some(([key]) => key === requested) ? requested : 'overview'
  return { phases, phase, tab }
}
