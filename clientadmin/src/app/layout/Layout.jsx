import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { hasAccess } from '@/features/auth/access.js'
import '@/features/approvals/approvals.css'
import useApprovals from '@/features/approvals/useApprovals.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import useProspecting from '@/features/prospects/useProspecting.js'
import { navItemOpen } from '@/features/prospects/access.js'
import { useUnreadCountPolling } from '@/features/notifications/hooks.js'
import CommandPalette, { rememberPage, usePaletteShortcut } from '@/app/layout/CommandPalette.jsx'
import { CREATE_ACTIONS, NAV_ITEMS, navItemFor, navSections } from '@/app/navigation.jsx'
import { buildWorkspaces, locate } from '@/app/workspaces.js'
import { WORK_TABS } from '@/app/settingsMenu.js'
import TopBar from '@/app/layout/TopBar.jsx'
import WorkspaceRail from '@/app/layout/WorkspaceRail.jsx'
import WorkspacePanel from '@/app/layout/WorkspacePanel.jsx'
import useWorkspaceState from '@/app/layout/useWorkspaceState.js'
import { CHROME_ICONS } from '@/app/layout/sectionIcons.jsx'
import EnvFlag from '@/app/layout/EnvFlag.jsx'
import HeaderCheckIn from '@/features/people/components/HeaderCheckIn.jsx'
import { preloadPage } from '@/app/pages.js'
import { PageSkeleton } from '@/shared/components/Skeleton.jsx'
import TopProgress from '@/shared/components/TopProgress.jsx'
import { useLiveUpdates } from '@/shared/api/useLiveUpdates.js'
import { useTheme } from '@/shared/utils/theme.js'
import ErrorBoundary from '@/shared/components/ErrorBoundary.jsx'
import fillipMark from '@/assets/brand/fillip-mark.png'
import '@/app/layout/workspace.css'

// The fourth crumb on a page below a list: a new record, or one record.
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
// so the page never sits blank.
export function LayoutSkeleton() {
  return (
    <div className="app-shell with-sidebar">
      <TopProgress />
      <header className="ws-topbar" aria-hidden="true">
        <span className="ws-brand">
          <img className="brand-mark" src={fillipMark} alt="" />
          <span className="ws-brand-name">Growth Management</span>
        </span>
        <div className="ws-tabs ws-skel-bar">
          {[48, 44, 62, 50, 52, 68].map((w, i) => (
            <span key={i} className="ws-skel-tab" style={{ width: w }} />
          ))}
        </div>
      </header>
      <aside className="sidebar ws-sidebar" aria-hidden="true">
        <div className="ws-shell-body">
          <div className="ws-rail">
            <div className="ws-rail-list">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="ws-rail-skel" />
              ))}
            </div>
          </div>
          <div className="ws-panel">
            <div className="ws-panel-head">
              <span className="skeleton ws-panel-skel" style={{ width: '58%', height: 16 }} />
              <span className="skeleton ws-panel-skel" style={{ width: '82%', marginTop: 8 }} />
            </div>
            <div className="ws-panel-body" style={{ gap: 12 }}>
              {[72, 58, 84, 64, 52, 76].map((w, i) => (
                <span key={i} className="skeleton ws-panel-skel" style={{ width: `${w}%` }} />
              ))}
            </div>
          </div>
        </div>
      </aside>
      <div className="content">
        <div className="pagebar ws-pagebar" aria-hidden="true" />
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
  const [palette, setPalette] = useState(false)
  const mainRef = useRef(null)
  const firstRender = useRef(true)
  useLiveUpdates()
  useUnreadCountPolling()
  usePaletteShortcut(setPalette)

  const { available: prospecting } = useProspecting()
  const items = useMemo(() => NAV_ITEMS.filter((item) => navItemOpen(item, user, { prospecting })), [user, prospecting])
  const workspaces = useMemo(() => buildWorkspaces(items), [items])
  const sections = useMemo(() => navSections(items), [items])
  const approvals = useApprovals()
  const creates = useMemo(() => CREATE_ACTIONS.filter((a) => hasAccess(user, a.access)), [user])
  const canOpen = useCallback((to) => items.some((i) => i.to === to), [items])

  const current = navItemFor(items, location.pathname)
  const located = useMemo(
    () => (current ? locate(workspaces, current.to) : locate(workspaces, location.pathname)),
    [workspaces, current, location.pathname],
  )
  const fallbackWorkspace = workspaces.find((ws) => ws.id === 'home') || workspaces[0] || null
  const activeWorkspace = located?.workspace || fallbackWorkspace
  const activeSection = located?.section || null
  const activeItem = located?.item || null

  const subPage = subPageLabel(location.pathname, current)
  const workTabs = current && !subPage && WORK_TABS.some(([to]) => to === current.to)
    ? WORK_TABS.filter(([to]) => canOpen(to))
    : []

  const ws = useWorkspaceState({
    userId: user?.id,
    workspaces,
    activeWorkspace,
    activeSection,
    currentPath: activeItem?.to || null,
    pathname: location.pathname,
  })

  // Scroll to top and ease the new page in on route change.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    window.scrollTo({ top: 0 })
    const main = mainRef.current
    if (!main?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    main.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    )
  }, [location.pathname])

  useEffect(() => {
    if (current) rememberPage(current.to)
  }, [current])

  const { theme, toggle: toggleTheme } = useTheme()
  const nextTheme = theme === 'dark' ? 'light' : 'dark'

  const handleLogout = useCallback(async () => {
    await logout()
    navigate('/login', { replace: true })
  }, [logout, navigate])

  const extras = useMemo(
    () => [
      { id: 'profile', label: 'My profile', hint: 'Account', icon: CHROME_ICONS.user, run: () => navigate('/profile') },
      { id: 'notifications', label: 'Notifications', hint: 'Account', icon: CHROME_ICONS.bell, run: () => navigate('/notifications') },
      { id: 'theme', label: `Switch to ${nextTheme} theme`, hint: 'Appearance', icon: nextTheme === 'dark' ? CHROME_ICONS.moon : CHROME_ICONS.sun, run: toggleTheme },
      { id: 'signout', label: 'Sign out', hint: 'Account', icon: CHROME_ICONS.signOut, run: handleLogout },
    ],
    [navigate, handleLogout, nextTheme, toggleTheme],
  )

  const shellClass = [
    'app-shell',
    'with-sidebar',
    ws.drawerOpen ? 'sidebar-open' : '',
    ws.rail ? 'sidebar-rail' : '',
    ws.rail && ws.peekOpen ? 'ws-peek' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const pageLabel =
    current?.label ||
    (location.pathname.startsWith('/profile')
      ? 'My profile'
      : location.pathname.startsWith('/notifications')
        ? 'Notifications'
        : 'Growth Management')

  const drawerHidden = ws.isNarrow && !ws.drawerOpen

  const panelContainerRef = useRef(null)
  const focusPanel = useCallback(() => {
    const focusFirst = () => {
      const target = panelContainerRef.current?.querySelector('.ws-panel a[href], .ws-panel button:not([disabled])')
      target?.focus()
    }
    if (ws.rail && !ws.peekOpen) {
      requestAnimationFrame(() => requestAnimationFrame(focusFirst))
    } else {
      focusFirst()
    }
  }, [ws.rail, ws.peekOpen])

  useEffect(() => {
    if (!ws.drawerOpen) return
    const tab = panelContainerRef.current?.querySelector('.ws-drawer-tab.is-active')
    tab?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [ws.drawerOpen, ws.shownWorkspace?.id])

  return (
    <div className={shellClass}>
      <TopProgress />
      <EnvFlag />

      <TopBar
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        targetPathForWorkspace={ws.targetPathForWorkspace}
        approvals={approvals}
        creates={creates}
        drawerOpen={ws.drawerOpen}
        toggleDrawer={ws.toggleDrawer}
        menuBtnRef={ws.menuBtnRef}
        onOpenSearch={() => setPalette(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        user={user}
        onLogout={handleLogout}
      />

      <aside
        ref={panelContainerRef}
        className="sidebar ws-sidebar"
        aria-label="Section navigation"
        aria-hidden={drawerHidden || undefined}
        onMouseLeave={ws.handleShellPointerLeave}
        onBlur={ws.handleShellBlur}
      >
        {/* Narrow screens: horizontally scrolling workspace tabs at the top of the drawer */}
        <nav className="ws-drawer-tabs" aria-label="Workspaces">
          {workspaces.map((tabWs) => {
            const isShown = ws.shownWorkspace?.id === tabWs.id
            const showCount = tabWs.id === 'home' && activeWorkspace?.id !== 'home' && approvals?.total > 0
            return (
              <button
                key={tabWs.id}
                type="button"
                aria-current={isShown ? 'true' : undefined}
                className={`ws-drawer-tab${isShown ? ' is-active' : ''}`}
                onClick={() => ws.selectDrawerWorkspace(tabWs.id)}
              >
                <span>{tabWs.label}</span>
                {showCount && (
                  <span className="ws-tab-count">
                    {approvals.total > 99 ? '99+' : approvals.total}{approvals.more ? '+' : ''}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="ws-shell-body">
          <WorkspaceRail
            workspace={ws.shownWorkspace}
            shownSection={ws.shownSection}
            activeSection={activeSection}
            rail={ws.rail}
            toggleRail={ws.toggleRail}
            isNarrow={ws.isNarrow}
            drawerOpen={ws.drawerOpen}
            onHoverSection={ws.handleRailSectionHover}
            onFocusSection={ws.handleRailSectionFocus}
            onSelectDrawerSection={ws.selectDrawerSection}
            onFocusPanel={focusPanel}
            onEnterToggle={ws.handleRailToggleEnter}
          />
          <WorkspacePanel
            workspace={ws.shownWorkspace}
            section={ws.shownSection}
            currentItem={activeItem}
            pins={ws.pins}
            onTogglePin={ws.handleTogglePin}
            foldedGroups={ws.foldedGroups}
            onToggleGroup={ws.toggleGroup}
            approvals={approvals}
            onNavigate={() => ws.isNarrow && ws.closeDrawer()}
          />
        </div>
      </aside>

      <div className="sidebar-backdrop" onClick={ws.closeDrawer} />

      <div className="content">
        <div className="pagebar ws-pagebar">
          <nav className="crumbs" aria-label="You are here">
            {located?.workspace && (
              <Link className="crumb-section" to={ws.targetPathForWorkspace(located.workspace)}>
                {located.workspace.label}
              </Link>
            )}
            {located?.section && (
              <Link className="crumb-section" to={located.section.items[0]?.to || '/'}>
                {located.section.label}
              </Link>
            )}
            {current && subPage ? (
              <>
                <Link className="crumb-section" to={current.to}>
                  {current.label}
                </Link>
                <span className="crumb-page" aria-current="page">
                  {subPage}
                </span>
              </>
            ) : (
              <span className="crumb-page" aria-current="page">
                {pageLabel}
              </span>
            )}
          </nav>
          <span className="spacer" />
          <span className="pagebar-date">{today.format(new Date())}</span>
          {location.pathname === '/' && <HeaderCheckIn />}
        </div>

        <main className="container" ref={mainRef}>
          {workTabs.length > 1 && (
            <div className="work-tabs">
              <div className="version-tabs">
                {workTabs.map(([to, label]) => (
                  <NavLink key={to} to={to} className={`version-tab${current.to === to ? ' active' : ''}`}>
                    {label}
                  </NavLink>
                ))}
              </div>
              <p className="muted small">
                Work that repeats (like SEO or design): task types and routing. A whole project (website, app): a project template.
              </p>
            </div>
          )}
          <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {palette && (
        <CommandPalette
          sections={sections}
          extras={extras}
          createActions={creates}
          onClose={() => setPalette(false)}
        />
      )}
    </div>
  )
}
