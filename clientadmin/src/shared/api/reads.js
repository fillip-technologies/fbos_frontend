// What each cached query read, and whether a write is on its way.
//
// useQuery gives every fetch its own AbortSignal and the fetcher passes it to the API call, so
// the signal says which query a request belongs to. http.js notes each read here, and live
// updates (live.js) use that to find the queries a change concerns. A fetcher that drops the
// signal still works, but its query never updates by itself.
const trackers = new WeakMap()

// `quiet`: a refetch nobody asked for (someone else changed something): no progress bar.
export function trackReads(signal, { quiet = false } = {}) {
  const tracker = { reads: [], quiet }
  trackers.set(signal, tracker)
  return tracker
}

export function noteRead(signal, path, organizationId) {
  const tracker = signal && trackers.get(signal)
  if (tracker) tracker.reads.push({ path, organizationId: organizationId ?? null })
}

export const isQuietRead = (signal) => Boolean(signal && trackers.get(signal)?.quiet)

let writes = 0

export function writeStarted() {
  writes += 1
}

export function writeFinished() {
  writes = Math.max(0, writes - 1)
}

export const writesInFlight = () => writes
