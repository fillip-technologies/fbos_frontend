import { useEffect, useRef, useState } from 'react'
import { prospectsApi } from '@/features/prospects/api.js'
import { POLL_MAX_ATTEMPTS, pollDelayMs, pollPlan } from '@/features/prospects/rules.js'
import { isAbortError } from '@/shared/api/http.js'

// Collects a mobile number Apollo is still looking for. Checking is free, so it asks again after the time the
// server suggested, at most POLL_MAX_ATTEMPTS times, and stops the moment the person leaves the page. After that
// (or after a failed check) the person can press "Check again": a fresh set of attempts, never an automatic one.
//
// `onResult(answer)` gets every answer; `retryHint` is the server's suggested wait from the reveal that started it.
export default function useMobilePoll({ orgId, prospectId, pending, allowed, retryHint, onResult }) {
  const [state, setState] = useState({ checking: false, attempt: 0, gaveUp: false, error: null })
  const [round, setRound] = useState(0)
  const latest = useRef({ onResult, retryHint })
  latest.current = { onResult, retryHint }

  useEffect(() => {
    if (!pending || !allowed || !orgId || !prospectId) return undefined
    let cancelled = false
    let timer = null
    const controller = new AbortController()
    let attempts = 0

    async function check() {
      if (cancelled) return
      attempts += 1
      setState({ checking: true, attempt: attempts, gaveUp: false, error: null })
      try {
        const answer = await prospectsApi.pollMobile(orgId, prospectId, { signal: controller.signal })
        if (cancelled) return
        latest.current.onResult(answer)
        const plan = pollPlan(answer.phone_status, answer.retry_after_seconds, attempts)
        setState({ checking: false, attempt: attempts, gaveUp: plan.gaveUp, error: null })
        if (plan.wait) timer = setTimeout(check, plan.delayMs)
      } catch (err) {
        if (cancelled || isAbortError(err)) return
        // Stop and say so: the person decides when to ask again.
        setState({ checking: false, attempt: attempts, gaveUp: false, error: err })
      }
    }

    timer = setTimeout(check, pollDelayMs(latest.current.retryHint ?? 3))
    return () => {
      cancelled = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [orgId, prospectId, pending, allowed, round])

  return {
    ...state,
    maxAttempts: POLL_MAX_ATTEMPTS,
    // Waiting for the next check (not running one, not stopped).
    waiting: pending && allowed && !state.checking && !state.gaveUp && !state.error,
    checkAgain: () => {
      setState({ checking: false, attempt: 0, gaveUp: false, error: null })
      setRound((n) => n + 1)
    },
  }
}
