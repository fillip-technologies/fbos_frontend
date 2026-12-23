// A project's tabs, grouped by the phases of the Fillip enterprise plan (10.3 to 10.6). No React:
// tested in tests/project_tabs.test.mjs. Every tab keeps its own ?tab= address.
// Work holds the plan (milestones → stages → tasks) and, below it, the project's other tasks.
export const PROJECT_PHASES = [
  ['Overview', [['overview', 'Overview']]],
  ['Initiation', [['details', 'Details'], ['stakeholders', 'Stakeholders'], ['documents', 'Documents'], ['services', 'Subscriptions']]],
  ['Planning', [['workstreams', 'Workstreams'], ['team', 'Team']]],
  ['Execution', [['work', 'Work'], ['credentials', 'Credentials']]],
  ['Monitoring', [['months', 'Months'], ['money', 'Money'], ['insights', 'Insights'], ['risks', 'Risks'], ['changes', 'Change requests'], ['lessons', 'Lessons']]],
]

// Links from before Plan, Milestones, Tasks and Board were one Work tab still open it.
const LEGACY_TABS = new Set(['plan', 'milestones', 'tasks', 'board'])

// The phases with only the tabs this project and person have, and the tab to show.
// `ongoing`: work run month by month (a retainer), which has its Months tab. `money`: who may see a project's money.
export function projectTabs(requested, { workstream = false, services = false, credentials = false, ongoing = false, money = false } = {}) {
  const asked = LEGACY_TABS.has(requested) ? 'work' : requested
  const hidden = new Set([workstream && 'workstreams', !services && 'services', !credentials && 'credentials', !ongoing && 'months', !money && 'money'].filter(Boolean))
  const phases = PROJECT_PHASES.map(([label, tabs]) => ({ label, tabs: tabs.filter(([key]) => !hidden.has(key)) }))
  const phase = phases.find((p) => p.tabs.some(([key]) => key === asked)) ?? phases[0]
  const tab = phase.tabs.some(([key]) => key === asked) ? asked : 'overview'
  return { phases, phase, tab }
}
