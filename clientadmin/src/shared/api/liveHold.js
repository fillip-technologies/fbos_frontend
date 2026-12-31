import { useEffect } from 'react'
import { writesInFlight } from '@/shared/api/reads.js'

// When the page must not change under someone's hands: while they type, drag something, have a
// dialog with fields open, or a save is on its way (a read overtaking it would bring the old
// values back for a moment).
const TYPING_MS = 2500
const OPEN_FORM = ['dialog[open]', '[role="dialog"][aria-modal="true"]']
  .flatMap((dialog) => ['form', 'input', 'select', 'textarea'].map((field) => `${dialog} ${field}`))
  .join(',')

let typedAt = 0
let dragging = false
let editors = 0

if (typeof document !== 'undefined') {
  document.addEventListener('input', () => { typedAt = Date.now() }, true)
  document.addEventListener('dragstart', () => { dragging = true }, true)
  for (const type of ['dragend', 'drop']) document.addEventListener(type, () => { dragging = false }, true)
}

export function pageIsBusy() {
  return editors > 0 || dragging || writesInFlight() > 0 || Date.now() - typedAt < TYPING_MS || document.querySelector(OPEN_FORM) !== null
}

// For a form on the page itself (dialogs are noticed without it): while `editing`, live updates
// wait, and come in when it ends. Otherwise the record under the form would move on: its fields
// would be filled again, or a save would send the newest version with old values and silently
// undo someone else's change.
export function useHoldLive(editing = true) {
  useEffect(() => {
    if (!editing) return undefined
    editors += 1
    return () => {
      editors -= 1
    }
  }, [editing])
}
