import { useEffect } from 'react'
import { createLiveConnection, LIVE_PATH } from '@/shared/api/live.js'
import { concerns } from '@/shared/api/liveMatch.js'
import { getAccessToken, onSessionChange, refreshSession } from '@/shared/api/session.js'
import { liveQueue } from '@/shared/api/useQuery.js'

// Keeps what is on screen up to date while someone is signed in: when another person (or a
// background job) changes something, the queries that read it are fetched again; so is what has
// grown old when the tab is looked at again. Mount it once (Layout).
export function useLiveUpdates() {
  useEffect(() => {
    const url = `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}${LIVE_PATH}`
    const connection = createLiveConnection({
      url,
      getToken: getAccessToken,
      renewToken: refreshSession,
      onChanged: (message, at) => liveQueue.changed((read) => concerns(message, read), at),
      onMissed: () => liveQueue.missed(),
    })
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      connection.renew()
      liveQueue.resume()
    }
    const stopListening = onSessionChange((event) => {
      if (event.type !== 'logout') connection.renew()
    })
    document.addEventListener('visibilitychange', onVisible)
    connection.start()
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      stopListening()
      connection.stop()
    }
  }, [])
}
