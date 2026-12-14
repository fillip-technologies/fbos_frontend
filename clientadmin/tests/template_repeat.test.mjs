// Repeating tasks in project templates (retainer plan 6a): carried through the editor and the install screen.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  installBody,
  installRows,
  planProblems,
  planRows,
  planStructure,
  repeatChanged,
  repeatLabel,
  withKeys,
} from '../src/features/delivery/templatePlan.js'

const MONTHLY = { rrule: 'FREQ=MONTHLY;BYMONTHDAY=1', rdates: [], timezone: 'Asia/Kolkata', due_in_days: 3, until: 'project_end', mode: 'schedule' }
const SAVED = {
  schema_version: 2,
  milestones: [{
    key: 'run', name: 'Run', start_offset_days: 0, duration_days: 30,
    stages: [{ key: 'todo', name: 'To do', tasks: [
      { key: 'post', title: 'Instagram post', repeat: MONTHLY },
      { key: 'kickoff', title: 'Kick-off call' },
    ] }],
  }],
}

describe('repeating template tasks', () => {
  it('keeps a repeat through the editor and leaves one-time tasks without one', () => {
    const rows = planRows(SAVED)
    const [post, kickoff] = rows[0].stages[0].tasks
    assert.deepEqual(post.repeat, MONTHLY)
    assert.equal(kickoff.repeat, null)
    const [postOut, kickoffOut] = planStructure(withKeys(rows)).milestones[0].stages[0].tasks
    assert.deepEqual(postOut.repeat, MONTHLY)
    assert.ok(!('repeat' in kickoffOut))
  })

  it('names how a task repeats', () => {
    assert.equal(repeatLabel(MONTHLY), 'Repeats · monthly')
    assert.equal(repeatLabel({ rrule: 'FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=1' }), 'Repeats · quarterly')
    assert.equal(repeatLabel({ rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO' }), 'Repeats · every 2 weeks')
    assert.equal(repeatLabel({ rrule: null, rdates: ['2027-01-01T09:00:00Z'] }), 'Repeats · on set dates')
    assert.equal(repeatLabel(null), '')
  })

  it('refuses a repeating task that waits, or is waited for', () => {
    const rows = planRows(SAVED)
    const [post, kickoff] = rows[0].stages[0].tasks
    kickoff.dependsOn = ['post']
    assert.ok(planProblems(rows).some((p) => p.includes('can’t wait for a repeating task')))
    kickoff.dependsOn = []
    post.dependsOn = ['kickoff']
    assert.ok(planProblems(rows).some((p) => p.includes('repeats, so it can’t wait')))
  })

  it('sends a repeat only when the head changed it', () => {
    const preview = {
      milestones: [{
        key: 'run', name: 'Run', planned_start: '2026-12-01', planned_date: '2026-12-31', stages: [{ key: 'todo', name: 'To do' }],
        tasks: [
          { key: 'post', title: 'Instagram post', stage_key: 'todo', priority: 'p3', start_at: '2026-12-01T03:30:00Z', due_at: '2026-12-04T03:30:00Z',
            assignee_rule: 'none', depends_on: [], repeat: MONTHLY, repeat_summary: 'Monthly on day 1', next_dates: ['2026-12-01T03:30:00Z'] },
        ],
      }],
    }
    const rows = installRows(preview)
    const [post] = rows[0].tasks
    assert.equal(post.repeatSummary, 'Monthly on day 1')
    assert.equal(repeatChanged(post), false)
    assert.ok(!('repeat' in installBody('SMM', 1, rows).tasks[0]))

    post.repeat = null
    assert.equal(installBody('SMM', 1, rows).tasks[0].repeat, null)
    post.repeat = { ...MONTHLY, due_in_days: 5 }
    assert.equal(installBody('SMM', 1, rows).tasks[0].repeat.due_in_days, 5)
  })
})
