import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { hasAccess } from '@/features/auth/access.js'
import '@/features/approvals/approvals.css'
import useApprovals from '@/features/approvals/useApprovals.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import useProspecting from '@/features/prospects/useProspecting.js'
import { navItemOpen } from '@/features/prospects/access.js'
import NotificationBell, { NotificationLink } from '@/features/notifications/components/NotificationBell.jsx'
import { useUnreadCountPolling } from '@/features/notifications/hooks.js'
import CommandPalette, { rememberPage, shortcutLabel, usePaletteShortcut } from '@/app/layout/CommandPalette.jsx'
import { CREATE_ACTIONS, NAV_ITEMS, navItemFor, navSections } from '@/app/navigation.jsx'
import NewMenu from '@/app/layout/NewMenu.jsx'
import HeaderCheckIn from '@/features/people/components/HeaderCheckIn.jsx'
import { WORK_TABS, sidebarRows } from '@/app/settingsMenu.js'
import { preloadPage } from '@/app/pages.js'
import { PageSkeleton } from '@/shared/components/Skeleton.jsx'
import TopProgress from '@/shared/components/TopProgress.jsx'
import EnvFlag from '@/app/layout/EnvFlag.jsx'
import { useTheme } from '@/shared/utils/theme.js'
import ErrorBoundary from '@/shared/components/ErrorBoundary.jsx'
import '@/app/layout/sidebar-rail.css'
import fillipMark from '@/assets/brand/fillip-mark.png'

// { [sectionId]: true (open) | false (folded) }; sections without an entry use their default.
const SECTIONS_KEY = 'fbos_nav_sections'
const LEGACY_COLLAPSED_KEY = 'fbos_nav_collapsed'
// Whether the whole sidebar is folded to its icon rail (wide screens only).
const RAIL_KEY = 'fbos_sidebar_rail'

const svg = (children, size = 16) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)
const ICONS = {
  search: svg(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>),
  chevron: svg(<path d="M9 6l6 6-6 6" />, 12),
  signOut: svg(<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></>),
  menu: svg(<><path d="M4 7h16M4 12h16M4 17h10" /></>, 20),
  rail: svg(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>, 18),
  sun: svg(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>),
  moon: svg(<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />),
  user: svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>),
  bell: svg(<><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>),
}

function Brand() {
  return (
    <div className="sidebar-brand">
      <img className="brand-mark" src={fillipMark} alt="" />
      <span className="brand-word">
        Growth Management
        <small>by Fillip Technologies</small>
      </span>
    </div>
  )
}

function initials(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '·'
}

function readRail() {
  try {
    return localStorage.getItem(RAIL_KEY) === '1'
  } catch {
    return false
  }
}

function readOpenState() {
  try {
    const saved = JSON.parse(localStorage.getItem(SECTIONS_KEY) || 'null')
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved
    // Before sections had defaults, only the folded ones were kept.
    const legacy = JSON.parse(localStorage.getItem(LEGACY_COLLAPSED_KEY) || '[]')
    return Array.isArray(legacy) ? Object.fromEntries(legacy.map((id) => [id, false])) : {}
  } catch {
    return {}
  }
}

// The third crumb on a page below a list: a new record, or one record.
function subPageLabel(pathname, item) {
  if (!item || pathname === item.to) return null
  if (item.to === '/prospects') {
    const named = { '/prospects/find': 'Find people', '/prospects/runs': 'Runs', '/prospects/results': 'Results' }[pathname]
    if (named) return named
  }
  if (item.to === '/people/payroll') {
    const parts = pathname.slice(item.to.length).split('/').filter(Boolean)
    if (parts[0] === 'rules') return 'Late rules'
    if (parts.length === 1) return 'Run review'
    if (parts.length >= 2) return 'Employee payslip'
  }
  return pathname.endsWith('/new') ? 'New' : 'Details'
}

const today = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

// The console's frame with placeholders, shown while the session is restored on load
// (a token refresh that can take a few seconds) so the page never sits blank.
export function LayoutSkeleton() {
  return (
    <div className="app-shell with-sidebar">
      <TopProgress />
      <aside className="sidebar" aria-hidden="true">
        <Brand />
        <div className="sidebar-nav">
          {[70, 55, 80, 62, 48, 74].map((w, i) => (
            <span key={i} className="skeleton sidebar-skeleton" style={{ width: `${w}%` }} />
          ))}
        </div>
      </aside>
      <div className="content">
        <main className="container">
          <PageSkeleton />
        </main>
      </div>
    </div>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false) // off-canvas sidebar on small screens
  const [palette, setPalette] = useState(false)
  const [openState, setOpenState] = useState(readOpenState)
  const [rail, setRail] = useState(readRail)
  const mainRef = useRef(null)
  const firstRender = useRef(true)
  useUnreadCountPolling()
  usePaletteShortcut(setPalette)

  const { available: prospecting } = useProspecting()
  const items = useMemo(() => NAV_ITEMS.filter((item) => navItemOpen(item, user, { prospecting })), [user, prospecting])
  const sections = useMemo(() => navSections(items), [items])
  const approvals = useApprovals()
  const current = navItemFor(items, location.pathname)
  const currentSection = current ? sections.find((s) => s.items.includes(current)) : null
  const creates = useMemo(() => CREATE_ACTIONS.filter((a) => hasAccess(user, a.access)), [user])
  const canOpen = useCallback((to) => items.some((i) => i.to === to), [items])
  const subPage = subPageLabel(location.pathname, current)
  const workTabs = current && !subPage && WORK_TABS.some(([to]) => to === current.to) ? WORK_TABS.filter(([to]) => canOpen(to)) : []

  // Each navigation: close the drawer, start at the top, remember the page, and ease the new page in.
  useEffect(() => {
    setOpen(false)
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    window.scrollTo({ top: 0 })
    const main = mainRef.current
    if (!main?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    main.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    )
  }, [location.pathname])

  useEffect(() => {
    if (current) rememberPage(current.to)
  }, [current])

  const toggleRail = useCallback(() => {
    setRail((prev) => {
      try {
        localStorage.setItem(RAIL_KEY, prev ? '0' : '1')
      } catch {
        // Not remembered across visits; the toggle still works.
      }
      return !prev
    })
  }, [])

  // Ctrl/Cmd + B folds and unfolds the sidebar, as in most editors.
  useEffect(() => {
    function onKey(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'b') return
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      toggleRail()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleRail])

  function toggleSection(section, isOpen) {
    setOpenState((prev) => {
      const next = { ...prev, [section.id]: !isOpen }
      try {
        localStorage.setItem(SECTIONS_KEY, JSON.stringify(next))
      } catch {
        // Not remembered across visits; the toggle still works.
      }
      return next
    })
  }

  const { theme, toggle: toggleTheme } = useTheme()
  const nextTheme = theme === 'dark' ? 'light' : 'dark'

  const handleLogout = useCallback(async () => {
    await logout()
    navigate('/login', { replace: true })
  }, [logout, navigate])

  const extras = useMemo(
    () => [
      { id: 'profile', label: 'My profile', hint: 'Account', icon: ICONS.user, run: () => navigate('/profile') },
      { id: 'notifications', label: 'Notifications', hint: 'Account', icon: ICONS.bell, run: () => navigate('/notifications') },
      { id: 'theme', label: `Switch to ${nextTheme} theme`, hint: 'Appearance', icon: nextTheme === 'dark' ? ICONS.moon : ICONS.sun, run: toggleTheme },
      { id: 'signout', label: 'Sign out', hint: 'Account', icon: ICONS.signOut, run: handleLogout },
    ],
    [navigate, handleLogout, nextTheme, toggleTheme],
  )

  const showHeaders = items.length > 6
  // Someone who can open many pages starts with the rest folded, so the menu fits on one screen.
  const longMenu = items.length > 25
  const startsOpen = (section) => (longMenu ? Boolean(section.startsOpen) : !section.openFor || hasAccess(user, section.openFor))

  return (
    <div className={`app-shell with-sidebar${open ? ' sidebar-open' : ''}${rail ? ' sidebar-rail' : ''}`}>
      <TopProgress />
      <EnvFlag />
      <aside className="sidebar" aria-label="Main navigation">
        <Brand />
        <button type="button" className="sidebar-search" onClick={() => setPalette(true)}>
          {ICONS.search}
          <span>Search anything…</span>
          <kbd>{shortcutLabel}</kbd>
        </button>
        <nav className="sidebar-nav">
          {sections.map((section) => {
            const isOpen = rail || !showHeaders || section === currentSection || (openState[section.id] ?? startsOpen(section))
            const rows = sidebarRows(section.items, section.groups)
            return (
              <div key={section.id} className={`nav-section${isOpen ? ' open' : ''}`}>
                {showHeaders && (
                  <button
                    type="button"
                    className="nav-section-head"
                    aria-expanded={isOpen}
                    title={section.hint}
                    onClick={() => toggleSection(section, isOpen)}
                    onMouseEnter={() => section.items.forEach((i) => preloadPage(i.to))}
                  >
                    <span>{section.label}</span>
                    <span className="nav-section-count">{rows.filter((row) => !row.heading).length}</span>
                    <span className="nav-section-chevron">{ICONS.chevron}</span>
                  </button>
                )}
                <div className="nav-section-items">
                  <div>
                    {rows.map(({ heading, item, label, paths }) => heading ? (
                      <p key={heading} className="nav-subhead">{heading}</p>
                    ) : (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.end}
                        // A folded entry stays lit on any of its pages.
                        className={({ isActive }) => `sidebar-link${isActive || paths.includes(current?.to) ? ' active' : ''}`}
                        title={rail ? label : paths.length > 1 ? 'Task types, checklists and project templates' : item.description || undefined}
                        tabIndex={isOpen ? undefined : -1}
                        onMouseEnter={() => preloadPage(item.to)}
                        onFocus={() => preloadPage(item.to)}
                      >
                        {item.icon}
                        <span>{label}</span>
                        {item.to === '/approvals' && approvals.total > 0 && <span className="nav-badge">{approvals.total}{approvals.more ? '+' : ''}</span>}
                      </NavLink>
                    ))}
                  </div>
                </div>
              </div>
            )
          })}
        </nav>
        <div className="sidebar-user">
          <NavLink
            to="/profile"
            className="sidebar-user-name"
            onMouseEnter={() => preloadPage('/profile')}
            title={user ? `${user.name} · ${user.email}` : undefined}
          >
            <span className="sidebar-avatar" aria-hidden="true">
              {initials(user?.name)}
            </span>
            <span className="sidebar-user-text">
              <span>{user?.name || 'Profile'}</span>
              <small>{user?.organization?.name || user?.email}</small>
            </span>
          </NavLink>
          <NotificationBell />
          <button className="sidebar-signout" onClick={handleLogout} title="Sign out" aria-label="Sign out">
            {ICONS.signOut}
          </button>
        </div>
      </aside>

      <div className="sidebar-backdrop" onClick={() => setOpen(false)} />

      <div className="content">
        <header className="pagebar">
          <button type="button" className="pagebar-rail" onClick={toggleRail} aria-pressed={rail}
            aria-label={rail ? 'Expand the sidebar' : 'Collapse the sidebar'} title={`${rail ? 'Expand' : 'Collapse'} the sidebar (${shortcutLabel === '⌘K' ? '⌘B' : 'Ctrl+B'})`}>
            {ICONS.rail}
          </button>
          <button type="button" className="pagebar-menu" onClick={() => setOpen(true)} aria-label="Open menu">
            {ICONS.menu}
          </button>
          <nav className="crumbs" aria-label="You are here">
            {currentSection && showHeaders && <span className="crumb-section">{currentSection.label}</span>}
            {current && subPage ? (
              <>
                <Link className="crumb-section crumb-link" to={current.to}>{current.label}</Link>
                <span className="crumb-page" aria-current="page">{subPage}</span>
              </>
            ) : (
              <span className="crumb-page" aria-current="page">
                {current?.label || (location.pathname.startsWith('/profile') ? 'My profile' : location.pathname.startsWith('/notifications') ? 'Notifications' : 'Growth Management')}
              </span>
            )}
          </nav>
          <span className="spacer" />
          <span className="pagebar-date">{today.format(new Date())}</span>
          {/* Only on the dashboard. */}
          {location.pathname === '/' && <HeaderCheckIn />}
          <NewMenu actions={creates} />
          <button type="button" className="pagebar-search" onClick={() => setPalette(true)} aria-label="Search Growth Management">
            {ICONS.search}
            <span>Search</span>
            <kbd>{shortcutLabel}</kbd>
          </button>
          <button
            type="button"
            className="pagebar-theme"
            onClick={toggleTheme}
            title={`Switch to ${nextTheme} theme`}
            aria-label={`Switch to ${nextTheme} theme`}
          >
            {theme === 'dark' ? ICONS.sun : ICONS.moon}
          </button>
          <span className="pagebar-bell">
            <NotificationLink />
          </span>
        </header>
        <main className="container" ref={mainRef}>
          {/* The sidebar stays put while a page's code downloads. */}
          {workTabs.length > 1 && (
            <div className="work-tabs">
              <div className="version-tabs">
                {workTabs.map(([to, label]) => (
                  <NavLink key={to} to={to} className={`version-tab${current.to === to ? ' active' : ''}`}>{label}</NavLink>
                ))}
              </div>
              <p className="muted small">Work that repeats (like SEO or design): task types and routing. A whole project (website, app): a project template.</p>
            </div>
          )}
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {palette && <CommandPalette sections={sections} extras={extras} createActions={creates} onClose={() => setPalette(false)} />}
    </div>
  )
}
