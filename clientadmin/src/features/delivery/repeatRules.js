// Pure recurrence configuration builders, parsers, and plain-English descriptions
// shared by New Task, Task Detail ("Make this repeat") and Repeating Work.

export const WEEKDAY_OPTIONS = [
  ['MO', 'Mon', 'Monday'],
  ['TU', 'Tue', 'Tuesday'],
  ['WE', 'Wed', 'Wednesday'],
  ['TH', 'Thu', 'Thursday'],
  ['FR', 'Fri', 'Friday'],
  ['SA', 'Sat', 'Saturday'],
  ['SU', 'Sun', 'Sunday'],
]

export const MONTH_OPTIONS = [
  [1, 'January'], [2, 'February'], [3, 'March'], [4, 'April'],
  [5, 'May'], [6, 'June'], [7, 'July'], [8, 'August'],
  [9, 'September'], [10, 'October'], [11, 'November'], [12, 'December'],
]

export const ORDINAL_POS_OPTIONS = [
  [1, '1st'],
  [2, '2nd'],
  [3, '3rd'],
  [4, '4th'],
  [-1, 'Last'],
]

export function ordinalDay(n) {
  if (n === -1) return 'last day'
  const endings = ['th', 'st', 'nd', 'rd']
  const rest = n % 100
  return `${n}${endings[(rest - 20) % 10] || endings[rest] || endings[0]}`
}

export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function todayLocalDate() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function defaultRepeatConfig(overrides = {}) {
  return {
    kind: 'weekly', // daily | weekly | monthly_date | monthly_weekday | monthly_working_day | quarterly | half_yearly | yearly | custom_dates
    interval: 1,
    weekdays: ['MO'],
    monthDays: [1],
    lastDayOfMonth: false,
    shortMonthMode: 'clamp_last', // 'clamp_last' | 'skip'
    ordinalWeekdays: [{ pos: 2, day: 'SA' }],
    workingDayTarget: 'last_working', // 'last_working' | 'last_weekday'
    yearMonth: 3,
    yearDay: 31,
    customDates: [], // ['YYYY-MM-DD', ...]
    extraDates: [], // extra custom dates added alongside an rrule
    timeOfDay: '09:00',
    timezone: browserTimeZone(),
    startsOn: todayLocalDate(),
    endsType: 'never', // 'never' | 'date' | 'count'
    endsOn: '',
    count: 10,
    onNonWorkingDay: 'move_next', // 'move_next' | 'move_previous' | 'keep'
    mode: 'schedule', // 'schedule' | 'after_done'
    dueInDays: '',
    ...overrides,
  }
}

function parseTimeParts(timeOfDay) {
  const [hhRaw, mmRaw] = String(timeOfDay || '09:00').split(':')
  const hour = Math.min(23, Math.max(0, Number.parseInt(hhRaw, 10) || 0))
  const minute = Math.min(59, Math.max(0, Number.parseInt(mmRaw, 10) || 0))
  return { hour, minute }
}

function sortedUniqueNums(arr) {
  return [...new Set((arr || []).map((x) => Number(x)).filter((n) => Number.isInteger(n)))].sort((a, b) => a - b)
}

export function needsShortMonthChoice(cfg) {
  if (cfg.kind !== 'monthly_date' || cfg.lastDayOfMonth) return false
  return sortedUniqueNums(cfg.monthDays).some((d) => d >= 29)
}

function buildMonthlyDatePart(cfg) {
  if (cfg.lastDayOfMonth) return { byPart: 'BYMONTHDAY=-1', skipShortMonths: false }
  const days = sortedUniqueNums(cfg.monthDays).filter((d) => d >= 1 && d <= 31)
  if (days.length === 0) return { byPart: 'BYMONTHDAY=1', skipShortMonths: false }
  const hasHighDay = days.some((d) => d >= 29)
  if (!hasHighDay) return { byPart: `BYMONTHDAY=${days.join(',')}`, skipShortMonths: false }
  if (cfg.shortMonthMode === 'skip') {
    return { byPart: `BYMONTHDAY=${days.join(',')}`, skipShortMonths: true }
  }
  // Safe clamp for single high day (e.g. 30th or last day -> BYMONTHDAY=28,29,30;BYSETPOS=-1; 31st -> -1).
  if (days.length === 1) {
    const target = days[0]
    if (target >= 31) return { byPart: 'BYMONTHDAY=-1', skipShortMonths: false }
    const range = Array.from({ length: target - 28 + 1 }, (_, i) => 28 + i)
    return { byPart: `BYMONTHDAY=${range.join(',')};BYSETPOS=-1`, skipShortMonths: false }
  }
  return { byPart: `BYMONTHDAY=${days.join(',')}`, skipShortMonths: true }
}

function dateWithTimeToIso(dateStr, timeOfDay) {
  const { hour, minute } = parseTimeParts(timeOfDay)
  const local = new Date(`${dateStr}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`)
  return Number.isNaN(local.getTime()) ? new Date().toISOString() : local.toISOString()
}

export function startDateToIso(startsOn) {
  const day = startsOn || todayLocalDate()
  const local = new Date(`${day}T00:00:00`)
  return Number.isNaN(local.getTime()) ? new Date().toISOString() : local.toISOString()
}

export function endDateToIso(endsOn) {
  if (!endsOn) return null
  const local = new Date(`${endsOn}T23:59:59`)
  return Number.isNaN(local.getTime()) ? null : local.toISOString()
}

export function buildRepeatPayload(rawCfg) {
  const cfg = defaultRepeatConfig(rawCfg)
  const { hour, minute } = parseTimeParts(cfg.timeOfDay)
  const timeTokens = `BYHOUR=${hour};BYMINUTE=${minute};BYSECOND=0`
  const interval = Math.max(1, Number.parseInt(cfg.interval, 10) || 1)
  let rrule = null
  let skipShortMonths = false
  let effectivePolicy = cfg.onNonWorkingDay || 'move_next'

  if (cfg.kind === 'daily') {
    rrule = `FREQ=DAILY${interval > 1 ? `;INTERVAL=${interval}` : ''};${timeTokens}`
  } else if (cfg.kind === 'weekly') {
    const days = (cfg.weekdays || []).filter((d) => WEEKDAY_OPTIONS.some(([c]) => c === d))
    const byday = days.length > 0 ? days.join(',') : 'MO'
    rrule = `FREQ=WEEKLY${interval > 1 ? `;INTERVAL=${interval}` : ''};BYDAY=${byday};${timeTokens}`
  } else if (cfg.kind === 'monthly_date') {
    const { byPart, skipShortMonths: skip } = buildMonthlyDatePart(cfg)
    skipShortMonths = skip
    rrule = `FREQ=MONTHLY${interval > 1 ? `;INTERVAL=${interval}` : ''};${byPart};${timeTokens}`
  } else if (cfg.kind === 'monthly_weekday') {
    const items = (cfg.ordinalWeekdays || []).filter((item) => item && item.day)
    const tokens = (items.length ? items : [{ pos: 2, day: 'SA' }]).map((item) => `${item.pos}${item.day}`)
    rrule = `FREQ=MONTHLY${interval > 1 ? `;INTERVAL=${interval}` : ''};BYDAY=${tokens.join(',')};${timeTokens}`
  } else if (cfg.kind === 'monthly_working_day') {
    if (cfg.workingDayTarget === 'last_weekday') {
      rrule = `FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;${timeTokens}`
    } else {
      // Last calendar day + move_previous lands on the company's actual last working day (skipping holidays & weekends).
      rrule = `FREQ=MONTHLY;BYMONTHDAY=-1;${timeTokens}`
      effectivePolicy = cfg.onNonWorkingDay || 'move_previous'
    }
  } else if (cfg.kind === 'quarterly') {
    const day = Number(cfg.monthDays?.[0]) || 1
    const by = day === -1 ? 'BYMONTHDAY=-1' : `BYMONTHDAY=${Math.min(28, Math.max(1, day))}`
    rrule = `FREQ=MONTHLY;INTERVAL=3;${by};${timeTokens}`
  } else if (cfg.kind === 'half_yearly') {
    const day = Number(cfg.monthDays?.[0]) || 1
    const by = day === -1 ? 'BYMONTHDAY=-1' : `BYMONTHDAY=${Math.min(28, Math.max(1, day))}`
    rrule = `FREQ=MONTHLY;INTERVAL=6;${by};${timeTokens}`
  } else if (cfg.kind === 'yearly') {
    const month = Math.min(12, Math.max(1, Number(cfg.yearMonth) || 1))
    const day = Number(cfg.yearDay) === -1 ? -1 : Math.min(31, Math.max(1, Number(cfg.yearDay) || 1))
    rrule = `FREQ=YEARLY;BYMONTH=${month};BYMONTHDAY=${day};${timeTokens}`
  }

  if (rrule && cfg.endsType === 'count') {
    const n = Math.max(1, Number.parseInt(cfg.count, 10) || 1)
    rrule = `${rrule};COUNT=${n}`
  }

  const rawDates = cfg.kind === 'custom_dates' ? (cfg.customDates || []) : (cfg.extraDates || [])
  const uniqueDates = [...new Set(rawDates.filter(Boolean))].sort()
  const rdates = uniqueDates.map((d) => dateWithTimeToIso(d, cfg.timeOfDay))
  const endsAt = cfg.endsType === 'date' && cfg.endsOn ? endDateToIso(cfg.endsOn) : null
  const dueParsed = cfg.dueInDays !== '' && cfg.dueInDays != null ? Number.parseInt(cfg.dueInDays, 10) : null

  return {
    rrule,
    rdates,
    timezone: cfg.timezone || browserTimeZone(),
    starts_at: startDateToIso(cfg.startsOn),
    ...(endsAt ? { ends_at: endsAt } : {}),
    on_non_working_day: effectivePolicy,
    mode: cfg.mode || 'schedule',
    skip_short_months: skipShortMonths,
    ...(dueParsed != null && !Number.isNaN(dueParsed) ? { due_in_days: dueParsed } : {}),
  }
}

export function parseRepeatConfig(rule) {
  if (!rule) return defaultRepeatConfig()
  const base = defaultRepeatConfig({
    timezone: rule.timezone || browserTimeZone(),
    onNonWorkingDay: rule.on_non_working_day || 'move_next',
    mode: rule.mode || 'schedule',
    dueInDays: rule.due_in_days != null ? String(rule.due_in_days) : '',
    endsType: rule.ends_at ? 'date' : 'never',
    endsOn: rule.ends_at ? rule.ends_at.slice(0, 10) : '',
  })
  const rdatesLocal = (rule.rdates || []).map((iso) => String(iso).slice(0, 10)).filter(Boolean)
  if (!rule.rrule) {
    return { ...base, kind: 'custom_dates', customDates: rdatesLocal }
  }
  const parts = {}
  for (const tok of String(rule.rrule).replace(/^RRULE:/i, '').split(';')) {
    const idx = tok.indexOf('=')
    if (idx > 0) parts[tok.slice(0, idx).toUpperCase()] = tok.slice(idx + 1)
  }
  const hour = String(Number.parseInt(parts.BYHOUR ?? '9', 10) || 9).padStart(2, '0')
  const minute = String(Number.parseInt(parts.BYMINUTE ?? '0', 10) || 0).padStart(2, '0')
  base.timeOfDay = `${hour}:${minute}`
  base.extraDates = rdatesLocal
  if (parts.COUNT) {
    base.endsType = 'count'
    base.count = Number.parseInt(parts.COUNT, 10) || 1
  }
  const freq = (parts.FREQ || '').toUpperCase()
  const interval = Number.parseInt(parts.INTERVAL || '1', 10) || 1
  base.interval = interval
  if (freq === 'DAILY') return { ...base, kind: 'daily' }
  if (freq === 'WEEKLY') {
    const days = (parts.BYDAY || 'MO').split(',').map((d) => d.trim().toUpperCase()).filter(Boolean)
    return { ...base, kind: 'weekly', weekdays: days }
  }
  if (freq === 'YEARLY') {
    return {
      ...base,
      kind: 'yearly',
      yearMonth: Number.parseInt(parts.BYMONTH || '1', 10) || 1,
      yearDay: Number.parseInt(parts.BYMONTHDAY || '1', 10) || 1,
    }
  }
  if (freq === 'MONTHLY') {
    if (interval === 3) {
      return { ...base, kind: 'quarterly', monthDays: [Number.parseInt(parts.BYMONTHDAY || '1', 10) || 1] }
    }
    if (interval === 6) {
      return { ...base, kind: 'half_yearly', monthDays: [Number.parseInt(parts.BYMONTHDAY || '1', 10) || 1] }
    }
    if (parts.BYDAY && !parts.BYMONTHDAY) {
      if (parts.BYDAY.toUpperCase() === 'MO,TU,WE,TH,FR' && parts.BYSETPOS === '-1') {
        return { ...base, kind: 'monthly_working_day', workingDayTarget: 'last_weekday' }
      }
      const items = parts.BYDAY.split(',').map((tok) => {
        const clean = tok.trim().toUpperCase()
        const day = clean.slice(-2)
        const pos = Number.parseInt(clean.slice(0, -2) || '1', 10) || 1
        return { pos, day }
      })
      return { ...base, kind: 'monthly_weekday', ordinalWeekdays: items }
    }
    if (parts.BYMONTHDAY === '-1' && base.onNonWorkingDay === 'move_previous') {
      return { ...base, kind: 'monthly_working_day', workingDayTarget: 'last_working' }
    }
    if (parts.BYMONTHDAY === '-1') {
      return { ...base, kind: 'monthly_date', lastDayOfMonth: true }
    }
    const mdays = (parts.BYMONTHDAY || '1').split(',').map((d) => Number.parseInt(d, 10)).filter((n) => !Number.isNaN(n))
    if (parts.BYSETPOS === '-1' && mdays.includes(28) && mdays.some((n) => n >= 29)) {
      return { ...base, kind: 'monthly_date', monthDays: [Math.max(...mdays)], shortMonthMode: 'clamp_last' }
    }
    const skip = mdays.some((n) => n >= 29)
    return { ...base, kind: 'monthly_date', monthDays: mdays, ...(skip ? { shortMonthMode: 'skip' } : {}) }
  }
  return base
}

export function buildClientSummary(cfg) {
  const time = cfg.timeOfDay || '09:00'
  if (cfg.kind === 'custom_dates') {
    const n = (cfg.customDates || []).filter(Boolean).length
    return n === 1 ? `Once on ${cfg.customDates[0]} at ${time}` : `On ${n} custom date${n === 1 ? '' : 's'} at ${time}`
  }
  if (cfg.kind === 'daily') return cfg.interval > 1 ? `Every ${cfg.interval} days at ${time}` : `Every day at ${time}`
  if (cfg.kind === 'weekly') {
    const days = (cfg.weekdays || []).map((c) => WEEKDAY_OPTIONS.find(([k]) => k === c)?.[1] || c).join(', ') || 'Mon'
    return cfg.interval > 1 ? `Every ${cfg.interval} weeks on ${days} at ${time}` : `Every week on ${days} at ${time}`
  }
  if (cfg.kind === 'monthly_date') {
    if (cfg.lastDayOfMonth) return `Last day of every month at ${time}`
    const days = sortedUniqueNums(cfg.monthDays)
    if (days.length === 1 && days[0] >= 29 && cfg.shortMonthMode === 'clamp_last') {
      return `Every month on the ${ordinalDay(days[0])} (or last day) at ${time}`
    }
    return `Every month on the ${days.map(ordinalDay).join(' and ')} at ${time}`
  }
  if (cfg.kind === 'monthly_weekday') {
    const label = (cfg.ordinalWeekdays || []).map((i) => `${ORDINAL_POS_OPTIONS.find(([p]) => p === i.pos)?.[1] || i.pos} ${WEEKDAY_OPTIONS.find(([k]) => k === i.day)?.[2] || i.day}`).join(' and ')
    return `Every month on the ${label} at ${time}`
  }
  if (cfg.kind === 'monthly_working_day') {
    return cfg.workingDayTarget === 'last_weekday'
      ? `Last weekday of every month at ${time}`
      : `Last working day of every month at ${time}`
  }
  if (cfg.kind === 'quarterly') return `Every quarter on the ${ordinalDay(cfg.monthDays?.[0] || 1)} at ${time}`
  if (cfg.kind === 'half_yearly') return `Every 6 months on the ${ordinalDay(cfg.monthDays?.[0] || 1)} at ${time}`
  if (cfg.kind === 'yearly') {
    const monthName = MONTH_OPTIONS.find(([m]) => m === Number(cfg.yearMonth))?.[1] || 'January'
    return `Every year on ${monthName} ${cfg.yearDay === -1 ? 'last day' : cfg.yearDay} at ${time}`
  }
  return 'Custom repeating schedule'
}

// ---- The plan: the tasks a repeating rule will make ----
// The same rules delivery uses when it makes each one (services/tasks.py `recurring_title`, `due_at`),
// so the New task form can show what each repeat will be before it is saved.

const PLAN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

// 'YYYY-MM-DD' plus whole days, without the browser's time zone moving the day.
export function addDays(day, days) {
  const [y, m, d] = String(day).split('-').map(Number)
  if (!y || !m || !d) return null
  const next = new Date(Date.UTC(y, m - 1, d + days))
  return next.toISOString().slice(0, 10)
}

// A repeat's title on its day: {date}, {month}, {month_name} and {year} filled in; with none of
// them, " · <day>" is added, as delivery does.
export function repeatTitle(title, day) {
  const text = String(title ?? '')
  const [y, m] = String(day).split('-')
  const values = {
    '{date}': day,
    '{month_name}': PLAN_MONTHS[Number(m) - 1] ?? '',
    '{month}': m ?? '',
    '{year}': y ?? '',
  }
  if (!Object.keys(values).some((key) => text.includes(key))) return `${text} · ${day}`
  return Object.entries(values).reduce((out, [key, value]) => out.split(key).join(value), text)
}

// One row per date the preview gave: when it is made, its title, when it is due, how many steps.
export function repeatPlan(dates, { title = '', dueInDays = '', steps = 0 } = {}) {
  const due = dueInDays === '' || dueInDays == null ? null : Number.parseInt(dueInDays, 10)
  return (dates ?? [])
    .map((occ) => ({ occ, day: occ?.local_date ?? (typeof occ?.scheduled_at === 'string' ? occ.scheduled_at.slice(0, 10) : null) }))
    .filter((row) => row.day)
    .map(({ occ, day }, i) => ({
      n: i + 1,
      day,
      movedFrom: occ.moved_from ?? null,
      title: repeatTitle(title, day),
      dueOn: due != null && !Number.isNaN(due) ? addDays(day, due) : null,
      steps,
    }))
}

// How long the series runs, in words, under the plan.
export function repeatPlanEnd(rawCfg, shown) {
  const cfg = defaultRepeatConfig(rawCfg)
  const showing = shown > 0 ? `Shows the next ${shown}.` : ''
  let end
  if (cfg.kind === 'custom_dates') end = `${cfg.customDates.length} task${cfg.customDates.length === 1 ? '' : 's'} in all, on the dates picked.`
  else if (cfg.endsType === 'count') {
    const n = Math.max(1, Number.parseInt(cfg.count, 10) || 1)
    end = `Stops after ${n} task${n === 1 ? '' : 's'}.`
  } else if (cfg.endsType === 'date' && cfg.endsOn) {
    const [y, m, d] = cfg.endsOn.split('-')
    end = `Stops on ${Number(d)} ${PLAN_MONTHS[Number(m) - 1]?.slice(0, 3) ?? m} ${y}.`
  } else end = 'Goes on until you stop it.'
  const after = cfg.mode === 'after_done' ? ' Each next one is made only once the last is done, so later dates can move.' : ''
  return [showing, end].filter(Boolean).join(' ') + after
}
