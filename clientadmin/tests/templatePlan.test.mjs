// Project template plans: editor rows to the API's structure and back, keys, problems, dates.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  addDays,
  keyFrom,
  newMilestone,
  newTask,
  planCounts,
  planProblems,
  planRows,
  planStructure,
  withKeys,
  withoutTask,
} from '../src/features/delivery/templatePlan.js'

const PERSON = '11111111-1111-1111-1111-111111111111'
const SAVED = {
  schema_version: 2,
  milestones: [
    {
      key: 'discovery', name: 'Discovery', start_offset_days: 0, duration_days: 10, weight: 20, is_billing: false, requires_client_acceptance: true,
      stages: [
        { key: 'todo', name: 'To do', wip_limit: 5, tasks: [
          { key: 'brief', title: 'Write the brief', task_type_code: 'task', priority: 'p2', start_offset_days: 0, duration_days: 3,
            estimate_minutes: 90, checklist: [{ text: 'Agree scope' }], default_assignee: { kind: 'team_head' }, depends_on: [] },
          { key: 'research', title: 'Research', task_type_code: 'task', priority: 'p3', start_offset_days: 3, duration_days: 5,
            default_assignee: { kind: 'person', user_id: PERSON }, reviewer_user_id: PERSON, depends_on: ['brief'] },
        ] },
        { key: 'done', name: 'Done', tasks: [] },
      ],
    },
  ],
}

describe('plan rows', () => {
  it('round-trips a saved plan', () => {
    const rows = withKeys(planRows(SAVED))
    const back = planStructure(rows)
    assert.deepStrictEqual(back.milestones[0].stages[0].tasks[0], {
      key: 'brief', title: 'Write the brief', task_type_code: 'task', checklist: [{ text: 'Agree scope' }], priority: 'p2',
      start_offset_days: 0, duration_days: 3, estimate_minutes: 90, default_assignee: { kind: 'team_head' }, depends_on: [],
    })
    const research = back.milestones[0].stages[0].tasks[1]
    assert.deepStrictEqual(research.default_assignee, { kind: 'person', user_id: PERSON })
    assert.strictEqual(research.reviewer_user_id, PERSON)
    assert.deepStrictEqual(research.depends_on, ['brief'])
    assert.strictEqual(back.milestones[0].stages[0].wip_limit, 5)
    assert.strictEqual(back.milestones[0].weight, 20)
    assert.strictEqual(rows[0].stages[0].tasks[0].hours, '1.5')
  })

  it('starts empty from an old-shape version', () => {
    assert.deepStrictEqual(planRows({ phases: [{ name: 'Build' }] }), [])
    assert.strictEqual(planCounts({ phases: [] }), null)
    assert.deepStrictEqual(planCounts(SAVED), { milestones: 1, stages: 2, tasks: 2 })
  })

  it('gives new rows unique keys from their names, and keeps old keys', () => {
    const rows = planRows(SAVED)
    const task = { ...newTask(), title: 'Write the brief' }
    rows[0].stages[1].tasks.push(task)
    const keyed = withKeys(rows)
    assert.strictEqual(keyed[0].stages[1].tasks[0].key, 'write-the-brief')
    assert.strictEqual(keyed[0].stages[0].tasks[0].key, 'brief')
    assert.strictEqual(keyFrom('Done', new Set(['done'])), 'done-2')
    assert.strictEqual(keyFrom('', new Set()), 'item')
  })

  it('removing a task drops it from tasks that waited for it', () => {
    const rows = withKeys(planRows(SAVED))
    const brief = rows[0].stages[0].tasks[0]
    const after = withoutTask(rows, brief.id)
    assert.deepStrictEqual(after[0].stages[0].tasks.map((t) => [t.key, t.dependsOn]), [['research', []]])
  })
})

describe('plan problems', () => {
  it('asks for a milestone, names and whole days', () => {
    assert.deepStrictEqual(planProblems([]), ['Add at least one milestone.'])
    const m = withKeys([{ ...newMilestone(), name: '', days: '0' }])
    const problems = planProblems(m)
    assert.ok(problems.includes('Every milestone needs a name.'))
    assert.ok(problems.includes('A milestone lasts at least one day.'))
    assert.deepStrictEqual(planProblems(withKeys(planRows(SAVED))), [])
  })

  it('wants the person for a task given to a person', () => {
    const rows = withKeys(planRows(SAVED))
    rows[0].stages[0].tasks[1].person = ''
    assert.ok(planProblems(rows).includes('Choose the person for every task given to a person.'))
  })
})

describe('dates', () => {
  it('adds days in UTC', () => {
    assert.strictEqual(addDays('2026-02-27', 3), '2026-03-02')
    assert.strictEqual(addDays('2026-12-31', 1), '2027-01-01')
  })
})
