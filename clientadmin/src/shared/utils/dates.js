// Dates are plain YYYY-MM-DD strings (backend `date`), handled in local time so the
// value shown in a date input is never shifted by timezone conversion.
export function toIsoDate(d) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Anything date-like -> a Date, or null. A plain "YYYY-MM-DD" is read as that day here
// (no timezone shift); a timestamp is shown in the viewer's local time.
export function parseDate(value) {
  if (value == null || value === '') return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value))
  const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

// Every date shown in the console reads DD-MM-YYYY ("31-03-2027"), whatever the browser's locale.
export function toDisplayDate(value) {
  const d = parseDate(value)
  if (!d) return null
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`
}

// "31-03-2027 10:15 am": the date as above, the time in the viewer's own style.
export function toDisplayDateTime(value) {
  const d = parseDate(value)
  if (!d) return null
  return `${toDisplayDate(d)} ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
}

export function todayIso() {
  return toIsoDate(new Date())
}

// Same day next year (29 Feb -> 28 Feb), matching the backend's add_one_year.
export function addOneYear(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const next = new Date(y + 1, m - 1, d)
  if (next.getMonth() !== m - 1) next.setDate(0)
  return toIsoDate(next)
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
const STEPS = [
  [60, 'second'],
  [60, 'minute'],
  [24, 'hour'],
  [7, 'day'],
  [Infinity, 'week'],
]

// ISO timestamp -> "5 minutes ago", "yesterday", …
export function timeAgo(iso) {
  let value = (new Date(iso).getTime() - Date.now()) / 1000
  if (Number.isNaN(value)) return '—'
  if (Math.abs(value) < 45) return 'just now'
  for (const [size, unit] of STEPS) {
    if (Math.abs(value) < size) return relative.format(Math.round(value), unit)
    value /= size
  }
  return '—'
}
