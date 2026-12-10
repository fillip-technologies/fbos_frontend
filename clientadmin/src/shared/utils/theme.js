// Light / dark theme. The choice ('light' | 'dark' | 'system') is kept in localStorage; with
// nothing saved the app is light. index.html applies the saved choice before the first paint
// (keep its inline script in step with resolve() below), so a dark page never flashes white.
import { useCallback, useEffect, useSyncExternalStore } from 'react'

export const THEME_KEY = 'fbos_theme'
export const THEMES = ['light', 'dark', 'system']
const DEFAULT = 'light'
const META_COLORS = { light: '#081C2E', dark: '#050f1a' }

const listeners = new Set()
const darkQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function readChoice() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    return THEMES.includes(saved) ? saved : DEFAULT
  } catch {
    return DEFAULT
  }
}

/** The theme actually shown for a choice: 'system' follows the computer's setting. */
export function resolve(choice) {
  if (choice === 'system') return darkQuery?.matches ? 'dark' : 'light'
  return choice === 'dark' ? 'dark' : 'light'
}

function apply(choice) {
  const theme = resolve(choice)
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLORS[theme])
}

let current = typeof window !== 'undefined' ? readChoice() : DEFAULT

export function setTheme(choice) {
  current = THEMES.includes(choice) ? choice : DEFAULT
  try {
    localStorage.setItem(THEME_KEY, current)
  } catch {
    // Not remembered across visits; the switch still works for this one.
  }
  apply(current)
  listeners.forEach((fn) => fn())
}

function subscribe(fn) {
  listeners.add(fn)
  const onSystem = () => {
    if (current === 'system') {
      apply(current)
      fn()
    }
  }
  // Another tab changed the theme.
  const onStorage = (e) => {
    if (e.key === THEME_KEY) {
      current = readChoice()
      apply(current)
      fn()
    }
  }
  darkQuery?.addEventListener?.('change', onSystem)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(fn)
    darkQuery?.removeEventListener?.('change', onSystem)
    window.removeEventListener('storage', onStorage)
  }
}

const getSnapshot = () => `${current}:${resolve(current)}`

/** { choice, theme, setTheme, toggle }: `theme` is what is shown ('light' | 'dark'). */
export function useTheme() {
  const snap = useSyncExternalStore(subscribe, getSnapshot, () => `${DEFAULT}:light`)
  const [choice, theme] = snap.split(':')
  useEffect(() => {
    apply(current)
  }, [])
  const toggle = useCallback(() => setTheme(resolve(current) === 'dark' ? 'light' : 'dark'), [])
  return { choice, theme, setTheme, toggle }
}
