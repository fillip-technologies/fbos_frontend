import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  DEFAULT_REPORT_SECTIONS, canReportOn, dayLog, groupWork, longDate, minutesText, parseReportSections, periodFromParams, periodKey,
  personWeek, pickDay, presetOf, reportDueWeek, reportPeriod, shiftWeek, summaryLines, teamWeek, thisMonthRange,
  weekFromParam, weekLabel, weekOf, weekdayName, workOf,
} from '../src/features/delivery/workReport.js'

const at = (day, time = '10:00') => new Date(`${day}T${time}:00`).toISOString()
const task = (id, extra = {}) => ({ id, code: `T-${id}`, title: id, status: 'open', review_round: 0, attributes: {}, ...extra })

describe('weeks run Monday to Friday', () => {
  it('puts every day of the week in the same week', () => {
    const fromMonday = weekOf(new Date(2026, 11, 14))
    assert.deepEqual(fromMonday, weekOf(new Date(2026, 11, 20)))
    assert.equal(fromMonday.from, '2026-12-14')
    assert.equal(fromMonday.to, '2026-12-20')
    assert.equal(fromMonday.days.length, 7)
    assert.equal(weekOf(new Date(2026, 11, 21)).from, '2026-12-21')
  })

  it('moves by whole weeks and reads the address', () => {
    const week = weekOf(new Date(2026, 11, 21))
    assert.equal(shiftWeek(week, -1).from, '2026-12-14')
    assert.equal(shiftWeek(week, 2).to, '2027-01-10')
    assert.equal(weekFromParam('2026-12-18').from, '2026-12-14')
    assert.equal(weekFromParam('2026-02-31', new Date(2026, 11, 21)).from, '2026-12-21')
    assert.equal(weekFromParam(null, new Date(2026, 11, 21)).from, '2026-12-21')
  })

  it('names the working week across months and years', () => {
    assert.equal(weekLabel(weekOf(new Date(2026, 11, 21))), '21–25 Dec 2026')
    assert.equal(weekLabel(weekOf(new Date(2026, 11, 3))), '30 Nov – 4 Dec 2026')
    assert.equal(weekLabel(weekOf(new Date(2026, 11, 28))), '28 Dec 2026 – 1 Jan 2027')
    assert.equal(longDate('2026-12-14'), '14 December 2026')
    assert.equal(weekdayName('2026-12-14'), 'Monday')
  })

  it('asks for the report on Friday, and again on Saturday', () => {
    assert.equal(reportDueWeek(new Date(2026, 11, 25)).from, '2026-12-21')
    assert.equal(reportDueWeek(new Date(2026, 11, 26)).from, '2026-12-21')
    assert.equal(reportDueWeek(new Date(2026, 11, 24)), null)
  })
})

describe('the period a report covers', () => {
  const now = new Date(2026, 11, 30, 15, 0) // a Wednesday
  const ends = (params, at = now) => {
    const p = periodFromParams(params, at)
    return [p.from, p.to, p.kind]
  }

  it("is this week's Monday to today unless days are picked", () => {
    assert.deepEqual(ends({}), ['2026-12-28', '2026-12-30', 'current'])
    assert.deepEqual(ends({ week: '2026-12-29' }), ['2026-12-28', '2026-12-30', 'current'])
    assert.deepEqual(ends({}, new Date(2026, 11, 28)), ['2026-12-28', '2026-12-28', 'current'])
    assert.deepEqual(ends({}, new Date(2027, 0, 3)), ['2026-12-28', '2027-01-03', 'current'])
    assert.deepEqual(ends({ from: '2026-12-28', to: '2026-12-30' }), ['2026-12-28', '2026-12-30', 'current'])
    assert.equal(reportPeriod(periodFromParams({}, now)), '28 December 2026 – 30 December 2026')
  })

  it('takes picked days and whole past weeks', () => {
    assert.deepEqual(ends({ from: '2026-11-10', to: '2026-12-05' }), ['2026-11-10', '2026-12-05', 'custom'])
    assert.equal(periodFromParams({ from: '2026-11-10', to: '2026-12-05' }, now).days.length, 26)
    assert.deepEqual(ends({ week: '2026-12-16' }), ['2026-12-14', '2026-12-20', 'week'])
    assert.equal(reportPeriod(periodFromParams({ week: '2026-12-16' }, now)), '14 December 2026 – 18 December 2026')
    assert.equal(reportPeriod(periodFromParams({ from: '2026-12-19', to: '2026-12-19' }, now)), '19 December 2026')
  })

  it('puts odd addresses right: one day, swapped, future, not a day, over a year', () => {
    assert.deepEqual(ends({ from: '2026-12-16' }), ['2026-12-16', '2026-12-30', 'custom'])
    assert.deepEqual(ends({ to: '2026-12-16' }), ['2026-12-14', '2026-12-16', 'custom'])
    assert.deepEqual(ends({ from: '2026-12-16', to: '2026-12-10' }), ['2026-12-10', '2026-12-16', 'custom'])
    assert.deepEqual(ends({ from: '2027-05-01', to: 'x' }), ['2026-12-28', '2026-12-30', 'current'])
    assert.equal(periodFromParams({ from: '2001-01-01', to: '2026-12-30' }, now).days.length, 366)
    assert.equal(canReportOn('0002-12-01', now), false)
    assert.equal(canReportOn('2026-02-31', now), false)
    assert.equal(canReportOn('2026-12-31', now), false)
  })

  it('moves the other day only when it must', () => {
    const period = { from: '2026-12-14', to: '2026-12-18' }
    assert.deepEqual(pickDay(period, 'from', '2026-12-01'), { from: '2026-12-01', to: '2026-12-18' })
    assert.deepEqual(pickDay(period, 'from', '2026-12-22'), { from: '2026-12-22', to: '2026-12-22' })
    assert.deepEqual(pickDay(period, 'to', '2026-12-10'), { from: '2026-12-10', to: '2026-12-10' })
    assert.deepEqual(pickDay(period, 'from', '2024-01-01'), { from: '2024-01-01', to: '2024-12-31' })
  })

  it("keeps a week's notes together as the week goes on", () => {
    assert.equal(periodKey(periodFromParams({}, now)), '2026-12-28')
    assert.equal(periodKey(periodFromParams({ week: '2026-12-16' }, now)), '2026-12-14')
    assert.equal(periodKey({ from: '2026-12-15', to: '2026-12-18' }), '2026-12-15_2026-12-18')
    assert.equal(periodKey({ from: '2026-12-14', to: '2026-12-22' }), '2026-12-14_2026-12-22')
  })

  it('leaves empty days out of a long period, and plans from the week it ends in', () => {
    const long = periodFromParams({ from: '2026-11-02', to: '2026-12-02' }, now)
    const done = task('sun', { status: 'done', completed_at: at('2026-11-15') })
    assert.deepEqual(dayLog([done], [], long).map((d) => d.day), ['2026-11-15'])
    const midweek = periodFromParams({}, now)
    const report = personWeek([task('fri', { due_at: at('2027-01-01') }), task('next', { due_at: at('2027-01-06') })], [], midweek, now)
    assert.deepEqual(report.pending.map((t) => t.id), ['fri'])
    assert.deepEqual(report.plan.map((t) => t.id), ['next'])
  })
})

describe('the day-by-day log', () => {
  const week = weekOf(new Date(2026, 11, 14))

  it('lists finished work on its day and open work on the last day it was worked on', () => {
    const tasks = [
      task('done-mon', { status: 'done', completed_at: at('2026-12-14', '16:00') }),
      task('done-mon-early', { status: 'done', completed_at: at('2026-12-14', '09:00') }),
      task('open', { status: 'in_progress' }),
      task('idle', { status: 'in_progress' }),
      task('cancelled', { status: 'cancelled', completed_at: at('2026-12-15') }),
      task('old', { status: 'done', completed_at: at('2026-12-11') }),
    ]
    const entries = [
      { task_id: 'open', work_date: '2026-12-15', minutes: 60 },
      { task_id: 'open', work_date: '2026-12-17', minutes: 30 },
      { task_id: 'done-mon', work_date: '2026-12-14', minutes: 30 },
    ]
    const days = dayLog(tasks, entries, week)
    assert.deepEqual(days.map((d) => d.day), ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'])
    assert.deepEqual(days[0].items.map((i) => i.task.id), ['done-mon-early', 'done-mon'])
    assert.deepEqual(days[3].items.map((i) => [i.task.id, i.finished]), [['open', false]])
    assert.equal(days[1].items.length, 0)
    assert.equal(reportPeriod(week, days), '14 December 2026 – 18 December 2026')
  })

  it('adds a Saturday only when work was done on it', () => {
    const days = dayLog([task('sat', { status: 'done', completed_at: at('2026-12-19') })], [], week)
    assert.equal(days.length, 6)
    assert.equal(reportPeriod(week, days), '14 December 2026 – 19 December 2026')
  })

  it('groups a day by project, customer or lead, other work, then meetings', () => {
    const items = [
      task('meet', { task_type: { code: 'meeting' }, work_unit_id: 'p1' }),
      task('loose'),
      task('p1-a', { work_unit_id: 'p1' }),
      task('lead', { subject: { type: 'revenue.lead', id: 'l1', label: 'Rajgir Safari' } }),
      task('p1-b', { subject: { type: 'work.work_unit', id: 'p1' } }),
      task('review', { subject: { type: 'delivery.task', id: 't9', label: 'T-9' } }),
    ].map((t) => ({ task: t, finished: true }))
    const groups = groupWork(items)
    assert.deepEqual(groups.map((g) => g.work.key), ['project:p1', 'subject:revenue.lead:l1', 'other', 'meetings'])
    assert.deepEqual(groups[0].items.map((i) => i.task.id), ['p1-a', 'p1-b'])
    assert.deepEqual(groups[2].items.map((i) => i.task.id), ['loose', 'review'])
    assert.equal(workOf(items[3].task).label, 'Rajgir Safari')
  })
})

describe("a person's week", () => {
  const week = weekOf(new Date(2026, 11, 21))
  const now = new Date(2026, 11, 25, 17, 0)

  it('lists finished work by the day it was finished, and late finishes', () => {
    const tasks = [
      task('a', { status: 'done', completed_at: at('2026-12-21', '16:30'), due_at: at('2026-12-22') }),
      task('b', { status: 'done', completed_at: at('2026-12-23'), due_at: at('2026-12-22') }),
      task('c', { status: 'done', completed_at: at('2026-12-18') }), // the week before
      task('d', { status: 'cancelled', completed_at: at('2026-12-21') }),
      task('r', { status: 'done', completed_at: at('2026-12-24'), attributes: { automatic_event: 'delivery.task.review' } }),
    ]
    const report = personWeek(tasks, [], week, now)
    assert.equal(report.finished, 3)
    assert.equal(report.finishedLate, 1)
    assert.equal(report.reviews, 1)
    assert.deepEqual(report.completed.find((g) => g.day === '2026-12-21').tasks.map((t) => t.id), ['a'])
    assert.equal(report.finishedByDay['2026-12-23'], 1)
  })

  it('splits open work once: pending, next week, later', () => {
    const tasks = [
      task('late', { due_at: at('2026-12-20') }),
      task('started', { status: 'in_progress', due_at: at('2027-01-20') }),
      task('this-week', { due_at: at('2026-12-25', '23:00') }),
      task('worked', { due_at: at('2027-02-01') }),
      task('next', { due_at: at('2026-12-30') }),
      task('far', { due_at: at('2027-03-01') }),
      task('undated'),
    ]
    const entries = [{ task_id: 'worked', work_date: '2026-12-22', minutes: 30 }]
    const report = personWeek(tasks, entries, week, now)
    assert.deepEqual(report.pending.map((t) => t.id), ['late', 'this-week', 'started', 'worked'])
    assert.equal(report.lateNow, 1)
    assert.deepEqual(report.plan.map((t) => t.id), ['next'])
    assert.equal(report.later, 2)
  })

  it('adds up the time logged by day and by project', () => {
    const tasks = [task('p', { work_unit_id: 'proj-1' }), task('q')]
    const entries = [
      { task_id: 'p', work_date: '2026-12-21', minutes: 90 },
      { task_id: 'p', work_date: '2026-12-22', minutes: 30 },
      { task_id: 'q', work_date: '2026-12-22', minutes: 45 },
      { task_id: 'gone', work_date: '2026-12-23', minutes: 15 },
      { task_id: 'p', work_date: '2026-12-18', minutes: 600 }, // the week before
    ]
    const report = personWeek(tasks, entries, week, now)
    assert.equal(report.minutes, 180)
    assert.equal(report.minutesByDay['2026-12-22'], 75)
    assert.deepEqual(report.byProject, [{ id: 'proj-1', minutes: 120 }, { id: null, minutes: 45 }, { id: 'other', minutes: 15 }])
    assert.equal(personWeek(tasks, null, week, now).minutes, null)
  })

  it('says what happened in plain words', () => {
    const tasks = [
      task('a', { status: 'done', completed_at: at('2026-12-21'), due_at: at('2026-12-20') }),
      task('late', { due_at: at('2026-12-20') }),
      task('next', { due_at: at('2026-12-30') }),
    ]
    const report = personWeek(tasks, [{ task_id: 'a', work_date: '2026-12-21', minutes: 150 }], week, now)
    assert.deepEqual(summaryLines(report), [
      'Finished 1 task (1 after the due time) and logged 2 h 30 m.',
      '1 task pending, 1 of them late.',
      '1 task planned for next week.',
    ])
    assert.deepEqual(summaryLines(personWeek([], [], week, now)), ['Nothing finished this week, with no time logged.', 'Nothing pending.'])
    assert.equal(minutesText(45), '45 m')
    assert.equal(minutesText(360), '6 h')
  })
})

describe("a team's week", () => {
  it('gives each member a row, counts the queue and adds up', () => {
    const week = weekOf(new Date(2026, 11, 21))
    const now = new Date(2026, 11, 25, 17, 0)
    const tasks = [
      task('a', { status: 'done', completed_at: at('2026-12-21'), assignee: { id: 'u1' } }),
      task('b', { due_at: at('2026-12-20'), assignee: { id: 'u2' } }),
      task('c', { due_at: at('2026-12-24') }),
    ]
    const team = teamWeek(tasks, ['u1', 'u3'], new Map([['u1', 120]]), week, now)
    assert.deepEqual(team.rows.map((r) => r.userId), ['u1', 'u3', 'u2'])
    assert.equal(team.queue, 1)
    assert.equal(team.totals.finished, 1)
    assert.equal(team.totals.lateNow, 1)
    assert.equal(team.totals.minutes, 120)
    assert.equal(team.rows.find((r) => r.userId === 'u3').minutes, 0)
    assert.equal(teamWeek(tasks, [], null, week, now).totals.minutes, null)
  })
})

describe('presets and section preferences', () => {
  it('classifies periods in priority order: this_week, last_week, this_month, custom', () => {
    const wed = new Date(2026, 11, 30, 12, 0)
    assert.equal(presetOf(periodFromParams({}, wed), wed), 'this_week')
    assert.equal(presetOf(periodFromParams({ week: '2026-12-22' }, wed), wed), 'last_week')
    assert.equal(presetOf(thisMonthRange(wed), wed), 'this_month')
    assert.equal(presetOf({ from: '2026-12-10', to: '2026-12-20' }, wed), 'custom')
    assert.equal(presetOf(null, wed), 'custom')

    // When the 1st of the month is this week's Monday (e.g. 2026-06-01), this_week wins over this_month.
    const jun3 = new Date(2026, 5, 3, 10, 0)
    assert.deepEqual(thisMonthRange(jun3), { from: '2026-06-01', to: '2026-06-03' })
    assert.equal(presetOf(thisMonthRange(jun3), jun3), 'this_week')
  })

  it('guards section toggles against missing or corrupt stored values', () => {
    assert.deepEqual(parseReportSections(null), DEFAULT_REPORT_SECTIONS)
    assert.deepEqual(parseReportSections('{not json'), DEFAULT_REPORT_SECTIONS)
    assert.deepEqual(parseReportSections('[]'), DEFAULT_REPORT_SECTIONS)
    assert.deepEqual(parseReportSections('"str"'), DEFAULT_REPORT_SECTIONS)
    assert.deepEqual(parseReportSections('{"time":false,"pending":"yes"}'), {
      time: false,
      pending: true,
      plan: true,
    })
    assert.deepEqual(parseReportSections({ time: false, pending: false, plan: true }), {
      time: false,
      pending: false,
      plan: true,
    })
  })
})
