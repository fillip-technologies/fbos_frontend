import { useCallback, useState } from 'react'
import { normalizeLayout } from '@/features/ceo/layout.js'

const keyOf = (userId) => `fbos_mis_layout:${userId ?? 'anyone'}`

function read(userId) {
  try {
    return normalizeLayout(JSON.parse(localStorage.getItem(keyOf(userId)) || 'null'))
  } catch {
    return normalizeLayout(null)
  }
}

// The person's MIS layout (which cards show, in what order), kept in this browser only: nothing is sent to
// the server, so another browser starts from the standard layout.
export default function useMisLayout(userId) {
  const [state, setState] = useState(() => ({ userId, layout: read(userId) }))
  // Another person signing in on this tab reads their own layout.
  const layout = state.userId === userId ? state.layout : read(userId)
  const setLayout = useCallback((next) => {
    setState({ userId, layout: next })
    try {
      localStorage.setItem(keyOf(userId), JSON.stringify(next))
    } catch {
      /* storage full or blocked: the change lasts until the page is left */
    }
  }, [userId])
  return [layout, setLayout]
}
