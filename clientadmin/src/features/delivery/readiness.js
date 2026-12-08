// Is a project ready to be worked on? The flow's steps, each saying what is there and what is
// missing (no React, tested in tests/readiness.test.mjs). state: done | missing | later | skipped.

// The templates the set-up page offers for a project of this kind; its own team's come first.
export const usableTemplates = (templates, typeCode, unitId) =>
  templates
    .filter((t) => t.status === 'active' && t.published_version_no && t.work_unit_type_code === typeCode)
    .sort((a, b) => Number(Boolean(a.owning_unit && a.owning_unit.id !== unitId)) - Number(Boolean(b.owning_unit && b.owning_unit.id !== unitId)))

const OPEN = (task) => !['done', 'cancelled'].includes(task.status)
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

export function readiness({ installed, templates, tasks }) {
  const open = tasks.filter(OPEN)
  const bare = open.filter((t) => !t.checklist?.length)
  const unowned = open.filter((t) => !t.assignee)
  // Tasks added by hand: the work has started without a template, so nothing waits on one.
  const byHand = !installed && tasks.length > 0

  const names = templates.slice(0, 3).map((t) => t.name).join(', ') + (templates.length > 3 ? ` and ${templates.length - 3} more` : '')
  const template = installed
    ? { state: 'done', text: 'The plan came from a template.' }
    : byHand
      ? { state: 'skipped', text: 'No template: the tasks were added by hand.' }
      : templates.length > 0
        ? { state: 'missing', text: `Not chosen yet. Ready to use: ${names}.`, action: 'choose' }
        : { state: 'missing', text: 'There is no template for this kind of project yet, so there is nothing to choose.', action: 'makeTemplate' }

  const setUp = installed
    ? { state: 'done', text: 'People and dates are set.' }
    : byHand
      ? { state: 'skipped', text: 'Not needed for tasks added by hand.' }
      : { state: 'later', text: 'Comes with choosing the template: who does each task, and when.' }

  const checklist = open.length === 0
    ? { state: 'later', text: tasks.length ? 'No open tasks.' : 'No tasks yet.' }
    : bare.length === 0
      ? { state: 'done', text: 'Every open task has its checklist.' }
      : { state: 'missing', text: `${bare.length} of ${count(open.length, 'open task')} have no checklist.`, tasks: bare, action: 'fixTemplate' }

  const people = open.length === 0
    ? { state: 'later', text: tasks.length ? 'No open tasks.' : 'No tasks yet.' }
    : unowned.length === 0
      ? { state: 'done', text: 'Every open task has someone doing it.' }
      : { state: 'missing', text: `${count(unowned.length, 'task')} with nobody doing ${unowned.length === 1 ? 'it' : 'them'}.`, tasks: unowned }

  return [
    { key: 'template', label: 'Project template', ...template },
    { key: 'setUp', label: 'Set up', ...setUp },
    { key: 'checklist', label: 'Checklists', ...checklist },
    { key: 'people', label: 'Who does what', ...people },
  ]
}
