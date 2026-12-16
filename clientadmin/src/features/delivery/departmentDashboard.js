// Pure helpers for the department dashboard (Workload and Time limits tabs). No imports; tested in
// tests/department_dashboard.test.mjs.

export const DEPARTMENT_TABS = [
  { key: 'workload', label: 'Workload' },
  { key: 'time-limits', label: 'Time limits' },
]

export const DEPARTMENT_PERIODS = [
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'this_quarter', label: 'This quarter' },
  { key: 'last_90', label: 'Last 90 days' },
  { key: 'custom', label: 'Custom' },
]

const DAY_MS = 86_400_000
const pad = (n) => String(n).padStart(2, '0')
const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseIso = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

// Date window sent as `from` / `to` (YYYY-MM-DD in local time), plus `weeks` and `doneDays` for /tasks/stats
// (`endsToday`: false when the period ended before today, so stats' done count runs past it).
export function periodRange(key, custom = {}, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let start
  let end = today
  if (key === 'last_month') {
    start = new Date(today.getFullYear(), today.getMonth() - 1, 1)
    end = new Date(today.getFullYear(), today.getMonth(), 0)
  } else if (key === 'this_quarter') {
    start = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1)
  } else if (key === 'last_90') {
    start = new Date(today)
    start.setDate(start.getDate() - 89)
  } else if (key === 'custom') {
    const cFrom = parseIso(custom.from)
    const cTo = parseIso(custom.to)
    if (cFrom && cTo) {
      start = cFrom <= cTo ? cFrom : cTo
      end = cFrom <= cTo ? cTo : cFrom
    } else {
      start = new Date(today.getFullYear(), today.getMonth(), 1)
    }
  } else {
    start = new Date(today.getFullYear(), today.getMonth(), 1)
  }
  const days = Math.max(1, Math.min(366, Math.round((end - start) / DAY_MS) + 1))
  const weeks = Math.min(26, Math.max(4, Math.ceil(days / 7)))
  // /tasks/stats counts work done in the last N days up to now (at most 365), not in a window:
  // a period that ended before today is counted from its first day up to today.
  const doneDays = Math.max(1, Math.min(365, Math.round((today - start) / DAY_MS) + 1))
  const endsToday = end >= today
  return { from: toIso(start), to: toIso(end), days, weeks, doneDays, endsToday }
}

// `rootId` and every unit under it, breadth-first.
export function subtreeIds(units, rootId) {
  if (!rootId) return []
  const ids = [rootId]
  for (let i = 0; i < ids.length; i += 1) {
    for (const u of units) {
      if (u.parent_id === ids[i] && !ids.includes(u.id)) ids.push(u.id)
    }
  }
  return ids
}

export function directChildUnits(units, rootId) {
  return (units ?? [])
    .filter((u) => u.parent_id === rootId)
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
}

// Which direct child of `rootId` owns `unitId` (walking up parent_id); returns `rootId` for tasks
// directly on `rootId` itself (or unknown units).
export function childBucketFor(units, rootId, unitId) {
  if (!unitId || unitId === rootId) return rootId
  const byId = new Map((units ?? []).map((u) => [u.id, u]))
  const seen = new Set()
  let cur = byId.get(unitId)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    if (cur.parent_id === rootId) return cur.id
    if (cur.id === rootId) return rootId
    cur = byId.get(cur.parent_id)
  }
  return rootId
}

// Groups `/tasks/stats` `units[]` up to direct children of `rootId`.
// Includes every direct child (even 0-count), plus a "Direct" row only if the picked unit holds tasks directly.
export function rollupWorkloadByChild(units, rootId, rootName, statsUnits = []) {
  const children = directChildUnits(units, rootId)
  const buckets = new Map()
  for (const child of children) {
    buckets.set(child.id, {
      id: child.id,
      name: child.name,
      isDirect: false,
      todo: 0,
      in_progress: 0,
      in_review: 0,
      blocked: 0,
      on_hold: 0,
      open: 0,
      overdue: 0,
      done_recent: 0,
    })
  }
  const direct = {
    id: rootId,
    name: children.length ? `${rootName} (direct)` : rootName,
    isDirect: true,
    todo: 0,
    in_progress: 0,
    in_review: 0,
    blocked: 0,
    on_hold: 0,
    open: 0,
    overdue: 0,
    done_recent: 0,
  }
  for (const row of statsUnits) {
    const bucketId = childBucketFor(units, rootId, row.unit_id)
    const target = bucketId === rootId ? direct : buckets.get(bucketId) ?? direct
    for (const key of ['todo', 'in_progress', 'in_review', 'blocked', 'on_hold', 'open', 'overdue', 'done_recent']) {
      target[key] += Number(row[key] ?? 0)
    }
  }
  const rows = [...buckets.values()]
  if (direct.open > 0 || direct.done_recent > 0 || rows.length === 0) rows.push(direct)
  return rows.sort((a, b) => b.open - a.open || b.overdue - a.overdue || b.done_recent - a.done_recent || a.name.localeCompare(b.name))
}

// One row per person from `/tasks/stats` `people[]`, team members, and capacity utilization.
export function workloadRowsFromStats(members = [], statsPeople = [], utilization = []) {
  const counts = new Map(statsPeople.filter((p) => p.user_id).map((p) => [p.user_id, p]))
  const ids = new Map(members.map((m) => [m.id, m.name]))
  for (const p of statsPeople) {
    if (p.user_id && !ids.has(p.user_id)) ids.set(p.user_id, null)
  }
  const booked = new Map(utilization.filter((u) => u.user?.id).map((u) => [u.user.id, u.planned_pct]))
  return [...ids]
    .map(([id, name]) => {
      const c = counts.get(id)
      return {
        id,
        name,
        open: c?.open ?? 0,
        overdue: c?.overdue ?? 0,
        todo: c?.todo ?? 0,
        inProgress: c?.in_progress ?? 0,
        inReview: c?.in_review ?? 0,
        blocked: c?.blocked ?? 0,
        onHold: c?.on_hold ?? 0,
        done: c?.done_recent ?? 0,
        now: c?.current_task ?? null,
        booked: booked.get(id) ?? null,
      }
    })
    .sort((a, b) => b.open - a.open || b.overdue - a.overdue || b.done - a.done)
}

export function loadLevel(pct) {
  if (pct === null || pct === undefined) return null
  if (pct > 90) return { key: 'over', label: 'Overloaded' }
  if (pct > 75) return { key: 'high', label: 'High' }
  return { key: 'normal', label: 'Normal' }
}

// ---------- Time limits helpers ----------

export function emptyClockCounts() {
  return {
    open_running: 0,
    open_at_risk: 0,
    open_breached: 0,
    open_paused: 0,
    met: 0,
    missed: 0,
    met_pct: null,
    no_limit: 0,
  }
}

export function mergeClockCounts(list = []) {
  const out = emptyClockCounts()
  for (const c of list) {
    if (!c) continue
    out.open_running += Number(c.open_running ?? 0)
    out.open_at_risk += Number(c.open_at_risk ?? 0)
    out.open_breached += Number(c.open_breached ?? 0)
    out.open_paused += Number(c.open_paused ?? 0)
    out.met += Number(c.met ?? 0)
    out.missed += Number(c.missed ?? 0)
    out.no_limit += Number(c.no_limit ?? 0)
  }
  const closed = out.met + out.missed
  out.met_pct = closed > 0 ? Math.round((out.met / closed) * 1000) / 10 : null
  return out
}

export function hasAnyTimeLimit(summary) {
  if (!summary) return false
  const hasClock = (c) =>
    Boolean(c && (c.open_running + c.open_at_risk + c.open_breached + c.open_paused + c.met + c.missed > 0))
  return hasClock(summary.resolution) || hasClock(summary.response)
}

export function openClockTotal(clock) {
  if (!clock) return 0
  return Number(clock.open_running ?? 0) + Number(clock.open_at_risk ?? 0) + Number(clock.open_breached ?? 0) + Number(clock.open_paused ?? 0)
}

export function formatClockRate(clock) {
  const c = clock ?? emptyClockCounts()
  const closed = Number(c.met ?? 0) + Number(c.missed ?? 0)
  return {
    pctText: c.met_pct === null || c.met_pct === undefined ? '—' : `${Math.round(c.met_pct * 10) / 10}%`,
    detailText: closed > 0 ? `${c.met} met · ${c.missed} missed` : 'Nothing finished in this period',
    noLimitText: `No time limit: ${c.no_limit ?? 0}`,
  }
}

export function rollupTimeLimitsByChild(units, rootId, rootName, timeLimitUnits = []) {
  const children = directChildUnits(units, rootId)
  const resBuckets = new Map()
  const respBuckets = new Map()
  for (const child of children) {
    resBuckets.set(child.id, [])
    respBuckets.set(child.id, [])
  }
  const directRes = []
  const directResp = []
  for (const row of timeLimitUnits) {
    const bucketId = childBucketFor(units, rootId, row.unit_id)
    if (bucketId !== rootId && resBuckets.has(bucketId)) {
      resBuckets.get(bucketId).push(row.resolution)
      respBuckets.get(bucketId).push(row.response)
    } else {
      directRes.push(row.resolution)
      directResp.push(row.response)
    }
  }
  const rows = children.map((child) => ({
    id: child.id,
    name: child.name,
    isDirect: false,
    resolution: mergeClockCounts(resBuckets.get(child.id)),
    response: mergeClockCounts(respBuckets.get(child.id)),
  }))
  const directRow = {
    id: rootId,
    name: children.length ? `${rootName} (direct)` : rootName,
    isDirect: true,
    resolution: mergeClockCounts(directRes),
    response: mergeClockCounts(directResp),
  }
  const directTotal =
    openClockTotal(directRow.resolution) + directRow.resolution.met + directRow.resolution.missed + directRow.resolution.no_limit
  if (directTotal > 0 || rows.length === 0) rows.push(directRow)

  return rows.sort((a, b) => {
    const ra = a.resolution
    const rb = b.resolution
    if (rb.open_breached !== ra.open_breached) return rb.open_breached - ra.open_breached
    const aNull = ra.met_pct === null || ra.met_pct === undefined
    const bNull = rb.met_pct === null || rb.met_pct === undefined
    if (aNull !== bNull) return aNull ? 1 : -1
    if (!aNull && ra.met_pct !== rb.met_pct) return ra.met_pct - rb.met_pct
    if (rb.open_at_risk !== ra.open_at_risk) return rb.open_at_risk - ra.open_at_risk
    return a.name.localeCompare(b.name)
  })
}
