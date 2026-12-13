import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  buildRrule,
  codeFromTitle,
  describeRepeat,
  emptyRow,
  parseRrule,
  recurringWorkPayload,
  rowsFromRecurringWork,
  rowsProblem,
} from '../src/features/sales/recurringWork.js'

const UNIT = '7f1d6a9e-0000-4000-8000-000000000001'

describe('offering recurring work: codes', () => {
  it('makes a code from the title', () => {
    assert.equal(codeFromTitle('Monthly Social Posts!'), 'monthly-social-posts')
    assert.equal(codeFromTitle('  -- SEO / audit  '), 'seo--audit')
    assert.equal(codeFromTitle('???'), 'item')
    assert.match(codeFromTitle('x'.repeat(80)), /^x{60}$/)
  })

  it('keeps codes unique with -2, -3', () => {
    assert.equal(codeFromTitle('Report', ['report']), 'report-2')
    assert.equal(codeFromTitle('Report', ['report', 'report-2']), 'report-3')
    const long = 'y'.repeat(60)
    assert.equal(codeFromTitle(long, [long]).length, 60)
    assert.ok(codeFromTitle(long, [long]).endsWith('-2'))
  })

  it('gives every code the backend pattern', () => {
    for (const title of ['Été posts', '_hidden', 'A b c', '123 go']) {
      assert.match(codeFromTitle(title), /^[a-z0-9][a-z0-9_-]{0,59}$/)
    }
  })
})

describe('offering recurring work: repeat rules', () => {
  it('builds plain RRULEs only', () => {
    assert.equal(buildRrule({ kind: 'daily' }), 'FREQ=DAILY;BYHOUR=0;BYMINUTE=0;BYSECOND=0')
    assert.equal(buildRrule({ kind: 'weekly', weekdays: ['FR', 'MO'] }), 'FREQ=WEEKLY;BYDAY=MO,FR;BYHOUR=0;BYMINUTE=0;BYSECOND=0')
    assert.equal(buildRrule({ kind: 'monthly', monthDay: 1 }), 'FREQ=MONTHLY;BYMONTHDAY=1;BYHOUR=0;BYMINUTE=0;BYSECOND=0')
    assert.equal(buildRrule({ kind: 'monthly', monthDay: 31 }), 'FREQ=MONTHLY;BYMONTHDAY=28;BYHOUR=0;BYMINUTE=0;BYSECOND=0')
    assert.equal(buildRrule({ kind: 'quarterly', monthDay: -1 }), 'FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=-1;BYHOUR=0;BYMINUTE=0;BYSECOND=0')
    assert.equal(buildRrule({ kind: 'yearly', month: 4, monthDay: 1 }), 'FREQ=YEARLY;BYMONTH=4;BYMONTHDAY=1;BYHOUR=0;BYMINUTE=0;BYSECOND=0')
    for (const kind of ['daily', 'weekly', 'monthly', 'quarterly', 'yearly']) {
      assert.ok(buildRrule({ kind }).startsWith('FREQ='))
    }
  })

  it('reads back what it builds, and keeps any other rule as it is', () => {
    for (const repeat of [
      { kind: 'daily' },
      { kind: 'weekly', weekdays: ['TU', 'TH'] },
      { kind: 'monthly', monthDay: -1 },
      { kind: 'quarterly', monthDay: 15 },
      { kind: 'yearly', month: 12, monthDay: 25 },
    ]) {
      assert.equal(buildRrule(parseRrule(buildRrule(repeat))), buildRrule(repeat))
    }
    const other = parseRrule('FREQ=MONTHLY;BYDAY=2SA')
    assert.deepEqual([other.kind, other.raw], ['other', 'FREQ=MONTHLY;BYDAY=2SA'])
    assert.equal(describeRepeat(other), 'FREQ=MONTHLY;BYDAY=2SA')
    assert.equal(describeRepeat({ kind: 'monthly', monthDay: -1 }), 'Every month on the last day')
  })
})

describe('offering recurring work: payload', () => {
  const row = (over) => ({ ...emptyRow(), title: 'Monthly posts', ...over })

  it('is null without rows (it clears the setting)', () => {
    assert.equal(recurringWorkPayload([]), null)
  })

  it('builds the items the backend takes', () => {
    const payload = recurringWorkPayload([
      row({ dueInDays: '3', unitId: UNIT, givenTo: 'unit_head', taskTypeCode: 'design' }),
      row({ repeat: { kind: 'weekly', weekdays: ['MO'] }, givenTo: 'record_owner', templateCode: 'SMM-POST', taskTypeCode: 'design' }),
      row({ title: 'Check' }),
    ])
    assert.deepEqual(payload.items[0], {
      code: 'monthly-posts',
      title: 'Monthly posts',
      rrule: 'FREQ=MONTHLY;BYMONTHDAY=1;BYHOUR=0;BYMINUTE=0;BYSECOND=0',
      due_in_days: 3,
      task_type_code: 'design',
      owning_unit_id: UNIT,
      assignee_rule: { type: 'unit_head', unit_id: UNIT },
    })
    // A template decides the task type.
    assert.deepEqual(
      [payload.items[1].code, payload.items[1].template_code, payload.items[1].task_type_code, payload.items[1].assignee_rule],
      ['monthly-posts-2', 'SMM-POST', undefined, { type: 'record_owner' }]
    )
    assert.deepEqual([payload.items[2].code, payload.items[2].assignee_rule], ['check', null])
  })

  it('keeps saved codes and rules it cannot show', () => {
    const stored = {
      items: [
        {
          code: 'posts',
          title: 'Renamed posts',
          rrule: 'FREQ=MONTHLY;BYDAY=2SA',
          due_in_days: 2,
          assignee_rule: { type: 'position', position_id: UNIT },
        },
      ],
    }
    const rows = rowsFromRecurringWork(stored)
    const again = recurringWorkPayload([...rows, row({ title: 'Posts' })])
    assert.deepEqual(again.items[0], { ...stored.items[0] })
    assert.equal(again.items[1].code, 'posts-2')
  })

  it('finds the first problem', () => {
    assert.equal(rowsProblem([row()]), null)
    assert.match(rowsProblem([row({ title: ' ' })]), /title/)
    assert.match(rowsProblem([row({ dueInDays: '31' })]), /0 to 30/)
    assert.match(rowsProblem([row({ givenTo: 'unit_head' })]), /team/)
    assert.match(rowsProblem(Array.from({ length: 21 }, () => row())), /At most 20/)
  })
})
