// The live-updates connection: one WebSocket per tab to the gateway, which says what kind of
// thing changed ("tasks in this company"), never the data. If it can't connect, the console
// works as it does without it.
//
// The token goes in the first message, never in the URL, and again whenever it is renewed.
export const LIVE_PATH = '/api/live/v1/ws'

// Close codes of the gateway (routes/live.py).
const SIGNED_OUT = 4401
const REFUSED = new Set([4403, 4404]) // this site may not connect, or it is switched off

const FIRST_RETRY_MS = 1000
const MAX_RETRY_MS = 60_000
const REFUSED_RETRY_MS = 10 * 60_000
const ANSWER_MS = 15_000

export function createLiveConnection({ url, getToken, renewToken, onChanged, onMissed, Socket = WebSocket, random = Math.random }) {
  let socket = null
  let ready = false
  let connectedBefore = false
  let attempts = 0
  let retryTimer = null
  let answerTimer = null
  let stopped = true

  function sendToken() {
    const token = getToken()
    if (!token || socket?.readyState !== 1) return
    socket.send(JSON.stringify({ type: 'auth', token }))
    // The gateway answers "ready". Silence is a connection that died without a word (the laptop slept).
    clearTimeout(answerTimer)
    answerTimer = setTimeout(() => drop(), ANSWER_MS)
  }

  function connect() {
    clearTimeout(retryTimer)
    retryTimer = null
    if (stopped || socket) return
    if (!getToken()) return retryLater()
    let own
    try {
      own = new Socket(url)
    } catch {
      return retryLater()
    }
    socket = own
    ready = false
    own.onopen = () => own === socket && sendToken()
    own.onmessage = (event) => own === socket && receive(event.data)
    own.onclose = (event) => own === socket && lost(event.code)
    // A server that never answers the opening either.
    clearTimeout(answerTimer)
    answerTimer = setTimeout(() => drop(), ANSWER_MS)
  }

  function receive(text) {
    let message
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    clearTimeout(answerTimer)
    if (message.type === 'ready') {
      if (ready) return
      ready = true
      attempts = 0
      if (connectedBefore) onMissed()
      connectedBefore = true
    } else if (message.type === 'changed' && Array.isArray(message.changes)) {
      onChanged(message, Date.now() - (message.age_ms || 0))
    }
  }

  function drop() {
    const old = socket
    if (!old) return
    lost()
    old.close()
  }

  function lost(code) {
    clearTimeout(answerTimer)
    socket = null
    ready = false
    if (!stopped) retryLater(code)
  }

  function retryLater(code) {
    // Spread, so that a gateway restart isn't met by every tab at once.
    const wait = REFUSED.has(code) ? REFUSED_RETRY_MS : Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** attempts)
    attempts += 1
    clearTimeout(retryTimer)
    retryTimer = setTimeout(
      async () => {
        // Only a session that has really ended stops here: the sign-in page then takes over.
        if (code === SIGNED_OUT) await renewToken().catch(() => {})
        connect()
      },
      wait * (0.5 + random())
    )
  }

  return {
    start() {
      stopped = false
      connect()
    },
    stop() {
      stopped = true
      clearTimeout(retryTimer)
      clearTimeout(answerTimer)
      const old = socket
      socket = null
      ready = false
      connectedBefore = false
      attempts = 0
      old?.close()
    },
    // A new token, or the tab is looked at again: tells the gateway, and shows whether it is still there.
    renew: sendToken,
  }
}
