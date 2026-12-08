// Ready examples for a new project template: filled into the editor, changed as needed, and saved
// only when the person publishes. SEO and Social media reuse the ready service checklists' steps.
import { STARTER_CHECKLISTS } from './playbooks.js'

// [milestone, days, [[task, [checklist steps]]]]
const WEBSITE = [
  ['Requirement', 5, [['Understand what the client needs', ['List of pages agreed', 'Logo, text and photos received', 'Domain and hosting details received']]]],
  ['Design', 7, [
    ['Design the homepage', ['Layout sketch', 'Colours and fonts as the brand', 'Mobile view designed']],
    ['Get the client’s approval', ['Design shared with the client', 'Changes done', 'Approval in writing']],
  ]],
  ['Development', 14, [
    ['Build the pages', ['All pages built', 'Works on mobile', 'Forms send to the right email']],
    ['Test before launch', ['All links open', 'Page speed checked', 'Checked in Chrome and on a phone']],
  ]],
  ['Go live', 2, [['Launch the website', ['Domain pointed', 'SSL working', 'Backup taken', 'Login details handed to the client']]]],
]

const APP = [
  ['Requirement', 7, [['Write down what the app must do', ['Screens listed', 'Users and their roles listed', 'Client signed off the scope']]]],
  ['Design', 10, [['Design the screens', ['Wireframes', 'Final design', 'Client approval']]]],
  ['Development', 30, [
    ['Build the backend', ['Database', 'APIs', 'Sign-in']],
    ['Build the app screens', ['All screens built', 'Connected to the APIs']],
  ]],
  ['Testing', 7, [['Test the app', ['Every screen tried on a phone', 'Bugs fixed', 'Client tried it']]]],
  ['Launch', 5, [['Publish the app', ['Store listing and screenshots', 'Submitted to the store', 'Handover to the client']]]],
]

// A checklist's "Stage: step" lines, as one milestone and task per stage.
function fromChecklist(name, days) {
  const stages = new Map()
  for (const line of STARTER_CHECKLISTS.find((c) => c.name === name).items) {
    const [stage, ...rest] = line.split(': ')
    stages.set(stage, [...(stages.get(stage) ?? []), rest.join(': ')])
  }
  return [...stages].map(([stage, steps]) => [stage, days, [[`${name}: ${stage.toLowerCase()}`, steps]]])
}

function structure(milestones) {
  let start = 0
  return {
    schema_version: 2,
    milestones: milestones.map(([name, days, tasks]) => {
      const from = start
      start += days
      return {
        name,
        start_offset_days: from,
        duration_days: days,
        stages: [{
          name: 'Work',
          tasks: tasks.map(([title, steps]) => ({
            title,
            start_offset_days: 0,
            duration_days: days,
            checklist: steps.map((text) => ({ text })),
          })),
        }],
      }
    }),
  }
}

export const STARTER_TEMPLATES = [
  { id: 'website', name: 'Website', structure: structure(WEBSITE) },
  { id: 'seo', name: 'Local SEO', structure: structure(fromChecklist('Local SEO', 10)) },
  { id: 'social', name: 'Social media', structure: structure(fromChecklist('SMM', 10)) },
  { id: 'app', name: 'Mobile app', structure: structure(APP) },
]

export const starterTemplate = (id) => STARTER_TEMPLATES.find((t) => t.id === id) ?? null
