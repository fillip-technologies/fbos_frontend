// Project template plans (version 2): milestones → stages (board columns) → tasks. Rules without
// React, shared by the template builder, the install screen and the project's Plan tab, and
// tested in tests/templatePlan.test.mjs. The backend checks the same (schemas/template_structure.py).

export const PLAN_VERSION = 2
export const ASSIGNEE_RULES = { none: 'Team head picks', team_head: 'Team head', person: 'A person' }
const KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,49}$/
const MAX_DAYS = 3650

let seq = 0
const rowId = () => `plan-row-${(seq += 1)}`

export const isPlanV2 = (structure) => Boolean(structure) && structure.schema_version === PLAN_VERSION

// A key from a name: lower case, letters/digits/dashes, unique among `taken`.
export function keyFrom(name, taken) {
  const base = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item'
  const start = /^[a-z0-9]/.test(base) ? base : `x${base}`
  let key = start
  for (let n = 2; taken.has(key); n += 1) key = `${start}-${n}`
  return key
}

const text = (value) => (value == null ? '' : String(value))
const minutesToHours = (minutes) => (minutes ? String(Math.round((minutes / 60) * 100) / 100) : '')

// A saved structure as editor rows (numbers as strings, as inputs hold them). Old-shape versions
// (phases, packages) have nothing to edit here: the builder starts empty.
export function planRows(structure) {
  const milestones = isPlanV2(structure) ? structure.milestones || [] : []
  return milestones.map((m) => {
    const ongoing = Boolean(m.ongoing)
    return {
      id: rowId(),
      key: m.key,
      name: text(m.name),
      ongoing,
      start: ongoing ? '' : String(m.start_offset_days ?? 0),
      days: ongoing ? '' : String(m.duration_days ?? 1),
      weight: ongoing ? '' : (m.weight ? String(m.weight) : ''),
      is_billing: ongoing ? false : Boolean(m.is_billing),
      requires_client_acceptance: ongoing ? false : Boolean(m.requires_client_acceptance),
      stages: (m.stages || []).map((s) => ({
        id: rowId(),
        key: s.key,
        name: text(s.name),
        description: text(s.description),
        wip: s.wip_limit ? String(s.wip_limit) : '',
        tasks: (s.tasks || []).map((t) => taskRow(t)),
      })),
    }
  })
}

function taskRow(t = {}) {
  const rule = t.default_assignee || { kind: 'none' }
  return {
    id: rowId(),
    key: t.key || '',
    title: text(t.title),
    type: t.task_type_code || 'task',
    description: text(t.description),
    checklist: (t.checklist || []).map((c) => c.text).join('\n'),
    priority: t.priority || 'p3',
    start: String(t.start_offset_days ?? 0),
    days: String(t.duration_days ?? 1),
    hours: minutesToHours(t.estimate_minutes),
    rule: rule.kind,
    person: rule.kind === 'person' ? rule.user_id : '',
    reviewer: t.reviewer_user_id || '',
    dependsOn: [...(t.depends_on || [])],
    // How it repeats once installed, as the API keeps it ({ rrule, rdates, timezone, due_in_days,
    // until, mode }); null: made once.
    repeat: t.repeat ? { ...t.repeat } : null,
  }
}

const FREQ_WORDS = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly', HOURLY: 'hourly' }

// "Repeats · monthly" for a task card; '' for a task made once.
export function repeatLabel(repeat) {
  if (!repeat) return ''
  const parts = Object.fromEntries(String(repeat.rrule || '').split(';').map((p) => p.split('=')))
  const interval = Number(parts.INTERVAL) || 1
  let word = FREQ_WORDS[parts.FREQ] || 'on set dates'
  if (parts.FREQ === 'MONTHLY' && interval === 3) word = 'quarterly'
  else if (parts.FREQ === 'MONTHLY' && interval === 6) word = 'half-yearly'
  else if (interval > 1 && FREQ_WORDS[parts.FREQ]) word = `every ${interval} ${{ DAILY: 'days', WEEKLY: 'weeks', MONTHLY: 'months', YEARLY: 'years', HOURLY: 'hours' }[parts.FREQ]}`
  return `Repeats · ${word}`
}

// Summary of when a template task runs: repeat cadence for repeating tasks, offsets otherwise.
export function taskScheduleNote(task) {
  if (task?.repeat) return repeatLabel(task.repeat)
  return `Day ${task?.start || 0} · ${task?.days || 0}d`
}

// When a repeating task stops, in words.
export const UNTIL_LABELS = { milestone_end: 'End of its milestone', project_end: 'End of the project' }

export const newMilestone = ({ ongoing = false } = {}) => ({
  id: rowId(),
  key: '',
  name: '',
  ongoing: Boolean(ongoing),
  start: ongoing ? '' : '0',
  days: ongoing ? '' : '7',
  weight: '',
  is_billing: false,
  requires_client_acceptance: false,
  stages: [newStage()],
})
export function newStage(name = '') {
  return { id: rowId(), key: '', name, description: '', wip: '', tasks: [] }
}
export const newTask = () => taskRow({})

// Every key in the plan, so new ones stay unique (milestones, stages and tasks share one space).
function allKeys(milestones) {
  const keys = new Set()
  for (const m of milestones) {
    if (m.key) keys.add(m.key)
    for (const s of m.stages) {
      if (s.key) keys.add(s.key)
      for (const t of s.tasks) if (t.key) keys.add(t.key)
    }
  }
  return keys
}

// Gives every row without a key one from its name. Returns new rows (keys never change once set,
// so tasks that wait for a task keep pointing at it).
export function withKeys(milestones) {
  const taken = allKeys(milestones)
  const give = (row, name) => {
    if (row.key) return row
    const key = keyFrom(name, taken)
    taken.add(key)
    return { ...row, key }
  }
  return milestones.map((m) => ({
    ...give(m, m.name),
    stages: m.stages.map((s) => ({
      ...give(s, s.name),
      tasks: s.tasks.map((t) => give(t, t.title)),
    })),
  }))
}

const int = (value, fallback) => {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) ? n : fallback
}

// Editor rows back to the structure the API takes. Run `withKeys` first.
export function planStructure(milestones) {
  return {
    schema_version: PLAN_VERSION,
    milestones: milestones.map((m) => {
      const ongoing = Boolean(m.ongoing)
      return {
        key: m.key,
        name: m.name.trim(),
        ongoing,
        start_offset_days: ongoing ? null : int(m.start, 0),
        duration_days: ongoing ? null : int(m.days, 1),
        weight: ongoing ? 0 : (m.weight === '' ? 0 : Number(m.weight)),
        is_billing: ongoing ? false : m.is_billing,
        requires_client_acceptance: ongoing ? false : m.requires_client_acceptance,
        stages: m.stages.map((s) => ({
        key: s.key,
        name: s.name.trim(),
        ...(s.description.trim() ? { description: s.description.trim() } : {}),
        ...(s.wip ? { wip_limit: int(s.wip, null) } : {}),
        tasks: s.tasks.map((t) => ({
          key: t.key,
          title: t.title.trim(),
          task_type_code: t.type || 'task',
          ...(t.description.trim() ? { description: t.description.trim() } : {}),
          checklist: t.checklist.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => ({ text: line })),
          priority: t.priority,
          start_offset_days: int(t.start, 0),
          duration_days: int(t.days, 1),
          ...(t.hours ? { estimate_minutes: Math.round(Number(t.hours) * 60) } : {}),
          default_assignee: t.rule === 'person' && t.person ? { kind: 'person', user_id: t.person } : { kind: t.rule === 'team_head' ? 'team_head' : 'none' },
          ...(t.reviewer ? { reviewer_user_id: t.reviewer } : {}),
          depends_on: t.dependsOn,
          ...(t.repeat ? { repeat: t.repeat } : {}),
        })),
      })),
    }
  }),
  }
}

const isDays = (value, min) => /^\d{1,4}$/.test(value) && Number(value) >= min && Number(value) <= MAX_DAYS

// What would stop the plan being saved or published, in words; empty when it's fine.
export function planProblems(milestones) {
  const found = new Set()
  if (milestones.length === 0) found.add('Add at least one milestone.')
  for (const m of milestones) {
    if (!m.name.trim()) found.add('Every milestone needs a name.')
    if (!m.ongoing) {
      if (!isDays(m.start, 0)) found.add('A milestone starts a whole number of days (0 or more) after the project starts.')
      if (!isDays(m.days, 1)) found.add('A milestone lasts at least one day.')
      if (m.weight !== '' && !(Number(m.weight) >= 0 && Number(m.weight) <= 100)) found.add('A milestone’s weight is a percentage from 0 to 100.')
    }
    if (m.stages.length === 0) found.add(`“${m.name || 'A milestone'}” needs at least one stage.`)
    for (const s of m.stages) {
      if (!s.name.trim()) found.add('Every stage needs a name.')
      if (s.wip !== '' && !/^\d{1,4}$/.test(s.wip)) found.add('A stage’s item limit is a whole number.')
      for (const t of s.tasks) {
        if (!t.title.trim()) found.add('Every task needs a title.')
        if (!isDays(t.start, 0) || !isDays(t.days, 0)) found.add('A task’s start and length are whole days (0 or more).')
        if (t.hours !== '' && !(Number(t.hours) > 0)) found.add('An estimate is a number of hours above 0.')
        if (t.rule === 'person' && !t.person) found.add('Choose the person for every task given to a person.')
        if (m.ongoing && t.repeat?.until === 'milestone_end') {
          found.add(`“${t.title || 'A task'}” is in an ongoing stream, so it must repeat until the project ends.`)
        }
      }
    }
  }
  const keys = [...allKeys(milestones)]
  if (keys.some((k) => !KEY_PATTERN.test(k))) found.add('Some keys are not usable; remove and add the item again.')
  // A repeating task neither waits for others nor is waited for (the backend refuses both).
  const tasks = milestones.flatMap((m) => m.stages.flatMap((s) => s.tasks))
  const repeating = new Set(tasks.filter((t) => t.repeat && t.key).map((t) => t.key))
  for (const t of tasks) {
    if (t.repeat && t.dependsOn.length) found.add(`“${t.title || 'A task'}” repeats, so it can’t wait for other tasks.`)
    if (t.dependsOn.some((k) => repeating.has(k))) found.add(`“${t.title || 'A task'}” can’t wait for a repeating task.`)
    if (t.repeat && !t.repeat.rrule && !(t.repeat.rdates || []).length) found.add(`“${t.title || 'A task'}” repeats but has no dates.`)
  }
  return [...found]
}

// Tasks of the plan as options for "waits for": every task but this one.
export function taskOptions(milestones, exceptId) {
  return milestones.flatMap((m) => m.stages.flatMap((s) => s.tasks.filter((t) => t.id !== exceptId && t.key).map((t) => ({
    key: t.key, label: `${t.title || 'Untitled task'} · ${m.name || 'Milestone'}`,
  }))))
}

// Removing a task also removes it from every task that waited for it.
export function withoutTask(milestones, taskId) {
  const gone = milestones.flatMap((m) => m.stages.flatMap((s) => s.tasks)).find((t) => t.id === taskId)
  return milestones.map((m) => ({
    ...m,
    stages: m.stages.map((s) => ({
      ...s,
      tasks: s.tasks.filter((t) => t.id !== taskId).map((t) => (gone?.key ? { ...t, dependsOn: t.dependsOn.filter((k) => k !== gone.key) } : t)),
    })),
  }))
}

export function moveItem(rows, id, delta) {
  const from = rows.findIndex((r) => r.id === id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= rows.length) return rows
  const next = [...rows]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

// Counts for the version list.
export function planCounts(structure) {
  if (!isPlanV2(structure)) return null
  const milestones = structure.milestones || []
  return {
    milestones: milestones.length,
    stages: milestones.reduce((n, m) => n + (m.stages || []).length, 0),
    tasks: milestones.reduce((n, m) => n + (m.stages || []).reduce((k, s) => k + (s.tasks || []).length, 0), 0),
  }
}

// --- Dates (the install screen) --------------------------------------------------------------

// `YYYY-MM-DD` plus days, in UTC so time zones never move a day.
export function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const dayOf = (isoDateTime) => (isoDateTime ? String(isoDateTime).slice(0, 10) : '')
// A day chosen on the install screen as the start of that day in UTC, as the preview plans them.
export const startOfDay = (isoDate) => (isoDate ? `${isoDate}T00:00:00Z` : null)

// Whole days from one `YYYY-MM-DD` to another (negative when earlier).
export function daysBetween(fromIso, toIso) {
  if (!fromIso || !toIso) return 0
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000)
}

// The install screen's rows from a preview: each milestone's dates, each task's people and dates.
export function installRows(preview) {
  return (preview?.milestones || []).map((m) => ({
    key: m.key,
    name: m.name,
    ongoing: Boolean(m.ongoing),
    start: m.planned_start || '',
    due: m.planned_date || '',
    stages: m.stages,
    tasks: m.tasks.map((t) => ({
      key: t.key,
      title: t.title,
      stage: m.stages.find((s) => s.key === t.stage_key)?.name || t.stage_key,
      stageKey: t.stage_key,
      include: true,
      assignee: t.assignee?.id || '',
      rule: t.assignee_rule,
      reviewer: t.reviewer?.id || '',
      start: dayOf(t.start_at),
      due: dayOf(t.due_at),
      hours: t.estimate_minutes ? String(Math.round((t.estimate_minutes / 60) * 100) / 100) : '',
      priority: t.priority,
      dependsOn: t.depends_on,
      // A repeating task: the template's repeat, and what the head makes of it (null: once).
      templateRepeat: t.repeat || null,
      repeat: t.repeat || null,
      repeatSummary: t.repeat_summary || '',
      nextDates: t.next_dates || [],
      repeatEndsAt: t.repeat_ends_at || null,
    })),
  }))
}

// Whether the head changed how a task repeats (made it once, made it repeat, or changed it).
export const repeatChanged = (t) => JSON.stringify(t.repeat ?? null) !== JSON.stringify(t.templateRepeat ?? null)

// A milestone's tasks grouped under its stages, in the stages' order: [{ key, name, tasks }].
// Tasks of a stage the milestone doesn't list come last, under their own stage name.
export function tasksByStage(stages, tasks) {
  const groups = (stages || []).map((s) => ({ key: s.key, name: s.name, tasks: [] }))
  for (const t of tasks || []) {
    let group = groups.find((g) => g.key === t.stageKey)
    if (!group) {
      group = { key: t.stageKey || '', name: t.stage || 'No stage', tasks: [] }
      groups.push(group)
    }
    group.tasks.push(t)
  }
  return groups
}

// Moving a milestone's start moves its due date and its tasks by as many days.
export function shiftMilestone(row, newStart) {
  if (row.ongoing || !row.start) return { ...row, start: newStart || row.start }
  const delta = daysBetween(row.start, newStart)
  if (!newStart || delta === 0) return { ...row, start: newStart || row.start }
  return {
    ...row,
    start: newStart,
    due: addDays(row.due, delta),
    tasks: row.tasks.map((t) => ({ ...t, start: t.start && addDays(t.start, delta), due: t.due && addDays(t.due, delta) })),
  }
}

// What the install screen sends: every milestone's dates and every task as the head set it.
export function installBody(templateCode, versionNo, rows) {
  return {
    template_code: templateCode,
    ...(versionNo ? { template_version_no: versionNo } : {}),
    milestones: rows.map((m) => ({ key: m.key, planned_start: m.start || null, planned_date: m.due || null })),
    tasks: rows.flatMap((m) => m.tasks.map((t) => (t.include
      ? {
          key: t.key,
          assignee_user_id: t.assignee || null,
          reviewer_user_id: t.reviewer || null,
          start_at: startOfDay(t.start),
          due_at: startOfDay(t.due),
          ...(t.hours ? { estimate_minutes: Math.round(Number(t.hours) * 60) } : {}),
          priority: t.priority,
          ...(repeatChanged(t) ? { repeat: t.repeat ?? null } : {}),
        }
      : { key: t.key, skip: true }))),
  }
}

// What stops the install, in words.
export function installProblems(rows) {
  const found = new Set()
  for (const m of rows) {
    if (!m.ongoing) {
      if (!m.start || !m.due) found.add('Every milestone needs its start and due dates.')
      else if (m.due < m.start) found.add(`“${m.name}” is due before it starts.`)
    }
    for (const t of m.tasks) {
      if (!t.include) continue
      if (t.start && t.due && t.due < t.start) found.add(`“${t.title}” is due before it starts.`)
      if (t.hours !== '' && !(Number(t.hours) > 0)) found.add('An estimate is a number of hours above 0.')
    }
  }
  return [...found]
}
