import { useState } from 'react'
import { contractsApi } from '@/features/sales/api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { CONTRACT_TYPES } from '@/features/sales/utils.js'
import PaymentTermsEditor, { newTerm, termsTotal } from '@/features/sales/components/PaymentTermsEditor.jsx'
import { formatMoney } from '@/features/customers/utils.js'
import { feeTermLine, oneTimeLines, recurringLines } from '@/features/sales/sellingTerms.js'

// Turns an accepted quotation into a contract with a payment schedule (percentages total 100).
// Recurring lines become ongoing fees, billed every period from the start date; the percentages are
// of the one-time lines only.
export default function ContractForm({ orgId, quotation, onCreated, onCancel }) {
  const fees = recurringLines(quotation)
  const hasOneTime = oneTimeLines(quotation).length > 0 || fees.length === 0
  const [form, setForm] = useState({ contract_type: fees.length ? 'retainer' : 'project', start_date: todayIso(), end_date: '', sla_tier: '', customer_po_number: '', customer_po_date: '' })
  const [terms, setTerms] = useState([newTerm(1, '100')])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const { remaining } = termsTotal(terms)
  const totalWrong = hasOneTime && Math.abs(remaining) > 0.01
  // What each payment comes to, shown only when every line is one-time: the percentages are then
  // shares of the accepted quotation's grand total. With ongoing fees they are of the one-time lines.
  const value = fees.length ? null : quotation.totals?.grand_total

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const body = {
        quotation_id: quotation.id,
        contract_type: form.contract_type,
        start_date: form.start_date,
        payment_terms: !hasOneTime ? [] : terms.map((t, i) => {
          const term = {
            seq: i + 1,
            trigger_type: t.trigger_type,
            percent: Number(t.percent),
            due_offset_days: Number(t.due_offset_days || 0),
          }
          if (t.trigger_type === 'milestone' && t.milestone_code.trim()) term.milestone_code = t.milestone_code.trim()
          return term
        }),
      }
      if (form.end_date) body.end_date = form.end_date
      if (form.sla_tier.trim()) body.sla_tier = form.sla_tier.trim()
      if (form.customer_po_number.trim()) body.customer_po_number = form.customer_po_number.trim()
      if (form.customer_po_date) body.customer_po_date = form.customer_po_date
      onCreated(await contractsApi.create(orgId, body))
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <form className="inline-panel" onSubmit={handleSubmit}>
      <div className="form-panel-head">
        <div>
          <h3>Start onboarding: the agreement for {quotation.quote_no}</h3>
          <p className="form-panel-sub">Set contract dates, SLA tier, and the payment schedule before creating the contract draft.</p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={onCancel} disabled={saving}>Close</button>
      </div>
      {value && (
        <p className="muted small" style={{ marginTop: 0 }}>
          Contract value <strong>{formatMoney(value)}</strong> (the accepted quotation, with tax). Each payment below is a
          share of it, billed from the contract’s billing schedule once it is activated.
        </p>
      )}
      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor="ct-type">Type</label>
          <select id="ct-type" value={form.contract_type} onChange={(e) => set('contract_type', e.target.value)}>
            {Object.entries(CONTRACT_TYPES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ct-sla">SLA tier</label>
          <input id="ct-sla" placeholder="e.g. Standard, Priority 99.9%" value={form.sla_tier} onChange={(e) => set('sla_tier', e.target.value)} />
        </div>
      </div>
      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor="ct-start">Start date *</label>
          <input id="ct-start" type="date" required value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
          {fieldErrors.start_date && <div className="field-error">{fieldErrors.start_date}</div>}
        </div>
        <div className="field">
          <label htmlFor="ct-end">End date</label>
          <input
            id="ct-end"
            type="date"
            min={form.start_date || undefined}
            value={form.end_date}
            onChange={(e) => set('end_date', e.target.value)}
          />
          {fees.length > 0 && <div className="hint">Leave empty for ongoing work: the fees run until the contract is ended.</div>}
          {fieldErrors.end_date && <div className="field-error">{fieldErrors.end_date}</div>}
        </div>
      </div>

      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor="ct-po">Customer’s PO / work order number</label>
          <input
            id="ct-po"
            maxLength={100}
            value={form.customer_po_number}
            onChange={(e) => set('customer_po_number', e.target.value)}
          />
          <div className="hint">Printed on every invoice of this contract. It can be added later.</div>
          {fieldErrors.customer_po_number && <div className="field-error">{fieldErrors.customer_po_number}</div>}
        </div>
        <div className="field">
          <label htmlFor="ct-po-date">PO date</label>
          <input id="ct-po-date" type="date" value={form.customer_po_date} onChange={(e) => set('customer_po_date', e.target.value)} />
        </div>
      </div>

      {fees.length > 0 && (
        <div className="form-subsection">
          <div className="form-subsection-title">Ongoing fees</div>
          <p className="form-subsection-hint">Billed from the start date, one invoice line each period; amounts are before tax.</p>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {fees.map((item) => (
              <li key={item.line_no}>
                {item.description || `Line ${item.line_no}`}: {feeTermLine(item.terms, formatMoney(item.taxable_value), item.terms.minimum_fee != null ? formatMoney({ amount: item.terms.minimum_fee, currency: item.taxable_value?.currency }) : null)}
                {item.terms.minimum_term_periods ? `, min ${item.terms.minimum_term_periods} ${item.terms.billing_period}s` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasOneTime && (
      <div className="form-subsection">
      <div className="form-subsection-title">{fees.length ? 'Payment schedule for the one-time lines' : 'Payment schedule'}</div>
      <p className="form-subsection-hint">Split percentages across billing stages so the total equals 100%.</p>
      <PaymentTermsEditor terms={terms} setTerms={setTerms} value={value} />
      </div>
      )}
      <p className="muted small" style={{ margin: '8px 0 0' }}>
        Until anything is invoiced, the dates and payments can still be corrected from the contract’s page.
      </p>

      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}

      <div className="form-actions">
        <button className="btn" type="submit" disabled={saving || totalWrong}>
          {saving ? 'Starting…' : 'Start onboarding'}
        </button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}
