// Pure helpers for parsing attendance machine sheets and rendering grid previews.
// Keep free of `@/` path aliases so `node --test` can import directly.

export const MAX_ATTENDANCE_BYTES = 2 * 1024 * 1024

export const WEEKDAY_OPTIONS = [
  { value: 0, label: 'Mon' },
  { value: 1, label: 'Tue' },
  { value: 2, label: 'Wed' },
  { value: 3, label: 'Thu' },
  { value: 4, label: 'Fri' },
  { value: 5, label: 'Sat' },
  { value: 6, label: 'Sun' },
]

export const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
]

export function extractWorkbookGrid(arrayBuffer, XLSX) {
  const wb = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' })
  const firstSheet = wb.SheetNames?.[0]
  if (!firstSheet) return []
  const ws = wb.Sheets[firstSheet]
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' })
}

export function extractCsvGrid(text, Papa) {
  const cleaned = String(text ?? '').replace(/^\uFEFF/, '')
  const parsed = Papa.parse(cleaned, { skipEmptyLines: false })
  return Array.isArray(parsed.data) ? parsed.data : []
}

export function estimateJsonBytes(payload) {
  return new TextEncoder().encode(JSON.stringify(payload)).length
}

export function dayCellMeta(day) {
  if (!day) return { className: 'att-cell-skip', short: '—', title: '' }
  if (day.write_action === 'error') {
    return { className: 'att-cell-error', short: 'ERR', title: day.error || 'Error' }
  }
  const hasWarn = Boolean(day.warnings?.length) || day.missing_out_punch || day.worked_on_weekly_off
  if (day.write_action === 'skip') {
    const label = day.status === 'weekly_off' ? 'WO' : day.status === 'holiday' ? 'H' : day.status === 'absent' ? 'A' : day.status === 'present' ? 'P' : '—'
    return {
      className: 'att-cell-skip',
      short: label,
      title: day.warnings?.join('\n') || 'Skipped',
    }
  }
  if (day.status === 'half_day') {
    return {
      className: 'att-cell-warn',
      short: 'HD',
      title: [`Half day${day.working_minutes != null ? ` (${day.working_minutes}m)` : ''}`, ...(day.warnings || [])].join('\n'),
    }
  }
  if (day.status === 'present') {
    const short = day.missing_out_punch ? 'P?' : day.is_late ? 'P*' : 'P'
    const className = hasWarn ? 'att-cell-warn' : 'att-cell-present'
    const parts = [`Present${day.working_minutes != null ? ` (${Math.floor(day.working_minutes / 60)}h ${day.working_minutes % 60}m)` : ''}`]
    if (day.is_late) parts.push(`Late ${day.late_minutes}m`)
    if (day.warnings?.length) parts.push(...day.warnings)
    return { className, short, title: parts.join('\n') }
  }
  if (day.status === 'weekly_off') {
    return { className: 'att-cell-weekly_off', short: 'WO', title: 'Weekly off' }
  }
  if (day.status === 'holiday') {
    return { className: 'att-cell-holiday', short: 'H', title: 'Holiday' }
  }
  if (day.status === 'absent') {
    return { className: 'att-cell-absent', short: 'A', title: 'Absent' }
  }
  return { className: 'att-cell-skip', short: '—', title: '' }
}

export function cleanCodeMap(codeMap = {}) {
  const out = {}
  for (const [code, workerId] of Object.entries(codeMap)) {
    const k = String(code ?? '').trim()
    if (k && workerId) out[k] = workerId
  }
  return out
}

export function formatCountsCompact(counts) {
  if (!counts) return ''
  const parts = [`${counts.present}P`, `${counts.absent}A`, `${counts.weekly_off}WO`]
  if (counts.half_day) parts.push(`${counts.half_day}HD`)
  if (counts.holiday) parts.push(`${counts.holiday}H`)
  if (counts.skipped) parts.push(`${counts.skipped} skip`)
  return parts.join(' · ')
}
