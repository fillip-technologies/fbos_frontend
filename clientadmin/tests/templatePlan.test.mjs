// Project template plans: editor rows to the API's structure and back, keys, problems, dates.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  addDays,
  daysBetween,
  installBody,
  installProblems,
  installRows,
  shiftMilestone,
  tasksByStage,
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

  it('starts a new milestone with one stage to name', () => {
    const [m] = withKeys([{ ...newMilestone(), name: 'Design' }])
    assert.strictEqual(m.stages.length, 1)
    assert.deepStrictEqual(m.stages[0].tasks, [])
    assert.ok(planProblems([m]).includes('Every stage needs a name.'))
    m.stages[0].name = 'Wireframe'
    assert.deepStrictEqual(planProblems([m]), [])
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

const PREVIEW = {
  template_code: 'SITE', template_version_no: 1,
  milestones: [{
    key: 'discovery', name: 'Discovery', planned_start: '2026-03-02', planned_date: '2026-03-12',
    stages: [{ key: 'todo', name: 'To do' }],
    tasks: [
      { key: 'brief', title: 'Brief', stage_key: 'todo', priority: 'p2', start_at: '2026-03-02T00:00:00Z', due_at: '2026-03-05T00:00:00Z',
        estimate_minutes: 90, assignee: { id: PERSON }, assignee_rule: 'team_head', reviewer: null, depends_on: [] },
      { key: 'extra', title: 'Extra', stage_key: 'todo', priority: 'p3', start_at: '2026-03-03T00:00:00Z', due_at: '2026-03-04T00:00:00Z',
        assignee: null, assignee_rule: 'none', reviewer: null, depends_on: ['brief'] },
    ],
  }],
}

describe('install screen', () => {
  it('groups a milestone\'s tasks under its stages, in order', () => {
    const stages = [{ key: 'wire', name: 'Wireframe' }, { key: 'ui', name: 'UI design' }, { key: 'empty', name: 'Empty' }]
    const tasks = [
      { key: 'home-ui', stageKey: 'ui', stage: 'UI design' },
      { key: 'sketch', stageKey: 'wire', stage: 'Wireframe' },
      { key: 'stray', stageKey: 'gone', stage: 'gone' },
    ]
    assert.deepStrictEqual(
      tasksByStage(stages, tasks).map((g) => [g.name, g.tasks.map((t) => t.key)]),
      [['Wireframe', ['sketch']], ['UI design', ['home-ui']], ['Empty', []], ['gone', ['stray']]]
    )
  })

  it('reads a preview and sends what the head set', () => {
    const rows = installRows(PREVIEW)
    assert.deepStrictEqual(rows[0].tasks[0], {
      key: 'brief', title: 'Brief', stage: 'To do', stageKey: 'todo', include: true, assignee: PERSON, rule: 'team_head', reviewer: '',
      start: '2026-03-02', due: '2026-03-05', hours: '1.5', priority: 'p2', dependsOn: [],
      templateRepeat: null, repeat: null, repeatSummary: '', nextDates: [], repeatEndsAt: null,
    })
    rows[0].tasks[1].include = false
    const body = installBody('SITE', 1, rows)
    assert.deepStrictEqual(body.milestones, [{ key: 'discovery', planned_start: '2026-03-02', planned_date: '2026-03-12' }])
    assert.deepStrictEqual(body.tasks, [
      { key: 'brief', assignee_user_id: PERSON, reviewer_user_id: null, start_at: '2026-03-02T00:00:00Z', due_at: '2026-03-05T00:00:00Z',
        estimate_minutes: 90, priority: 'p2' },
      { key: 'extra', skip: true },
    ])
  })

  it('moves a milestone with its tasks', () => {
    const [moved] = installRows(PREVIEW).map((m) => shiftMilestone(m, '2026-03-09'))
    assert.deepStrictEqual([moved.start, moved.due], ['2026-03-09', '2026-03-19'])
    assert.deepStrictEqual([moved.tasks[0].start, moved.tasks[0].due], ['2026-03-09', '2026-03-12'])
    assert.strictEqual(daysBetween('2026-03-02', '2026-03-09'), 7)
  })

  it('says what stops the install', () => {
    const rows = installRows(PREVIEW)
    rows[0].due = '2026-03-01'
    rows[0].tasks[0].due = '2026-03-01'
    assert.deepStrictEqual(installProblems(rows), ['“Discovery” is due before it starts.', '“Brief” is due before it starts.'])
    rows[0].tasks[0].include = false
    assert.deepStrictEqual(installProblems(rows), ['“Discovery” is due before it starts.'])
  })
})
