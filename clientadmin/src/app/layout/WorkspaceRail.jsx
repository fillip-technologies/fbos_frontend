import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { CHROME_ICONS, sectionIcon } from '@/app/layout/sectionIcons.jsx'
import { shortcutLabel } from '@/app/layout/CommandPalette.jsx'
import { preloadPage } from '@/app/pages.js'

export default function WorkspaceRail({
  workspace,
  shownSection,
  activeSection,
  rail,
  toggleRail,
  isNarrow,
  drawerOpen,
  onHoverSection,
  onFocusSection,
  onSelectDrawerSection,
  onFocusPanel,
  onEnterToggle,
}) {
  const itemRefs = useRef([])

  if (!workspace) return null

  const sections = workspace.sections
  const shownIndex = Math.max(0, sections.findIndex((s) => s.id === shownSection?.id))
  const collapseShortcut = shortcutLabel === '⌘K' ? '⌘B' : 'Ctrl+B'

  function handleKeyDown(e, index) {
    let nextIndex = -1
    if (e.key === 'ArrowDown') nextIndex = (index + 1) % sections.length
    else if (e.key === 'ArrowUp') nextIndex = (index - 1 + sections.length) % sections.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = sections.length - 1
    else if (e.key === 'ArrowRight') {
      e.preventDefault()
      onFocusPanel?.()
      return
    } else if (e.key === 'Tab' && !e.shiftKey && !isNarrow) {
      const target = e.currentTarget.closest('.sidebar')?.querySelector('.ws-panel a[href], .ws-panel button:not([disabled])')
      if (target) {
        target.focus()
        if (document.activeElement === target) e.preventDefault()
      }
      return
    } else {
      return
    }
    e.preventDefault()
    const target = itemRefs.current[nextIndex]
    if (target) target.focus()
  }

  return (
    <nav className="ws-rail" aria-label={`${workspace.label} sections`}>
      <div className="ws-rail-list">
        {sections.map((section, index) => {
          const isCurrent = activeSection?.id === section.id
          const isShown = index === shownIndex
          const firstTo = section.items[0]?.to || '/'

          const commonProps = {
            ref: (el) => { itemRefs.current[index] = el },
            className: `ws-rail-btn${isShown ? ' is-active' : ''}${isCurrent ? ' is-current' : ''}`,
            'aria-label': section.label,
            'aria-current': isCurrent ? 'true' : undefined,
            tabIndex: isShown ? 0 : -1,
            onKeyDown: (e) => handleKeyDown(e, index),
            onMouseEnter: () => {
              onHoverSection(section.id)
              section.items.forEach((item) => preloadPage(item.to))
            },
            onFocus: () => {
              onFocusSection(section.id)
              preloadPage(firstTo)
            },
          }

          if (isNarrow && drawerOpen) {
            return (
              <button
                key={section.id}
                type="button"
                {...commonProps}
                onClick={() => onSelectDrawerSection(section.id)}
              >
                {sectionIcon(section.icon)}
              </button>
            )
          }

          return (
            <Link key={section.id} to={firstTo} {...commonProps}>
              {sectionIcon(section.icon)}
            </Link>
          )
        })}
      </div>

      <button
        type="button"
        className="ws-rail-toggle"
        aria-pressed={rail}
        aria-label={rail ? 'Expand navigation panel' : 'Collapse navigation panel'}
        title={`${rail ? 'Expand' : 'Collapse'} navigation panel (${collapseShortcut})`}
        onMouseEnter={onEnterToggle}
        onFocus={onEnterToggle}
        onClick={toggleRail}
      >
        {CHROME_ICONS.rail}
      </button>
    </nav>
  )
}
