export const CLIPBOARD_TTL_MS = 30_000

let activeWipeTimer = null
let activeClearTimeout = clearTimeout

// Copies a revealed secret and wipes the clipboard after 30s if it still holds the copied value.
// Timer lives at module scope so closing the drawer immediately after copying still wipes on time.
export async function copyAndScheduleWipe(
  value,
  {
    clipboard = globalThis.navigator?.clipboard,
    delayMs = CLIPBOARD_TTL_MS,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
  } = {},
) {
  if (!value || !clipboard?.writeText) return false
  await clipboard.writeText(value)
  if (activeWipeTimer !== null) {
    activeClearTimeout(activeWipeTimer)
  }
  activeClearTimeout = clearTimeoutFn
  activeWipeTimer = setTimeoutFn(() => {
    activeWipeTimer = null
    if (!clipboard?.readText || !clipboard?.writeText) return
    clipboard
      .readText()
      .then((current) => {
        if (current === value) return clipboard.writeText('')
        return undefined
      })
      .catch(() => {})
  }, delayMs)
  return true
}

export function resetClipboardWipeForTest(clearTimeoutFn = clearTimeout) {
  if (activeWipeTimer !== null) {
    clearTimeoutFn(activeWipeTimer)
    activeWipeTimer = null
  }
}
