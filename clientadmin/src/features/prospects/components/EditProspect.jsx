import { useState } from 'react'
import { prospectsApi } from '@/features/prospects/api.js'
import { EDIT_LABELS, formProblems, mergeEdits, prospectBody, prospectForm } from '@/features/prospects/edit.js'
import { COUNTRY_CODES, countryName, prospectErrorMessage } from '@/features/prospects/rules.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// Fix a prospect's details. Sends only what changed, with the version read. If someone saved first, what the person
// typed is kept: the form is rebuilt from the latest record with their changes on top, and they save again.
export default function EditProspect({ orgId, prospect, onSaved, onCancel }) {
  const [base, setBase] = useState(prospect)
  const [form, setForm] = useState(() => prospectForm(prospect))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [conflict, setConflict] = useState(null)
  const [problems, setProblems] = useState({})
  const fieldErrors = { ...getFieldErrors(error), ...problems }
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  async function handleSubmit(e) {
    e.preventDefault()
    if (saving) return
    setError(null)
    setConflict(null)
    const found = formProblems(form)
    setProblems(found)
    if (Object.keys(found).length) return
    const body = prospectBody(base, form)
    if (Object.keys(body).length === 0) {
      onCancel()
      return
    }
    setSaving(true)
    try {
      onSaved(await prospectsApi.update(orgId, base.id, base.version, body))
    } catch (err) {
      setSaving(false)
      if (err?.code === 'VERSION_CONFLICT') {
        try {
          const latest = await prospectsApi.get(orgId, base.id)
          const merged = mergeEdits(base, form, latest)
          setBase(latest)
          setForm(merged.form)
          setConflict(merged.overlaps)
        } catch (loadError) {
          setError(loadError)
        }
        return
      }
      setError(err)
    }
  }

  const field = (key, props = {}) => (
    <div className="field">
      <label htmlFor={`pe-${key}`}>{EDIT_LABELS[key]}</label>
      <input id={`pe-${key}`} value={form[key]} onChange={(e) => set(key, e.target.value)} {...props} />
      {fieldErrors[key] && <div className="field-error">{fieldErrors[key]}</div>}
    </div>
  )

  return (
    <form className="inline-panel" onSubmit={handleSubmit}>
      <h3>Edit details</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        Correct what is wrong or add what is missing. A phone number needs its country code, like +91 98765 43210.
      </p>
      {conflict && (
        <div className="alert warning" role="alert">
          Someone else changed this prospect while you were editing. What you typed is still here, on top of their changes. Look it over, then save again.
          {conflict.length > 0 && ` You both changed: ${conflict.join(', ')}. Yours is kept.`}
        </div>
      )}
      <div className="grid-2">
        {field('company_name', { maxLength: 255 })}
        {field('website', { maxLength: 255, inputMode: 'url' })}
        {field('contact_name', { maxLength: 255 })}
        {field('contact_title', { maxLength: 255 })}
        {field('contact_email', { maxLength: 255, inputMode: 'email' })}
        {field('contact_phone', { maxLength: 50, inputMode: 'tel' })}
        {field('industry', { maxLength: 255 })}
        {field('employee_count', { inputMode: 'numeric' })}
        {field('address', { maxLength: 500 })}
        {field('city', { maxLength: 100 })}
        {field('region', { maxLength: 100 })}
        {field('postal_code', { maxLength: 20 })}
        <div className="field">
          <label htmlFor="pe-country">{EDIT_LABELS.country}</label>
          <select id="pe-country" value={form.country.toUpperCase()} onChange={(e) => set('country', e.target.value)}>
            <option value="">Unknown</option>
            {form.country && !COUNTRY_CODES.includes(form.country.toUpperCase()) && (
              <option value={form.country.toUpperCase()}>{countryName(form.country)}</option>
            )}
            {COUNTRY_CODES.map((code) => (
              <option key={code} value={code}>{countryName(code)}</option>
            ))}
          </select>
          <div className="muted small">The country decides whether this person may be contacted.</div>
          {fieldErrors.country && <div className="field-error">{fieldErrors.country}</div>}
        </div>
      </div>
      {error && Object.keys(getFieldErrors(error)).length === 0 && <ErrorBanner error={error} message={prospectErrorMessage(error)} />}
      <div className="row-actions">
        <button className="btn" type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}
