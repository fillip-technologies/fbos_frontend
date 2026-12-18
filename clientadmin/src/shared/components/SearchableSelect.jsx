import { Children, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import '@/shared/components/searchable-select.css'

function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf(node.props?.children)
  return ''
}

function extractOptions(children, group = null) {
  const out = []
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    if (child.type === 'optgroup') {
      out.push(...extractOptions(child.props.children, child.props.label || null))
    } else if (child.type === 'option') {
      const val = child.props.value !== undefined ? String(child.props.value) : textOf(child.props.children)
      const label = textOf(child.props.children) || val
      out.push({
        value: val,
        label,
        disabled: Boolean(child.props.disabled),
        group,
      })
    } else if (Array.isArray(child.props?.children)) {
      out.push(...extractOptions(child.props.children, group))
    }
  })
  return out
}

// Accessible, portaled searchable select compatible with standard <select> props
// (`id`, `value`, `onChange(e)`, `required`, `disabled`, `options`, or <option>/<optgroup> children).
export default function SearchableSelect({
  id,
  name,
  value,
  onChange,
  options: optionsProp,
  children,
  placeholder = 'Select…',
  searchPlaceholder = 'Search options…',
  emptyText = 'No matching options',
  disabled = false,
  required = false,
  autoFocus = false,
  className = '',
  style,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-busy': ariaBusy,
}) {
  const genId = useId()
  const triggerId = id || genId
  const listId = `${genId}-list`
  const wrapRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const searchRef = useRef(null)
  // A modal <dialog> makes everything outside it inert, so inside one the list must be its child.
  // As a popover it sits in the top layer: not clipped by the dialog's scroll or moved by its transform.
  const hostRef = useRef(null)
  const showMenu = useCallback((node) => {
    menuRef.current = node
    if (node?.showPopover && !node.matches(':popover-open')) node.showPopover()
  }, [])

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const [pos, setPos] = useState({ left: 0, top: 0, width: 260, flip: false })

  const options = useMemo(() => {
    if (Array.isArray(optionsProp)) {
      return optionsProp.map((o) => ({
        value: String(o.value ?? ''),
        label: String(o.label ?? o.value ?? ''),
        disabled: Boolean(o.disabled),
        group: o.group ?? null,
      }))
    }
    return extractOptions(children)
  }, [optionsProp, children])

  const strValue = value === null || value === undefined ? '' : String(value)
  const selected = options.find((o) => o.value === strValue)
  const blankOpt = options.find((o) => o.value === '' && !o.disabled)
  const displayLabel = selected ? selected.label : (blankOpt?.label || placeholder)
  const isPlaceholder = !selected || selected.value === ''

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter((o) => o.label.toLowerCase().includes(q) || (o.group && o.group.toLowerCase().includes(q)))
  }, [options, query])

  const updatePos = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    const menuH = 310
    const flip = spaceBelow < menuH && rect.top > spaceBelow
    const width = Math.max(rect.width, 220)
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    setPos({
      left,
      top: flip ? Math.max(8, rect.top - 4) : Math.min(window.innerHeight - 16, rect.bottom + 4),
      width: Math.min(width, window.innerWidth - 16),
      flip,
    })
  }, [])

  const openMenu = () => {
    if (disabled) return
    hostRef.current = triggerRef.current?.closest('dialog') || document.body
    updatePos()
    setQuery('')
    const selIdx = Math.max(0, options.findIndex((o) => o.value === strValue && !o.disabled))
    setActiveIdx(selIdx)
    setOpen(true)
  }

  const closeMenu = useCallback((refocus = false) => {
    setOpen(false)
    setQuery('')
    if (refocus) triggerRef.current?.focus()
  }, [])

  const pick = useCallback((opt) => {
    if (!opt || opt.disabled) return
    const ev = { target: { value: opt.value, name, id: triggerId }, currentTarget: { value: opt.value, name, id: triggerId } }
    onChange?.(ev)
    closeMenu(true)
  }, [onChange, name, triggerId, closeMenu])

  useEffect(() => {
    if (!open) return undefined
    const focusId = requestAnimationFrame(() => searchRef.current?.focus())
    const onDocDown = (e) => {
      if (wrapRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return
      closeMenu(false)
    }
    const onScroll = (e) => {
      if (menuRef.current?.contains(e.target)) return
      updatePos()
    }
    window.addEventListener('pointerdown', onDocDown)
    window.addEventListener('resize', updatePos)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      cancelAnimationFrame(focusId)
      window.removeEventListener('pointerdown', onDocDown)
      window.removeEventListener('resize', updatePos)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open, closeMenu, updatePos])

  useEffect(() => {
    setActiveIdx(0)
  }, [query])

  const onSearchKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      closeMenu(true)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (filtered[activeIdx]) pick(filtered[activeIdx])
    } else if (e.key === 'Tab') {
      closeMenu(false)
    }
  }

  let lastGroup = null

  return (
    <div ref={wrapRef} className={`sselect${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`} style={style}>
      {required && (
        <input
          className="sselect-req"
          tabIndex={-1}
          aria-hidden="true"
          required
          disabled={disabled}
          value={strValue}
          onChange={() => {}}
        />
      )}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-busy={ariaBusy}
        disabled={disabled}
        autoFocus={autoFocus}
        className={`sselect-trigger${isPlaceholder ? ' is-placeholder' : ''}`}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            openMenu()
          }
        }}
      >
        <span className="sselect-val">{displayLabel}</span>
        <span className="sselect-icons">
          {!required && !disabled && strValue !== '' && blankOpt && (
            <span
              role="button"
              tabIndex={-1}
              className="sselect-clear"
              aria-label="Clear selection"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onChange?.({ target: { value: '', name, id: triggerId }, currentTarget: { value: '', name, id: triggerId } })
              }}
            >
              ×
            </span>
          )}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>

      {open && createPortal(
        <div
          ref={showMenu}
          popover="manual"
          className="sselect-menu"
          style={{
            left: pos.left,
            width: pos.width,
            top: pos.flip ? undefined : pos.top,
            bottom: pos.flip ? window.innerHeight - pos.top : undefined,
          }}
        >
          <div className="sselect-search-wrap">
            <input
              ref={searchRef}
              type="search"
              className="sselect-search"
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKeyDown}
            />
          </div>
          <ul id={listId} role="listbox" className="sselect-list">
            {filtered.length === 0 ? (
              <li className="sselect-empty">{emptyText}</li>
            ) : (
              filtered.map((opt, idx) => {
                const showGroup = opt.group && opt.group !== lastGroup
                if (showGroup) lastGroup = opt.group
                const isSel = opt.value === strValue
                return (
                  <li key={`${opt.group || ''}-${opt.value}-${idx}`} role="none">
                    {showGroup && <div className="sselect-group">{opt.group}</div>}
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSel}
                      disabled={opt.disabled}
                      className={`sselect-opt${isSel ? ' is-selected' : ''}${idx === activeIdx ? ' is-highlighted' : ''}`}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => pick(opt)}
                    >
                      <span>{opt.label}</span>
                      {isSel && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 12l5 5L20 7" />
                        </svg>
                      )}
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </div>,
        hostRef.current,
      )}
    </div>
  )
}
