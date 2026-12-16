import { useRef } from 'react'
import { urgencyBands } from '@/features/delivery/boardSections.js'

// The task board as a flow line and one lane (styles: .flow-* in app/styles.css).
// The line has a segment per section, each as wide as its share of the work, so the stage where work
// piles up shows at a glance; detours (blocked, on hold) sit apart at its end. A segment opens its
// section in the lane below, and takes a dragged task: dropping it there moves the task.

// parts: [{ key, label, count, late, lateMore, tone, aside }]. `path`: the sections are steps in order
// (drawn as joined arrows, widths by share). `drag`: null, or while a task is dragged
// { canDrop(key), over, setOver(key | null), drop(key) }.
export function FlowLine({ label, parts, selected, onSelect, path = false, drag = null }) {
  const refs = useRef({})
  const keys = parts.map((p) => p.key)
  const stepTo = (key, by) => {
    const next = keys[(keys.indexOf(key) + by + keys.length) % keys.length]
    onSelect(next)
    refs.current[next]?.focus()
  }

  const segment = (p) => {
    const on = selected === p.key
    const target = drag ? drag.canDrop(p.key) : null
    const late = p.late > 0 ? `${p.late}${p.lateMore ? '+' : ''} late` : ''
    return (
      <button
        key={p.key}
        ref={(el) => { refs.current[p.key] = el }}
        type="button"
        role="tab"
        id={`flow-tab-${p.key}`}
        aria-selected={on}
        aria-controls="flow-lane"
        tabIndex={on ? 0 : -1}
        className={`flow-seg${on ? ' is-on' : ''}${target === true ? ' can-drop' : ''}${target === false ? ' no-drop' : ''}${target && drag.over === p.key ? ' drop-over' : ''}`}
        data-tone={p.tone}
        style={path && !p.aside ? { flexGrow: p.count } : undefined}
        title={target ? `Drop to move it to ${p.label}` : undefined}
        onClick={() => onSelect(p.key)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault()
            stepTo(p.key, e.key === 'ArrowRight' ? 1 : -1)
          }
        }}
        onDragOver={(e) => {
          if (!target) return
          e.preventDefault()
          drag.setOver(p.key)
        }}
        onDragLeave={() => drag?.over === p.key && drag.setOver(null)}
        onDrop={(e) => {
          e.preventDefault()
          if (target) drag.drop(p.key)
        }}
      >
        <span className="flow-seg-name">{p.label}</span>
        <span className="flow-seg-count">{p.count}</span>
        <span className={`flow-seg-note${target ? ' drop' : late ? ' late' : ''}`}>{target ? 'Drop here' : late || ' '}</span>
      </button>
    )
  }

  const main = parts.filter((p) => !p.aside)
  const aside = parts.filter((p) => p.aside)
  return (
    <div className={`flow-line${path ? ' is-path' : ''}${drag ? ' is-dragging' : ''}`} role="tablist" aria-label={label}>
      <div className="flow-main">{main.map(segment)}</div>
      {aside.length > 0 && <div className="flow-aside">{aside.map(segment)}</div>}
    </div>
  )
}

// The open section's tasks, grouped by how soon they are due. `facts`: a line on who works or checks the
// section; `children`: what follows the rows (more to load).
export function FlowLane({ part, tasks, facts, renderRow, children }) {
  const bands = urgencyBands(tasks)
  return (
    <section id="flow-lane" className="flow-lane" role="tabpanel" aria-labelledby={`flow-tab-${part.key}`} data-tone={part.tone}>
      <header className="flow-lane-head">
        <h3>{part.label}</h3>
        <span className="flow-lane-count">{part.count === 1 ? '1 task' : `${part.count} tasks`}</span>
        {facts && <span className="flow-lane-facts">{facts}</span>}
      </header>
      {bands.length === 0 ? (
        <p className="flow-empty">Nothing in {part.label}. Pick another stage above.</p>
      ) : (
        bands.map((band) => (
          <div key={band.key} className={`flow-band is-${band.key}`}>
            <h4>
              {band.label}
              <span className="flow-band-count">{band.rows.length}</span>
            </h4>
            <div className="flow-rows">{band.rows.map(renderRow)}</div>
          </div>
        ))
      )}
      {children}
    </section>
  )
}
