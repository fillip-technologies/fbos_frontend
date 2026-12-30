import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { keepAllowedPins, pinsStorageKey, togglePin } from '@/app/workspaces.js'

const RAIL_KEY = 'fbos_sidebar_rail'
const GROUPS_KEY = 'fbos_nav_groups'
const NARROW_QUERY = '(max-width: 960px)'
const HOVER_DELAY_MS = 70

function readRail() {
  try {
    return localStorage.getItem(RAIL_KEY) === '1'
  } catch {
    return false
  }
}

function writeRail(collapsed) {
  try {
    localStorage.setItem(RAIL_KEY, collapsed ? '1' : '0')
  } catch {
    // Storage unavailable; the toggle still works in memory.
  }
}

function readGroups() {
  try {
    const raw = JSON.parse(localStorage.getItem(GROUPS_KEY) || '{}')
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch {
    return {}
  }
}

function writeGroups(next) {
  try {
    localStorage.setItem(GROUPS_KEY, JSON.stringify(next))
  } catch {
    // Storage unavailable.
  }
}

function readPins(userId) {
  try {
    const raw = JSON.parse(localStorage.getItem(pinsStorageKey(userId)) || '[]')
    return Array.isArray(raw) ? raw.filter((p) => typeof p === 'string') : []
  } catch {
    return []
  }
}

function writePins(userId, pins) {
  try {
    localStorage.setItem(pinsStorageKey(userId), JSON.stringify(pins))
  } catch {
    // Storage unavailable.
  }
}

function readIsNarrow() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(NARROW_QUERY).matches
}

// Holds all client-side state for the multi-level workspace menu.
export default function useWorkspaceState({ userId, workspaces, activeWorkspace, activeSection, currentPath, pathname }) {
  const [rail, setRail] = useState(readRail)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isNarrow, setIsNarrow] = useState(readIsNarrow)
  const [foldedGroups, setFoldedGroups] = useState(readGroups)
  const [rawPins, setRawPins] = useState(() => readPins(userId))

  // Preview state: hovering or focusing a rail icon shows that section in the panel.
  const [previewSectionId, setPreviewSectionId] = useState(null)
  const [peekOpen, setPeekOpen] = useState(false)

  // Inside the mobile drawer, tapping a workspace tab or rail icon switches what is shown
  // without navigating away from the current page.
  const [drawerWsId, setDrawerWsId] = useState(null)
  const [drawerSecId, setDrawerSecId] = useState(null)

  const hoverTimerRef = useRef(null)
  const lastPageRef = useRef({})
  const menuBtnRef = useRef(null)

  // Keep user-scoped pins in sync if the signed-in user changes.
  useEffect(() => {
    setRawPins(readPins(userId))
  }, [userId])

  // Track narrow breakpoint.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mq = window.matchMedia(NARROW_QUERY)
    const onChange = (e) => {
      setIsNarrow(e.matches)
      if (!e.matches) setDrawerOpen(false)
    }
    setIsNarrow(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  // Remember the last page visited inside each workspace during this session.
  useEffect(() => {
    if (activeWorkspace && currentPath) {
      lastPageRef.current[activeWorkspace.id] = currentPath
    }
  }, [activeWorkspace, currentPath])

  // On route change, close the mobile drawer, peek panel and hover preview.
  useEffect(() => {
    setDrawerOpen(false)
    setPeekOpen(false)
    setPreviewSectionId(null)
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }, [pathname])

  // Reset mobile drawer selection when opened.
  useEffect(() => {
    if (drawerOpen) {
      setDrawerWsId(activeWorkspace?.id ?? null)
      setDrawerSecId(activeSection?.id ?? null)
    }
  }, [drawerOpen, activeWorkspace?.id, activeSection?.id])

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false)
    requestAnimationFrame(() => menuBtnRef.current?.focus())
  }, [])

  const toggleDrawer = useCallback(() => {
    setDrawerOpen((prev) => {
      if (prev) requestAnimationFrame(() => menuBtnRef.current?.focus())
      return !prev
    })
  }, [])

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }, [])

  useEffect(() => clearHoverTimer, [clearHoverTimer])

  const toggleRail = useCallback(() => {
    clearHoverTimer()
    setPreviewSectionId(null)
    setPeekOpen(false)
    setRail((prev) => {
      const next = !prev
      writeRail(next)
      return next
    })
  }, [clearHoverTimer])

  // Ctrl/Cmd+B toggles collapse, Escape closes mobile drawer or collapsed peek panel.
  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return
        e.preventDefault()
        toggleRail()
        return
      }
      if (e.key === 'Escape') {
        if (drawerOpen) {
          closeDrawer()
        } else if (rail && peekOpen) {
          setPeekOpen(false)
          setPreviewSectionId(null)
          if (document.activeElement?.closest?.('.sidebar')) {
            document.activeElement.blur()
          }
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleRail, drawerOpen, closeDrawer, rail, peekOpen])

  const handleRailSectionHover = useCallback(
    (sectionId) => {
      if (isNarrow) return
      clearHoverTimer()
      hoverTimerRef.current = setTimeout(() => {
        hoverTimerRef.current = null
        setPreviewSectionId(sectionId)
        if (rail) setPeekOpen(true)
      }, HOVER_DELAY_MS)
    },
    [isNarrow, clearHoverTimer, rail],
  )

  const handleRailSectionFocus = useCallback(
    (sectionId) => {
      if (isNarrow) return
      clearHoverTimer()
      setPreviewSectionId(sectionId)
      if (rail) setPeekOpen(true)
    },
    [isNarrow, clearHoverTimer, rail],
  )

  const handleRailToggleEnter = useCallback(() => {
    if (isNarrow) return
    clearHoverTimer()
    setPreviewSectionId(null)
    if (rail) setPeekOpen(false)
  }, [isNarrow, clearHoverTimer, rail])

  const handleShellPointerLeave = useCallback(() => {
    if (isNarrow) return
    clearHoverTimer()
    setPreviewSectionId(null)
    if (rail) setPeekOpen(false)
  }, [isNarrow, clearHoverTimer, rail])

  const handleShellBlur = useCallback(
    (e) => {
      if (isNarrow) return
      if (e.currentTarget.contains(e.relatedTarget)) return
      clearHoverTimer()
      setPreviewSectionId(null)
      if (rail) setPeekOpen(false)
    },
    [isNarrow, clearHoverTimer, rail],
  )

  const allowedPaths = useMemo(
    () => new Set(workspaces.flatMap((ws) => ws.items.map((item) => item.to))),
    [workspaces],
  )

  const pins = useMemo(() => keepAllowedPins(rawPins, allowedPaths), [rawPins, allowedPaths])

  const handleTogglePin = useCallback(
    (path) => {
      setRawPins((prev) => {
        const next = togglePin(prev, path)
        writePins(userId, next)
        return next
      })
    },
    [userId],
  )

  const toggleGroup = useCallback((groupKey) => {
    setFoldedGroups((prev) => {
      const next = { ...prev, [groupKey]: !prev[groupKey] }
      writeGroups(next)
      return next
    })
  }, [])

  const targetPathForWorkspace = useCallback(
    (ws) => {
      const remembered = lastPageRef.current[ws.id]
      if (remembered && ws.items.some((item) => item.to === remembered)) {
        return remembered
      }
      return ws.items[0]?.to || '/'
    },
    [],
  )

  // Determine which workspace and section are currently displayed in the rail + panel.
  const shownWorkspace = useMemo(() => {
    if (isNarrow && drawerOpen && drawerWsId) {
      return workspaces.find((ws) => ws.id === drawerWsId) || activeWorkspace
    }
    return activeWorkspace
  }, [isNarrow, drawerOpen, drawerWsId, workspaces, activeWorkspace])

  const shownSection = useMemo(() => {
    if (!shownWorkspace) return null
    if (isNarrow && drawerOpen) {
      if (drawerSecId) {
        const found = shownWorkspace.sections.find((sec) => sec.id === drawerSecId)
        if (found) return found
      }
      return activeSection && shownWorkspace.sections.includes(activeSection)
        ? activeSection
        : shownWorkspace.sections[0] || null
    }
    if (previewSectionId) {
      const found = shownWorkspace.sections.find((sec) => sec.id === previewSectionId)
      if (found) return found
    }
    if (activeSection && shownWorkspace.sections.includes(activeSection)) {
      return activeSection
    }
    return shownWorkspace.sections[0] || null
  }, [isNarrow, drawerOpen, drawerSecId, previewSectionId, shownWorkspace, activeSection])

  const selectDrawerWorkspace = useCallback((wsId) => {
    setDrawerWsId(wsId)
    const ws = workspaces.find((w) => w.id === wsId)
    setDrawerSecId(ws?.sections[0]?.id ?? null)
  }, [workspaces])

  const selectDrawerSection = useCallback((secId) => {
    setDrawerSecId(secId)
  }, [])

  return {
    rail,
    toggleRail,
    drawerOpen,
    setDrawerOpen,
    closeDrawer,
    toggleDrawer,
    isNarrow,
    menuBtnRef,
    peekOpen,
    shownWorkspace,
    shownSection,
    previewSectionId,
    handleRailSectionHover,
    handleRailSectionFocus,
    handleRailToggleEnter,
    handleShellPointerLeave,
    handleShellBlur,
    pins,
    handleTogglePin,
    foldedGroups,
    toggleGroup,
    targetPathForWorkspace,
    selectDrawerWorkspace,
    selectDrawerSection,
  }
}
