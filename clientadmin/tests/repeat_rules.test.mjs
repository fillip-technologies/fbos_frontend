import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildClientSummary,
  buildRepeatPayload,
  defaultRepeatConfig,
  needsShortMonthChoice,
  parseRepeatConfig,
} from '../src/features/delivery/repeatRules.js'

describe('repeatRules W2 schedule patterns', () => {
  it('builds weekly single, multi-day, and every N weeks rules', () => {
    const mon = buildRepeatPayload(defaultRepeatConfig({ kind: 'weekly', weekdays: ['MO'], timeOfDay: '09:00' }))
    assert.equal(mon.rrule, 'FREQ=WEEKLY;BYDAY=MO;BYHOUR=9;BYMINUTE=0;BYSECOND=0')

    const mwf2 = buildRepeatPayload(defaultRepeatConfig({ kind: 'weekly', interval: 2, weekdays: ['MO', 'WE', 'FR'], timeOfDay: '10:30' }))
    assert.equal(mwf2.rrule, 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR;BYHOUR=10;BYMINUTE=30;BYSECOND=0')
  })

  it('builds monthly multi-date and safely handles 29/30/31 clamp vs skip', () => {
    const d520 = buildRepeatPayload(defaultRepeatConfig({ kind: 'monthly_date', monthDays: [5, 20] }))
    assert.equal(d520.rrule, 'FREQ=MONTHLY;BYMONTHDAY=5,20;BYHOUR=9;BYMINUTE=0;BYSECOND=0')
    assert.equal(d520.skip_short_months, false)

    const clamp30Cfg = defaultRepeatConfig({ kind: 'monthly_date', monthDays: [30], shortMonthMode: 'clamp_last' })
    assert.equal(needsShortMonthChoice(clamp30Cfg), true)
    const clamp30 = buildRepeatPayload(clamp30Cfg)
    assert.equal(clamp30.rrule, 'FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1;BYHOUR=9;BYMINUTE=0;BYSECOND=0')
    assert.equal(clamp30.skip_short_months, false)
    assert.match(buildClientSummary(clamp30Cfg), /30th \(or last day\)/)

    const skip31 = buildRepeatPayload(defaultRepeatConfig({ kind: 'monthly_date', monthDays: [31], shortMonthMode: 'skip' }))
    assert.equal(skip31.rrule, 'FREQ=MONTHLY;BYMONTHDAY=31;BYHOUR=9;BYMINUTE=0;BYSECOND=0')
    assert.equal(skip31.skip_short_months, true)

    const lastDay = buildRepeatPayload(defaultRepeatConfig({ kind: 'monthly_date', lastDayOfMonth: true }))
    assert.equal(lastDay.rrule, 'FREQ=MONTHLY;BYMONTHDAY=-1;BYHOUR=9;BYMINUTE=0;BYSECOND=0')
  })

  it('builds ordinal weekdays, last working day, quarterly, half-yearly, yearly, custom dates, ends, and round-trips parseRepeatConfig', () => {
    const sat24 = buildRepeatPayload(defaultRepeatConfig({
      kind: 'monthly_weekday',
      ordinalWeekdays: [{ pos: 2, day: 'SA' }, { pos: 4, day: 'SA' }],
    }))
    assert.equal(sat24.rrule, 'FREQ=MONTHLY;BYDAY=2SA,4SA;BYHOUR=9;BYMINUTE=0;BYSECOND=0')

    const lastWork = buildRepeatPayload(defaultRepeatConfig({
      kind: 'monthly_working_day',
      workingDayTarget: 'last_working',
      onNonWorkingDay: 'move_previous',
    }))
    assert.equal(lastWork.rrule, 'FREQ=MONTHLY;BYMONTHDAY=-1;BYHOUR=9;BYMINUTE=0;BYSECOND=0')
    assert.equal(lastWork.on_non_working_day, 'move_previous')

    const q = buildRepeatPayload(defaultRepeatConfig({ kind: 'quarterly', monthDays: [1] }))
    assert.equal(q.rrule, 'FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=1;BYHOUR=9;BYMINUTE=0;BYSECOND=0')

    const y = buildRepeatPayload(defaultRepeatConfig({ kind: 'yearly', yearMonth: 3, yearDay: 31, endsType: 'count', count: 5, mode: 'after_done' }))
    assert.equal(y.rrule, 'FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=31;BYHOUR=9;BYMINUTE=0;BYSECOND=0;COUNT=5')
    assert.equal(y.mode, 'after_done')

    const custom = buildRepeatPayload(defaultRepeatConfig({
      kind: 'custom_dates',
      customDates: ['2026-11-05', '2026-10-15'],
      onNonWorkingDay: 'keep',
    }))
    assert.equal(custom.rrule, null)
    assert.equal(custom.rdates.length, 2)
    assert.equal(custom.on_non_working_day, 'keep')

    const parsed = parseRepeatConfig({
      rrule: 'FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1;BYHOUR=10;BYMINUTE=15;BYSECOND=0;COUNT=4',
      timezone: 'Asia/Kolkata',
      on_non_working_day: 'move_next',
      mode: 'after_done',
    })
    assert.equal(parsed.kind, 'monthly_date')
    assert.deepEqual(parsed.monthDays, [30])
    assert.equal(parsed.shortMonthMode, 'clamp_last')
    assert.equal(parsed.timeOfDay, '10:15')
    assert.equal(parsed.endsType, 'count')
    assert.equal(parsed.count, 4)
    assert.equal(parsed.mode, 'after_done')
  })
})
