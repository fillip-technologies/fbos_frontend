import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { customersApi } from '@/features/customers/api.js'
import { GST_STATES, addressFromForm, addressToForm } from '@/features/customers/utils.js'
import { friendlyMessage, getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { useRecordForm } from '@/shared/utils/useRecordForm.js'

const toBillingForm = (c) => ({
  legal_name: c.legal_name || '',
  gstin: c.gstin || '',
  address: addressToForm(c.billing_address),
})

// Inline customer billing address & GSTIN editor. Rendered inside a <div> rather than <form> so it
// can safely open inside both standalone cards and error banners nested inside existing forms.
export default function CustomerBillingForm({
  orgId,
  clientId,
  initialCustomer = null,
  onSaved,
  onCancel,
}) {
  const boxRef = useRef(null)
  const customerQuery = useQuery(
    ['customer', orgId, clientId],
    ({ signal }) => customersApi.get(orgId, clientId, { signal }),
    { enabled: Boolean(orgId && clientId && !initialCustomer) },
  )
  const customer = initialCustomer || customerQuery.data
  const { form, setForm, base, rebase } = useRecordForm(customer, toBillingForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  if (error?.code === 'GSTIN_INVALID' || error?.code === 'DUPLICATE_CLIENT') {
    fieldErrors.gstin = friendlyMessage(error)
  }

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const setAddress = (k, v) => setForm((f) => ({ ...f, address: { ...f.address, [k]: v } }))

  async function save() {
    if (!customer || !form || !base) return
    const controls = boxRef.current ? Array.from(boxRef.current.querySelectorAll('input, select')) : []
    for (const el of controls) {
      if (!el.reportValidity()) return
    }
    setError(null)
    setSaving(true)
    try {
      const original = toBillingForm(base)
      const body = {}
      if (form.legal_name.trim() && form.legal_name.trim() !== original.legal_name) {
        body.legal_name = form.legal_name.trim()
      }
      if (form.gstin.trim() && form.gstin.trim() !== original.gstin) {
        body.gstin = form.gstin.trim()
      }
      const address = addressFromForm(form.address)
      if (!base.billing_address || JSON.stringify(address) !== JSON.stringify(addressFromForm(original.address))) {
        body.billing_address = address
      }
      const updated = Object.keys(body).length
        ? await customersApi.update(orgId, customer.id, base.version, body)
        : base
      if (!initialCustomer) customerQuery.setData(updated)
      rebase(updated)
      invalidate(['customer', orgId])
      invalidate(['customers', orgId])
      invalidate(['customer-tax-profile', orgId, customer.id])
      onSaved?.(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) {
      e.preventDefault()
      save()
    }
  }

  if ((customerQuery.loading && !customer) || (customer && !form)) {
    return (
      <div className="inline-panel" style={{ marginTop: 10 }}>
        <PanelSkeleton lines={3} />
      </div>
    )
  }

  if (!customer) {
    return (
      <div className="inline-panel" style={{ marginTop: 10 }}>
        <ErrorBanner error={customerQuery.error} onRetry={customerQuery.reload} />
        <div className="row-actions">
          <Link className="btn secondary small-btn" to={`/customers/${clientId}`}>Open customer page</Link>
          {onCancel && <button type="button" className="btn secondary small-btn" onClick={onCancel}>Close</button>}
        </div>
      </div>
    )
  }

  return (
    <div ref={boxRef} className="inline-panel" style={{ marginTop: 10 }} onKeyDown={onKeyDown}>
      <div className="form-panel-head">
        <div>
          <h3>Billing details · {customer.name}</h3>
          <p className="form-panel-sub">
            Adding the billing state lets Growth Management calculate tax and place of supply cleanly.
          </p>
        </div>
        {onCancel && (
          <button type="button" className="btn secondary small-btn" onClick={onCancel} disabled={saving}>Close</button>
        )}
      </div>

      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor={`cb-legal-${clientId}`}>Legal name</label>
          <input
            id={`cb-legal-${clientId}`}
            maxLength={512}
            placeholder="Registered business name"
            value={form.legal_name}
            onChange={(e) => set('legal_name', e.target.value)}
          />
          {fieldErrors.legal_name && <div className="field-error">{fieldErrors.legal_name}</div>}
        </div>
        <div className="field">
          <label htmlFor={`cb-gstin-${clientId}`}>GSTIN (optional)</label>
          <input
            id={`cb-gstin-${clientId}`}
            className="mono-input"
            maxLength={15}
            placeholder="15-character GSTIN"
            value={form.gstin}
            onChange={(e) => set('gstin', e.target.value.toUpperCase())}
          />
          <div className="hint">Must start with the two-digit billing state code below.</div>
          {fieldErrors.gstin && <div className="field-error">{fieldErrors.gstin}</div>}
        </div>
      </div>

      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor={`cb-line1-${clientId}`}>Address line 1 *</label>
          <input
            id={`cb-line1-${clientId}`}
            required
            placeholder="Street, building, or office number"
            value={form.address.line1}
            onChange={(e) => setAddress('line1', e.target.value)}
          />
          {fieldErrors.line1 && <div className="field-error">{fieldErrors.line1}</div>}
        </div>
        <div className="field">
          <label htmlFor={`cb-line2-${clientId}`}>Address line 2</label>
          <input
            id={`cb-line2-${clientId}`}
            placeholder="Area, landmark (optional)"
            value={form.address.line2}
            onChange={(e) => setAddress('line2', e.target.value)}
          />
        </div>
      </div>

      <div className="grid-3 form-narrow">
        <div className="field">
          <label htmlFor={`cb-city-${clientId}`}>City *</label>
          <input
            id={`cb-city-${clientId}`}
            required
            value={form.address.city}
            onChange={(e) => setAddress('city', e.target.value)}
          />
          {fieldErrors.city && <div className="field-error">{fieldErrors.city}</div>}
        </div>
        <div className="field">
          <label htmlFor={`cb-state-${clientId}`}>State *</label>
          <select
            id={`cb-state-${clientId}`}
            required
            value={form.address.state_code}
            onChange={(e) => setAddress('state_code', e.target.value)}
          >
            <option value="">Select state…</option>
            {GST_STATES.map((s) => (
              <option key={s.code} value={s.code}>{s.code} · {s.name}</option>
            ))}
          </select>
          {(fieldErrors.state_code || fieldErrors.state) && (
            <div className="field-error">{fieldErrors.state_code || fieldErrors.state}</div>
          )}
        </div>
        <div className="field">
          <label htmlFor={`cb-pin-${clientId}`}>PIN code *</label>
          <input
            id={`cb-pin-${clientId}`}
            required
            value={form.address.postal_code}
            onChange={(e) => setAddress('postal_code', e.target.value)}
          />
          {fieldErrors.postal_code && <div className="field-error">{fieldErrors.postal_code}</div>}
        </div>
      </div>

      <div className="grid-3 form-narrow">
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor={`cb-country-${clientId}`}>Country</label>
          <input
            id={`cb-country-${clientId}`}
            className="mono-input"
            maxLength={2}
            placeholder="IN"
            value={form.address.country}
            onChange={(e) => setAddress('country', e.target.value.toUpperCase())}
          />
          {fieldErrors.country && <div className="field-error">{fieldErrors.country}</div>}
        </div>
      </div>

      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}

      <div className="form-actions">
        <button type="button" className="btn" onClick={save} disabled={saving} aria-busy={saving}>
          {saving ? 'Saving…' : 'Save billing details'}
        </button>
        {onCancel && (
          <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
        )}
        <Link className="link-btn small" to={`/customers/${clientId}?tab=tax`} style={{ marginLeft: 'auto' }}>
          Open tax profile
        </Link>
      </div>
    </div>
  )
}
