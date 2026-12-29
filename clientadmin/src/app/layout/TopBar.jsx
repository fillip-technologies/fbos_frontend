import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import NewMenu from '@/app/layout/NewMenu.jsx'
import { CHROME_ICONS } from '@/app/layout/sectionIcons.jsx'
import { shortcutLabel } from '@/app/layout/CommandPalette.jsx'
import { preloadPage } from '@/app/pages.js'
import NotificationBell from '@/features/notifications/components/NotificationBell.jsx'
import fillipMark from '@/assets/brand/fillip-mark.png'

function initials(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '·'
}

function AvatarMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      ref.current?.querySelector('button')?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="ws-avatar-wrap" ref={ref}>
      <button
        type="button"
        className="ws-avatar-btn"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={user?.name ? `Account menu for ${user.name}` : 'Account menu'}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="ws-avatar-circle" aria-hidden="true">{initials(user?.name)}</span>
      </button>
      {open && (
        <div className="ws-avatar-pop" id={menuId}>
          <div className="ws-avatar-head">
            <strong>{user?.name || 'User'}</strong>
            <small>{user?.organization?.name || user?.email || ''}</small>
          </div>
          <div className="ws-avatar-items">
            <Link
              to="/profile"
              onClick={() => setOpen(false)}
              onMouseEnter={() => preloadPage('/profile')}
            >
              {CHROME_ICONS.user}
              <span>My profile</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onLogout()
              }}
            >
              {CHROME_ICONS.signOut}
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function TopBar({
  workspaces,
  activeWorkspace,
  targetPathForWorkspace,
  approvals,
  creates,
  drawerOpen,
  toggleDrawer,
  menuBtnRef,
  onOpenSearch,
  theme,
  onToggleTheme,
  user,
  onLogout,
}) {
  const nextTheme = theme === 'dark' ? 'light' : 'dark'
  const homeTo = workspaces[0] ? targetPathForWorkspace(workspaces[0]) : '/'

  return (
    <header className="ws-topbar" role="banner">
      <button
        ref={menuBtnRef}
        type="button"
        className="ws-top-btn ws-menu-btn"
        aria-expanded={drawerOpen}
        aria-label={drawerOpen ? 'Close menu' : 'Open menu'}
        onClick={toggleDrawer}
      >
        {drawerOpen ? CHROME_ICONS.close : CHROME_ICONS.menu}
      </button>

      <Link
        to={homeTo}
        className="ws-brand"
        onMouseEnter={() => preloadPage(homeTo)}
      >
        <img className="brand-mark" src={fillipMark} alt="" />
        <span className="ws-brand-name">Growth Management</span>
      </Link>

      <nav className="ws-tabs" aria-label="Workspaces">
        {workspaces.map((ws) => {
          const isActive = activeWorkspace?.id === ws.id
          const to = targetPathForWorkspace(ws)
          const showHomeCount = ws.id === 'home' && !isActive && approvals?.total > 0
          return (
            <Link
              key={ws.id}
              to={to}
              className={`ws-tab${isActive ? ' is-active' : ''}`}
              aria-current={isActive ? 'true' : undefined}
              title={ws.hint}
              onMouseEnter={() => ws.items.slice(0, 6).forEach((item) => preloadPage(item.to))}
              onFocus={() => preloadPage(to)}
            >
              <span>{ws.label}</span>
              {showHomeCount && (
                <span className="ws-tab-count" aria-label={`${approvals.total} pending approvals`}>
                  {approvals.total > 99 ? '99+' : approvals.total}{approvals.more ? '+' : ''}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      <span className="ws-top-spacer" />

      <div className="ws-top-actions">
        <button
          type="button"
          className="ws-search-btn"
          aria-label="Search Growth Management"
          title={`Search Growth Management (${shortcutLabel})`}
          onClick={onOpenSearch}
        >
          {CHROME_ICONS.search}
          <span className="ws-search-text">Search</span>
          <kbd>{shortcutLabel}</kbd>
        </button>

        <NewMenu actions={creates} />

        <button
          type="button"
          className="ws-top-btn"
          onClick={onToggleTheme}
          title={`Switch to ${nextTheme} theme`}
          aria-label={`Switch to ${nextTheme} theme`}
        >
          {theme === 'dark' ? CHROME_ICONS.sun : CHROME_ICONS.moon}
        </button>

        <div className="ws-top-bell">
          <NotificationBell />
        </div>

        <AvatarMenu user={user} onLogout={onLogout} />
      </div>
    </header>
  )
}
