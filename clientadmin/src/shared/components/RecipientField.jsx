import { useState } from 'react'

// Loose on purpose: the mail server is the real judge, this only catches typing slips.
export const EMAIL = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/

// Chosen addresses as removable chips, plus a box to type more (Enter, comma or leaving the box adds them).
export function RecipientField({ id, label, values, onAdd, onRemove, required, serverError }) {
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(null)

  function commit() {
    const parts = text.split(/[\s,;]+/).filter(Boolean)
    if (!parts.length) return
    const bad = parts.filter((p) => !EMAIL.test(p))
    parts.filter((p) => EMAIL.test(p)).forEach(onAdd)
    setText(bad.join(', '))
    setInvalid(bad.length ? `${bad.join(', ')} ${bad.length > 1 ? 'are not email addresses' : 'is not an email address'}` : null)
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}{required && ' *'}</label>
      <div className="recipient-box">
        {values.map((address) => (
          <span key={address} className="recipient-chip">
            {address}
            <button type="button" aria-label={`Remove ${address}`} onClick={() => onRemove(address)}>×</button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          inputMode="email"
          placeholder={values.length ? 'Add another…' : 'Type an email address'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Backspace' && !text && values.length) {
              onRemove(values[values.length - 1])
            }
          }}
        />
      </div>
      {(invalid || serverError) && <div className="field-error">{invalid || serverError}</div>}
    </div>
  )
}

export default RecipientField
