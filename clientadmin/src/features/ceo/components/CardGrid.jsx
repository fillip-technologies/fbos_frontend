import { useState } from 'react'
import {
  DEFAULT_LAYOUT, hideCard, isDefaultLayout, isFullCard, misCard, moveCard, rowSpans, showCard, stepCard,
} from '@/features/ceo/layout.js'

const icon = (d, size = 15) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)
const GRIP = 'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01'
const EARLIER = 'M15 18l-6-6 6-6'
const LATER = 'M9 6l6 6-6 6'
const HIDE = 'M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4.5 10 7a13 13 0 01-3.2 4.2M6.2 6.2C4 7.6 2.6 9.8 2 12c1 2.5 5 7 10 7a9.6 9.6 0 004.9-1.3'
const PLUS = 'M12 5v14M5 12h14'

export const cardLabel = (id) => {
  const card = misCard(id)
  return card?.n ? `${card.n}. ${card.label}` : card?.label ?? id
}

// The MIS Overview's cards on one 12-column grid, in the person's order. While customizing, each card can be
// dragged onto another (it goes before or after it, by which half the pointer is over), moved a step with
// its arrows (for keyboards and touch screens, where dragging doesn't work) or hidden. Spans come from
// rowSpans for three and for two to a row; ceo.css picks one by the column's width.
export default function CardGrid({ cards, layout, editing, onChange }) {
  const [dragging, setDragging] = useState(null)
  const [drop, setDrop] = useState(null)
  const ids = layout.order.filter((id) => !layout.hidden.includes(id) && cards.has(id))
  const spans3 = rowSpans(ids, 3)
  const spans2 = rowSpans(ids, 2)

  function placeOf(e, id) {
    const box = e.currentTarget.getBoundingClientRect()
    if (isFullCard(id)) return e.clientY < box.top + box.height / 2 ? 'before' : 'after'
    return e.clientX < box.left + box.width / 2 ? 'before' : 'after'
  }
  function endDrag() {
    setDragging(null)
    setDrop(null)
  }

  return (
    <>
      {editing && (
        <div className="mis-editbar" role="region" aria-label="Customize the MIS">
          <div className="mis-editbar-text">
            <strong>Customize your MIS</strong>
            <span>Drag a card onto another to move it, or use its arrows. Hidden cards wait below until you show them again. Kept in this browser.</span>
          </div>
          <div className="mis-editbar-hidden">
            <span className="mis-label">Hidden cards</span>
            {layout.hidden.length === 0 ? (
              <span className="mis-caption">None. Hide a card with its eye button.</span>
            ) : (
              <div className="mis-chips">
                {layout.hidden.map((id) => (
                  <button key={id} type="button" className="mis-chip" onClick={() => onChange(showCard(layout, id))}>
                    {icon(PLUS, 13)}{cardLabel(id)}
                  </button>
                ))}
              </div>
            )}
          </div>
          {!isDefaultLayout(layout) && (
            <button type="button" className="mis-reset" onClick={() => onChange(DEFAULT_LAYOUT)}>Back to the standard layout</button>
          )}
        </div>
      )}

      <div className={`mis-grid${editing ? ' is-editing' : ''}`}>
        {ids.map((id, index) => {
          const classes = ['mis-cell']
          if (dragging === id) classes.push('is-dragging')
          if (drop?.id === id) classes.push(`is-drop-${drop.place}`, isFullCard(id) ? 'is-drop-row' : 'is-drop-side')
          return (
            <div
              key={id}
              className={classes.join(' ')}
              style={{ '--span-3': spans3.get(id), '--span-2': spans2.get(id) }}
              draggable={editing}
              onDragStart={editing ? (e) => {
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', id)
                setDragging(id)
              } : undefined}
              onDragOver={editing ? (e) => {
                if (!dragging || dragging === id) return
                e.preventDefault()
                const place = placeOf(e, id)
                if (drop?.id !== id || drop.place !== place) setDrop({ id, place })
              } : undefined}
              onDrop={editing ? (e) => {
                e.preventDefault()
                if (dragging && dragging !== id) onChange(moveCard(layout, dragging, id, placeOf(e, id)))
                endDrag()
              } : undefined}
              onDragEnd={editing ? endDrag : undefined}
            >
              {editing && (
                <div className="mis-tools">
                  <span className="mis-tool-grip" title="Drag to move">{icon(GRIP)}</span>
                  <button type="button" aria-label={`Move ${cardLabel(id)} earlier`} title="Move earlier"
                    disabled={index === 0} onClick={() => onChange(stepCard(layout, id, -1))}>{icon(EARLIER)}</button>
                  <button type="button" aria-label={`Move ${cardLabel(id)} later`} title="Move later"
                    disabled={index === ids.length - 1} onClick={() => onChange(stepCard(layout, id, 1))}>{icon(LATER)}</button>
                  <button type="button" aria-label={`Hide ${cardLabel(id)}`} title="Hide"
                    onClick={() => onChange(hideCard(layout, id))}>{icon(HIDE)}</button>
                </div>
              )}
              {cards.get(id)}
            </div>
          )
        })}
      </div>
    </>
  )
}
