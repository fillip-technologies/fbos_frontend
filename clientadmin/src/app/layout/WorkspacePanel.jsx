import { useEffect, useMemo, useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { CHROME_ICONS } from '@/app/layout/sectionIcons.jsx'
import { preloadPage } from '@/app/pages.js'

function PanelLink({ item, isActive, isPinned, onTogglePin, approvals, onNavigate }) {
  return (
    <div className={`ws-link-row${isActive ? ' is-active' : ''}`}>
      <NavLink
        to={item.to}
        end={item.end}
        className={`ws-link${isActive ? ' is-active' : ''}`}
        aria-current={isActive ? 'page' : undefined}
        title={item.description || undefined}
        onMouseEnter={() => preloadPage(item.to)}
        onFocus={() => preloadPage(item.to)}
        onClick={onNavigate}
      >
        <span className="ws-link-label">{item.label}</span>
        {item.to === '/approvals' && approvals?.total > 0 && (
          <span className="nav-badge">
            {approvals.total}{approvals.more ? '+' : ''}
          </span>
        )}
      </NavLink>
      <button
        type="button"
        className={`ws-pin-btn${isPinned ? ' is-pinned' : ''}`}
        aria-pressed={isPinned}
        aria-label={`${isPinned ? 'Unpin' : 'Pin'} ${item.label}`}
        title={isPinned ? 'Unpin' : 'Pin'}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          onTogglePin(item.to)
        }}
      >
        {CHROME_ICONS.pin}
      </button>
    </div>
  )
}

export default function WorkspacePanel({
  workspace,
  section,
  currentItem,
  pins,
  onTogglePin,
  foldedGroups,
  onToggleGroup,
  approvals,
  onNavigate,
}) {
  const panelRef = useRef(null)

  const pinnedItems = useMemo(() => {
    if (!workspace || !pins.length) return []
    const byPath = new Map(workspace.items.map((item) => [item.to, item]))
    return pins.map((path) => byPath.get(path)).filter(Boolean)
  }, [workspace, pins])

  const pinSet = useMemo(() => new Set(pins), [pins])

  // Keep the active link scrolled into view whenever the route or displayed section changes.
  useEffect(() => {
    const el = panelRef.current?.querySelector('.ws-link.is-active')
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' })
    }
  }, [currentItem?.to, section?.id, workspace?.id])

  if (!workspace || !section) return null

  return (
    <div className="ws-panel" ref={panelRef} role="navigation" aria-label={section.label}>
      <div className="ws-panel-head">
        <div className="ws-panel-title">{section.label}</div>
        {section.hint && <p className="ws-panel-sub">{section.hint}</p>}
      </div>

      <div className="ws-panel-body">
        {pinnedItems.length > 0 && (
          <div className="ws-group ws-group-pinned">
            <div className="ws-group-title ws-group-title-static">
              <span>Pinned</span>
            </div>
            <div className="ws-group-items">
              {pinnedItems.map((item) => (
                <PanelLink
                  key={`pin:${item.to}`}
                  item={item}
                  isActive={currentItem?.to === item.to}
                  isPinned
                  onTogglePin={onTogglePin}
                  approvals={approvals}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
        )}

        {section.groups.map((group, index) => {
          const groupKey = `${workspace.id}:${section.id}:${group.label || index}`
          const hasCurrent = group.items.some((item) => item.to === currentItem?.to)
          const isFolded = Boolean(group.label) && !hasCurrent && Boolean(foldedGroups[groupKey])

          return (
            <div key={groupKey} className={`ws-group${isFolded ? ' is-folded' : ''}`}>
              {group.label && (
                <button
                  type="button"
                  className="ws-group-title"
                  aria-expanded={!isFolded}
                  onClick={() => onToggleGroup(groupKey)}
                >
                  <span>{group.label}</span>
                  <span className={`ws-group-chev${isFolded ? '' : ' is-open'}`}>
                    {CHROME_ICONS.chevron}
                  </span>
                </button>
              )}
              {!isFolded && (
                <div className="ws-group-items">
                  {group.items.map((item) => (
                    <PanelLink
                      key={item.to}
                      item={item}
                      isActive={currentItem?.to === item.to}
                      isPinned={pinSet.has(item.to)}
                      onTogglePin={onTogglePin}
                      approvals={approvals}
                      onNavigate={onNavigate}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
