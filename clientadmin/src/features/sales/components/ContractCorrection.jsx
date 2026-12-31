import { useState } from 'react'
import { contractsApi } from '@/features/sales/api.js'
import PaymentTermsEditor, { termsTotal } from '@/features/sales/components/PaymentTermsEditor.jsx'
import { correctionBody, correctionForm, termsEditable } from '@/features/sales/contractCorrection.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// Correct a contract's dates, payments and SLA tier before anything is billed (the customer's PO at
// any time). Sends only what changed; a save that changes nothing just closes.
export function CorrectContract({ orgId, contract, onSaved, onCancel }) {
  useHoldLive()
  const [form, setForm] = useState(() => correctionForm(contract))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const editTerms = termsEditable(contract) && form.terms.length > 0
  const totalWrong = editTerms && Math.abs(termsTotal(form.terms).remaining) > 0.01

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    const body = correctionBody(contract, form)
    if (Object.keys(body).length === 0) {
      onSaved(null)
      return
    }
    setSaving(true)
    try {
      onSaved(await contractsApi.correct(orgId, contract, body))
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <form className="inline-panel" onSubmit={handleSubmit}>
      <div className="form-panel-head">
        <div>
          <h3>Correct contract {contract.contract_no}</h3>
          <p className="form-panel-sub">
            Fix the dates or payments while nothing is invoiced, and the customer’s PO at any time. The change is noted on the
            contract’s history.
          </p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={onCancel} disabled={saving}>Close</button>
      </div>
      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor="cc-start">Start date *</label>
          <input id="cc-start" type="date" required value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
          {fieldErrors.start_date && <div className="field-error">{fieldErrors.start_date}</div>}
        </div>
        <div className="field">
          <label htmlFor="cc-end">End date</label>
          <input
            id="cc-end"
            type="date"
            min={form.start_date || undefined}
            value={form.end_date}
            onChange={(e) => set('end_date', e.target.value)}
          />
          <div className="hint">Leave empty for a contract with no end date.</div>
          {fieldErrors.end_date && <div className="field-error">{fieldErrors.end_date}</div>}
        </div>
      </div>
      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor="cc-sla">New SLA tier</label>
          <input
            id="cc-sla"
            maxLength={50}
            placeholder="Leave empty to keep the current one"
            value={form.sla_tier}
            onChange={(e) => set('sla_tier', e.target.value)}
          />
          {fieldErrors.sla_tier && <div className="field-error">{fieldErrors.sla_tier}</div>}
        </div>
      </div>
      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor="cc-po">Customer’s PO / work order number</label>
          <input id="cc-po" maxLength={100} value={form.customer_po_number} onChange={(e) => set('customer_po_number', e.target.value)} />
          <div className="hint">Can change even after invoicing; invoices already made keep theirs.</div>
          {fieldErrors.customer_po_number && <div className="field-error">{fieldErrors.customer_po_number}</div>}
        </div>
        <div className="field">
          <label htmlFor="cc-po-date">PO date</label>
          <input id="cc-po-date" type="date" value={form.customer_po_date} onChange={(e) => set('customer_po_date', e.target.value)} />
        </div>
      </div>

      {editTerms ? (
        <div className="form-subsection">
          <div className="form-subsection-title">Payment schedule</div>
          <p className="form-subsection-hint">Split percentages across billing stages so the total equals 100%.</p>
          <PaymentTermsEditor
            terms={form.terms}
            setTerms={(terms) => set('terms', terms)}
            value={contract.total_value}
          />
        </div>
      ) : (
        !termsEditable(contract) && (
          <p className="muted small" style={{ margin: '8px 0 0' }}>
            This contract has an ongoing fee, so its payments aren’t changed here: change the fee with “Change fee”.
          </p>
        )
      )}
      {contract.status === 'active' && (
        <p className="muted small" style={{ margin: '8px 0 0' }}>
          New dates or payments plan the billing schedule again: payments still planned are made again from them. A month
          that was skipped stays skipped, and nothing can change while a payment is ready to bill.
        </p>
      )}

      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}

      <div className="form-actions">
        <button className="btn" type="submit" disabled={saving || totalWrong} aria-busy={saving}>
          {saving ? 'Saving…' : 'Save correction'}
        </button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}

// Cancel a contract made by mistake, with the reason. Its planned payments are cancelled and its
// quotation can be onboarded again. Refused once billed or while a project is linked.
export function CancelContract({ orgId, contract, onCancelled, onClose }) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      onCancelled(await contractsApi.cancel(orgId, contract, reason.trim()))
    } catch (err) {
      // The usual copy for this code is about logging calls; here it is the projects that weren't checked.
      setError(err?.code === 'DELIVERY_SERVICE_UNAVAILABLE'
        ? new Error('Its projects couldn’t be checked right now, so the contract wasn’t cancelled. Try again in a moment.')
        : err)
      setSaving(false)
    }
  }

  return (
    <form className="inline-panel" onSubmit={handleSubmit}>
      <div className="form-panel-head">
        <div>
          <h3>Cancel contract {contract.contract_no}</h3>
          <p className="form-panel-sub">
            For a contract made by mistake. Nothing on it is billed any more, and its quotation can be onboarded again.
          </p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={onClose} disabled={saving}>Close</button>
      </div>
      <div className="field">
        <label htmlFor="cc-reason">Why is it cancelled? *</label>
        <textarea
          id="cc-reason"
          required
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Made from the wrong quotation"
        />
      </div>
      <p className="muted small" style={{ margin: '0 0 8px' }}>
        Once anything is invoiced it can’t be cancelled: end it instead. A contract with a project can’t be cancelled.
      </p>
      <ErrorBanner error={error} />
      <div className="form-actions">
        <button className="btn danger" type="submit" disabled={saving || !reason.trim()} aria-busy={saving}>
          {saving ? 'Cancelling…' : 'Cancel contract'}
        </button>
        <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>Keep it</button>
      </div>
    </form>
  )
}
