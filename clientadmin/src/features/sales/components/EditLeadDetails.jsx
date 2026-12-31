import { useState } from 'react'
import { leadsApi } from '@/features/sales/api.js'
import { leadDetailsBody, leadDetailsForm } from '@/features/sales/leadDetails.js'
import { LEAD_SOURCES, leadSourceLabel } from '@/features/sales/utils.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// Fix a mistyped name, email, phone or company (and its business line and source) instead of adding
// a second lead. Sends only what changed; the change goes on the lead's history.
export default function EditLeadDetails({ orgId, lead, verticals, segments = [], onSaved, onCancel }) {
  useHoldLive()
  const [form, setForm] = useState(() => leadDetailsForm(lead))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  // A business line no longer active still shows as the lead's own.
  const lines = verticals.some((v) => v.id === form.vertical_id) || !lead.vertical
    ? verticals
    : [{ id: lead.vertical.id, name: lead.vertical.name || 'Current business line' }, ...verticals]

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    const body = leadDetailsBody(lead, form)
    if (Object.keys(body).length === 0) {
      onSaved(null)
      return
    }
    setSaving(true)
    try {
      onSaved(await leadsApi.update(orgId, lead.id, lead.version, body))
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  const field = (key, label, props = {}) => (
    <div className="field">
      <label htmlFor={`ld-${key}`}>{label}</label>
      <input id={`ld-${key}`} value={form[key]} onChange={(e) => set(key, e.target.value)} {...props} />
      {fieldErrors[key] && <div className="field-error">{fieldErrors[key]}</div>}
    </div>
  )

  return (
    <form className="inline-panel" onSubmit={handleSubmit}>
      <h3>Edit lead details</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        Correct the lead while it is being worked. Once it is qualified its details are kept as they were.
      </p>
      <div className="grid-2">
        {field('contact_name', 'Name *', { required: true, maxLength: 255 })}
        {field('company_name', 'Company', { maxLength: 255 })}
        {field('contact_email', 'Email', { inputMode: 'email', maxLength: 255 })}
        {field('contact_phone', 'Phone', { maxLength: 50 })}
        <div className="field">
          <label htmlFor="ld-vertical">Business line</label>
          <select id="ld-vertical" value={form.vertical_id} onChange={(e) => set('vertical_id', e.target.value)}>
            <option value="">— None —</option>
            {lines.map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ld-source">Source *</label>
          <select id="ld-source" required value={form.source} onChange={(e) => set('source', e.target.value)}>
            {!LEAD_SOURCES[form.source] && form.source && <option value={form.source}>{leadSourceLabel(form.source)}</option>}
            {Object.entries(LEAD_SOURCES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        {(segments.length > 0 || form.market_segment_id) && (
          <div className="field">
            <label htmlFor="ld-segment">Market segment</label>
            <select id="ld-segment" value={form.market_segment_id} onChange={(e) => set('market_segment_id', e.target.value)}>
              <option value="">— None —</option>
              {form.market_segment_id && !segments.some((s) => s.id === form.market_segment_id) && (
                <option value={form.market_segment_id}>{lead.market_segment_name || 'Current segment (archived)'}</option>
              )}
              {segments.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
        )}
      </div>
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <div className="row-actions">
        <button className="btn" type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}
