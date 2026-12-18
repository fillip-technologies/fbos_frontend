// Attendance seen one person or one day at a time (pages/AttendanceBoard.jsx), instead of everyone's
// records in one list. Pure: no imports, tested in tests/attendance_views.test.mjs.

const pad = (n) => String(n).padStart(2, '0')

// A month as 'YYYY-MM'; days as 'YYYY-MM-DD' (People files each day under its UTC date).
export const monthOf = (day) => day.slice(0, 7)

export function monthRange(month) {
  const [y, m] = month.split('-').map(Number)
  return { start: `${month}-01`, end: `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}` }
}

export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

export function shiftDay(day, by) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

// The statuses in the order they are counted and filtered by; "not marked": no record that day.
export const NOT_MARKED = 'not_marked'
export const STATUS_ORDER = ['present', 'half_day', 'absent', 'on_leave', 'holiday', 'weekly_off', NOT_MARKED]

// Everyone on one day: each employee once, with their record or none. A record of someone not in the
// list (left since, or not active) still gets a row, after everyone named. Sorted by name.
export function dayRegister(workers, records, nameOf = (w) => w.name ?? '') {
  const byWorker = new Map(records.map((r) => [r.worker_id, r]))
  const known = new Set(workers.map((w) => w.id))
  const rows = [
    ...workers.map((w) => ({ worker: w, record: byWorker.get(w.id) ?? null })),
    ...records.filter((r) => !known.has(r.worker_id)).map((r) => ({ worker: { id: r.worker_id }, record: r })),
  ].map((row) => ({ ...row, status: row.record?.status ?? NOT_MARKED }))
  const name = (row) => (row.worker.id && known.has(row.worker.id) ? nameOf(row.worker) : '')
  return rows.sort((a, b) => Number(!name(a)) - Number(!name(b)) || name(a).localeCompare(name(b)))
}

// How many rows have each status, in STATUS_ORDER, leaving out the ones with none.
export function statusCounts(rows) {
  const counts = new Map()
  for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1)
  const order = [...STATUS_ORDER, ...[...counts.keys()].filter((s) => !STATUS_ORDER.includes(s))]
  return order.filter((s) => counts.has(s)).map((status) => ({ status, count: counts.get(status) }))
}

// One person's month: their days newest first (today on top), and what they add up to.
export function monthDays(records) {
  return [...records].sort((a, b) => b.work_date.localeCompare(a.work_date))
}

export function monthSummary(records) {
  const days = (status) => records.filter((r) => r.status === status).length
  return {
    present: days('present'),
    halfDay: days('half_day'),
    absent: days('absent'),
    onLeave: days('on_leave'),
    minutes: records.reduce((n, r) => n + (r.working_minutes > 0 ? r.working_minutes : 0), 0),
  }
}

export const workedText = (minutes) => (minutes > 0 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : '—')

// A team's day at a glance, from dayRegister's rows: who is in (present or half day), on leave, absent
// or not marked yet. Holidays and weekly offs go together as a day off. Empty groups are left out.
const TODAY_GROUPS = [
  ['in', 'In today', ['present', 'half_day']],
  ['leave', 'On leave', ['on_leave']],
  ['absent', 'Absent', ['absent']],
  ['missing', 'Not marked yet', [NOT_MARKED]],
]
export function teamToday(rows) {
  const placed = new Set(TODAY_GROUPS.flatMap(([, , statuses]) => statuses))
  const groups = TODAY_GROUPS.map(([key, label, statuses]) => ({ key, label, rows: rows.filter((r) => statuses.includes(r.status)) }))
  groups.push({ key: 'off', label: 'Day off', rows: rows.filter((r) => !placed.has(r.status)) })
  const count = (key) => groups.find((g) => g.key === key).rows.length
  return {
    total: rows.length,
    in: count('in'),
    onLeave: count('leave'),
    absent: count('absent'),
    notMarked: count('missing'),
    groups: groups.filter((g) => g.rows.length > 0),
  }
}
