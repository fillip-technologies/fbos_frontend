// Which queries on screen are out of date because someone changed something, and when to read
// them again. Works on useQuery's cache entries:
//   { users, frozen, reads, tracker, promise, startedAt, duration, updatedAt, staleTime, data, error }
//
// - A query is read again at most once per change, spread over JITTER_MS so that many open tabs
//   don't ask the server at the same moment, and never while `blocked()` (someone is typing, a
//   dialog is open, a save is on its way) says no.
// - A slow query rests longer in between: it may take a tenth of the time, not more.
export const JITTER_MS = 600
const RETRY_MS = 500
const MIN_REST_MS = 1000
const MAX_REST_MS = 60_000
// A query that keeps changing (or whose own reading causes changes) slows down.
const BUSY_AFTER = 10
const BUSY_REST_MS = 10_000

export function createLiveQueue({ entries, refetch, blocked, hidden, random = Math.random }) {
  let timer = null
  let due = Infinity

  const onScreen = (entry) => entry.users > 0 && !entry.frozen

  function schedule(ms) {
    const at = Date.now() + ms
    if (at >= due) return // an earlier look is planned
    clearTimeout(timer)
    due = at
    timer = setTimeout(() => {
      due = Infinity
      flush()
    }, ms)
  }

  function rest(entry, now) {
    entry.liveRuns = (entry.liveRuns ?? []).filter((at) => now - at < 60_000)
    const least = entry.liveRuns.length >= BUSY_AFTER ? BUSY_REST_MS : MIN_REST_MS
    const gap = Math.min(MAX_REST_MS, Math.max(least, 10 * (entry.duration ?? 0)))
    return (entry.liveRuns.at(-1) ?? -Infinity) + gap - now
  }

  function flush() {
    if (hidden()) return // resume() comes when the tab is looked at
    const waits = []
    const held = blocked()
    const now = Date.now()
    for (const entry of entries()) {
      if (!entry.changedAt) continue
      if (!onScreen(entry)) {
        entry.updatedAt = 0
        entry.changedAt = 0
      } else if (entry.startedAt > entry.changedAt) {
        entry.changedAt = 0 // read since then, or being read right now
      } else if (held || entry.promise) {
        waits.push(RETRY_MS)
      } else {
        const wait = rest(entry, now)
        if (wait > 0) {
          waits.push(wait)
          continue
        }
        entry.changedAt = 0
        entry.liveRuns.push(now)
        refetch(entry)
      }
    }
    if (waits.length) schedule(Math.min(...waits))
  }

  function markChanged(entry, at) {
    if (entry.startedAt > at) return
    if (onScreen(entry)) entry.changedAt = Math.max(entry.changedAt ?? 0, at)
    else entry.updatedAt = 0 // read again when it is next shown
  }

  return {
    // Something changed at `at`: every query that read it is out of date.
    changed(matches, at) {
      for (const entry of entries()) {
        if ([...(entry.reads ?? []), ...(entry.tracker?.reads ?? [])].some(matches)) markChanged(entry, at)
      }
      schedule(random() * JITTER_MS)
    },
    // Changes may have been missed (the connection was down): all of it is out of date.
    missed() {
      const now = Date.now()
      for (const entry of entries()) markChanged(entry, now)
      schedule(random() * JITTER_MS)
    },
    // The tab is looked at again: what changed meanwhile, and what has simply grown old.
    resume() {
      const now = Date.now()
      for (const entry of entries()) {
        if (onScreen(entry) && !entry.promise && now - entry.updatedAt >= entry.staleTime) entry.changedAt = now
      }
      flush()
    },
    // One query lost its refetch (the page changed its data meanwhile): read it again soon.
    again(entry) {
      entry.changedAt = Date.now()
      schedule(RETRY_MS)
    },
  }
}

// Same content? Then the old object is kept, and nothing on the page renders or resets.
export function sameData(a, b) {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((item, i) => sameData(item, b[i]))
  if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) return false // a file
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameData(a[key], b[key]))
}
