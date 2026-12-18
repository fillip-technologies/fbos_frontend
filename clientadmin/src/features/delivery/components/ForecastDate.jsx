import { useRef, useState } from 'react'
import { daysFrom, shortDate } from '@/features/delivery/projectOutline.js'

// A milestone's forecast as a small button: "Set forecast", or the date with how it compares to the
// plan. It opens the browser's own date picker; where that can't open from a button, the date box shows.
export default function ForecastDate({ id, value, planned, disabled, editable, onChange }) {
  const input = useRef(null)
  const [showBox, setShowBox] = useState(false)
  const slip = value && planned ? daysFrom(value) - daysFrom(planned) : 0
  const note = slip > 0 ? `${slip} ${slip === 1 ? 'day' : 'days'} after plan` : slip < 0 ? `${-slip} ${slip === -1 ? 'day' : 'days'} early` : value ? 'on plan' : ''

  if (!editable) {
    return value ? <span className="po-date-text">{shortDate(value)} <span className={slip > 0 ? 'po-slip late' : 'po-slip'}>{note}</span></span> : <span className="muted">Not set</span>
  }

  function open() {
    const el = input.current
    if (!el) return
    try {
      el.showPicker()
    } catch {
      setShowBox(true)
      setTimeout(() => input.current?.focus(), 0)
    }
  }

  return (
    <span className={`po-date-pick${showBox ? ' show-box' : ''}`}>
      <button type="button" id={id} className={`po-date-btn${value ? ' has-value' : ''}${slip > 0 ? ' slipped' : ''}`} disabled={disabled} onClick={open}>
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
        {value ? <>{shortDate(value)} <span className="po-slip">{note}</span></> : 'Set forecast'}
      </button>
      <input
        ref={input}
        type="date"
        aria-label="Forecast date"
        tabIndex={showBox ? 0 : -1}
        value={value || ''}
        disabled={disabled}
        onChange={(e) => {
          setShowBox(false)
          onChange(e.target.value || null)
        }}
      />
      {value && (
        <button type="button" className="po-date-clear" aria-label="Clear the forecast" disabled={disabled} onClick={() => onChange(null)}>×</button>
      )}
    </span>
  )
}
