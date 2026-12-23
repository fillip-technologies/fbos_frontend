import { useState } from 'react'

// A link to hand on: shown in full (so it can be selected by hand) with a Copy button.
export default function CopyField({ id, label, value }) {
  const [copied, setCopied] = useState(null)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(value)
    } catch {
      setCopied(null)
      document.getElementById(id)?.select()
    }
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input id={id} className="mono" readOnly value={value} onFocus={(e) => e.target.select()} style={{ flex: 1 }} />
        <button type="button" className="btn secondary small-btn" onClick={copy}>{copied === value ? 'Copied' : 'Copy'}</button>
      </div>
    </div>
  )
}
