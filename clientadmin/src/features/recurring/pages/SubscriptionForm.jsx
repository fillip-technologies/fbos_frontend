import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { customersApi } from '@/features/customers/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import '@/features/payables/payables.css'
import { vendorsApi } from '@/features/payables/api.js'
import { subscriptionsApi } from '@/features/recurring/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

const EMPTY_ITEM = { description: '', quantity: '1.000', unit_price: '', tax_category_code: '', hsn_sac: '' }

export default function SubscriptionForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()

  const existingQ = useQuery(
    ['subscription', orgId, id],
    ({ signal }) => subscriptionsApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId && isEdit), live: false },
  )
  const customersQ = useQuery(
    ['customers-picker', orgId],
    ({ signal }) => customersApi.list(orgId, { limit: 100 }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const vendorsQ = useQuery(
    ['vendors-picker', orgId],
    ({ signal }) => vendorsApi.list(orgId, { limit: 100 }, { signal }),
    { enabled: Boolean(orgId) },
  )

  const [form, setForm] = useState({
    customer_id: '',
    vendor_id: '',
    category: '',
    name: '',
    reference_no: '',
    managed_by: 'us',
    billing: 'invoice',
    currency: 'INR',
    period: 'month',
    bill_timing: 'advance',
    prorate_first_period: true,
    start_date: '',
    end_date: '',
    next_bill_date: '',
    renewal_date: '',
    auto_renew: false,
    uplift_percent: '0.0000',
    notice_days: '',
    minimum_term_periods: '',
    cost_amount: '',
    cost_period: '',
    notes: '',
  })
  const [items, setItems] = useState([{ ...EMPTY_ITEM }])
  const [version, setVersion] = useState(1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    const s = existingQ.data
    if (!s) return
    setVersion(s.version)
    setForm({
      customer_id: s.customer_id || '',
      vendor_id: s.vendor_id || '',
      category: s.category || '',
      name: s.name || '',
      reference_no: s.reference_no || '',
      managed_by: s.managed_by || 'us',
      billing: s.billing || 'none',
      currency: s.currency || 'INR',
      period: s.period || 'month',
      bill_timing: s.bill_timing || 'advance',
      prorate_first_period: Boolean(s.prorate_first_period),
      start_date: s.start_date || '',
      end_date: s.end_date || '',
      next_bill_date: s.next_bill_date || '',
      renewal_date: s.renewal_date || '',
      auto_renew: Boolean(s.auto_renew),
      uplift_percent: s.uplift_percent || '0.0000',
      notice_days: s.notice_days ?? '',
      minimum_term_periods: s.minimum_term_periods ?? '',
      cost_amount: s.cost_amount ?? '',
      cost_period: s.cost_period || '',
      notes: s.notes || '',
    })
    setItems(
      s.items?.length
        ? s.items.map((i) => ({
            description: i.description,
            quantity: String(i.quantity),
            unit_price: String(i.unit_price),
            tax_category_code: i.tax_category_code || '',
            hsn_sac: i.hsn_sac || '',
          }))
        : [{ ...EMPTY_ITEM }],
    )
  }, [existingQ.data])

  const set = (key, val) => setForm((f) => ({ ...f, [key]: val }))

  function setItem(idx, key, val) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [key]: val } : it)))
  }

  async function onSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const cleanItems = items
      .filter((i) => i.description.trim() && i.unit_price !== '')
      .map((i) => ({
        description: i.description.trim(),
        quantity: Number(i.quantity) || 1,
        unit_price: i.unit_price,
        tax_category_code: i.tax_category_code.trim() || null,
        hsn_sac: i.hsn_sac.trim() || null,
      }))
    const payload = {
      ...(isEdit ? {} : { customer_id: form.customer_id }),
      vendor_id: form.vendor_id || null,
      category: form.category.trim() || null,
      name: form.name.trim(),
      reference_no: form.reference_no.trim() || null,
      managed_by: form.managed_by,
      billing: form.billing,
      currency: form.currency,
      period: form.period,
      bill_timing: form.bill_timing,
      prorate_first_period: form.prorate_first_period,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      next_bill_date: form.next_bill_date || null,
      renewal_date: form.renewal_date || null,
      auto_renew: form.auto_renew,
      uplift_percent: form.uplift_percent || '0',
      notice_days: form.notice_days === '' ? null : Number(form.notice_days),
      minimum_term_periods: form.minimum_term_periods === '' ? null : Number(form.minimum_term_periods),
      cost_amount: form.cost_amount === '' ? null : form.cost_amount,
      cost_period: form.cost_period || null,
      notes: form.notes.trim() || null,
      items: cleanItems,
    }
    try {
      const saved = isEdit
        ? await subscriptionsApi.update(orgId, id, payload, version)
        : await subscriptionsApi.create(orgId, payload)
      navigate(`/subscriptions/${saved.id}`)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  if (isEdit && existingQ.loading && !existingQ.data) return <PanelSkeleton />
  const customers = customersQ.data?.data ?? []
  const vendors = vendorsQ.data?.data ?? []
  const backTo = isEdit ? `/subscriptions/${id}` : '/subscriptions'

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{isEdit ? 'Edit subscription' : 'New subscription'}</h1>
          <p className="muted small pb-sub">
            Track a recurring service for a customer and optionally draft its invoice each period.
          </p>
        </div>
        <Link className="btn secondary" to={backTo}>Cancel</Link>
      </div>

      <ErrorBanner error={error || existingQ.error} />
      <form className="panel" onSubmit={onSubmit}>
        <section className="pb-section">
          <h2 className="pb-section-title">Subscription</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="sub-name">Name *</label>
              <input id="sub-name" required value={form.name} onChange={(e) => set('name', e.target.value)} />
            </div>
            {!isEdit && (
              <div className="field">
                <label htmlFor="sub-customer">Customer *</label>
                <select id="sub-customer" required value={form.customer_id} onChange={(e) => set('customer_id', e.target.value)}>
                  <option value="">Choose customer…</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}
            <div className="field">
              <label htmlFor="sub-vendor">Provider / vendor</label>
              <select id="sub-vendor" value={form.vendor_id} onChange={(e) => set('vendor_id', e.target.value)}>
                <option value="">None</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sub-category">Category</label>
              <input id="sub-category" value={form.category} onChange={(e) => set('category', e.target.value)} placeholder="Hosting, Domain, Insurance…" />
            </div>
            <div className="field">
              <label htmlFor="sub-managed">Managed by</label>
              <select id="sub-managed" value={form.managed_by} onChange={(e) => set('managed_by', e.target.value)}>
                <option value="us">Us</option>
                <option value="client">Customer</option>
                <option value="third_party">Third party</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="sub-ref">Reference no.</label>
              <input id="sub-ref" value={form.reference_no} onChange={(e) => set('reference_no', e.target.value)} />
            </div>
          </div>
        </section>

        <section className="pb-section">
          <h2 className="pb-section-title">Billing</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="sub-billing">Billing mode</label>
              <select id="sub-billing" value={form.billing} onChange={(e) => set('billing', e.target.value)}>
                <option value="invoice">Invoiced here</option>
                <option value="none">Tracked only</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="sub-period">Period</label>
              <select id="sub-period" value={form.period} onChange={(e) => set('period', e.target.value)}>
                <option value="month">Monthly</option>
                <option value="quarter">Quarterly</option>
                <option value="half_year">Half-yearly</option>
                <option value="year">Yearly</option>
                <option value="one_time">One-time</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="sub-timing">Timing</label>
              <select id="sub-timing" value={form.bill_timing} onChange={(e) => set('bill_timing', e.target.value)}>
                <option value="advance">Advance</option>
                <option value="arrears">Arrears</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="sub-currency">Currency</label>
              <input id="sub-currency" maxLength={3} value={form.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} />
            </div>
          </div>
          <div className="pb-check-group">
            <label className="pb-check-label">
              <input type="checkbox" checked={form.prorate_first_period} onChange={(e) => set('prorate_first_period', e.target.checked)} />
              Prorate a short last period
            </label>
          </div>
        </section>

        <section className="pb-section">
          <h2 className="pb-section-title">Dates and renewal</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="sub-start">Start date</label>
              <input id="sub-start" type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sub-end">End date</label>
              <input id="sub-end" type="date" value={form.end_date} onChange={(e) => set('end_date', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sub-next">Next bill date</label>
              <input id="sub-next" type="date" value={form.next_bill_date} onChange={(e) => set('next_bill_date', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sub-renewal">Renewal date</label>
              <input id="sub-renewal" type="date" value={form.renewal_date} onChange={(e) => set('renewal_date', e.target.value)} />
            </div>
          </div>
          <div className="pb-check-group">
            <label className="pb-check-label">
              <input type="checkbox" checked={form.auto_renew} onChange={(e) => set('auto_renew', e.target.checked)} />
              Auto-renew
            </label>
          </div>
        </section>

        <section className="pb-section">
          <h2 className="pb-section-title">Cost and terms</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="sub-cost">Expected cost (when no bill linked)</label>
              <input id="sub-cost" type="number" step="0.01" min="0" value={form.cost_amount} onChange={(e) => set('cost_amount', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sub-uplift">Renewal uplift (%)</label>
              <input id="sub-uplift" type="number" step="0.01" min="0" max="100" value={form.uplift_percent} onChange={(e) => set('uplift_percent', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sub-notice">Notice days</label>
              <input id="sub-notice" type="number" min="0" max="365" value={form.notice_days} onChange={(e) => set('notice_days', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sub-min-term">Minimum term (periods)</label>
              <input id="sub-min-term" type="number" min="0" max="120" value={form.minimum_term_periods} onChange={(e) => set('minimum_term_periods', e.target.value)} />
            </div>
          </div>
        </section>

        <section className="pb-section">
          <h2 className="pb-section-title">Items</h2>
          <div className="pb-lines-scroll">
            <table className="pb-lines-table">
              <thead>
                <tr>
                  <th className="pb-col-desc">Description</th>
                  <th className="pb-col-qty">Qty</th>
                  <th className="pb-col-rate">Unit price</th>
                  <th className="pb-col-tax">Tax category</th>
                  <th className="pb-col-act" />
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        aria-label={`Item ${idx + 1} description`}
                        type="text"
                        placeholder="Description"
                        value={item.description}
                        onChange={(e) => setItem(idx, 'description', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Item ${idx + 1} quantity`}
                        type="number"
                        step="0.001"
                        min="0.001"
                        placeholder="Qty"
                        value={item.quantity}
                        onChange={(e) => setItem(idx, 'quantity', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Item ${idx + 1} unit price`}
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={item.unit_price}
                        onChange={(e) => setItem(idx, 'unit_price', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Item ${idx + 1} tax category`}
                        type="text"
                        placeholder="Tax category"
                        value={item.tax_category_code}
                        onChange={(e) => setItem(idx, 'tax_category_code', e.target.value)}
                      />
                    </td>
                    <td className="pb-cell-center">
                      {items.length > 1 && (
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          aria-label={`Remove item ${idx + 1}`}
                          onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn secondary small-btn" onClick={() => setItems((prev) => [...prev, { ...EMPTY_ITEM }])}>
              + Add item
            </button>
          </div>
        </section>

        <section className="pb-section">
          <h2 className="pb-section-title">Notes</h2>
          <div className="field">
            <label htmlFor="sub-notes">Notes</label>
            <textarea id="sub-notes" rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </div>
        </section>

        <div className="pb-form-actions">
          <Link className="btn secondary" to={backTo}>Cancel</Link>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create subscription'}
          </button>
        </div>
      </form>
    </div>
  )
}
