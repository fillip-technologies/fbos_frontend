import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { expenseCategoriesApi, ledgerApi } from '@/features/finance/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { vendorsApi } from '@/features/payables/api.js'
import '@/features/payables/payables.css'
import { recurringBillsApi, subscriptionsApi } from '@/features/recurring/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

const EMPTY_LINE = {
  description: '',
  ledger_account_id: '',
  expense_category_id: '',
  quantity: '1.000',
  unit_price: '',
  subscription_id: '',
  itc_claimable: true,
}

export default function RecurringBillForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()

  const existingQ = useQuery(
    ['recurring-bill', orgId, id],
    ({ signal }) => recurringBillsApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId && isEdit), live: false },
  )
  const vendorsQ = useQuery(['vendors-picker', orgId], ({ signal }) => vendorsApi.list(orgId, { limit: 100 }, { signal }), { enabled: Boolean(orgId) })
  const accountsQ = useQuery(['ledger-accounts-picker', orgId], ({ signal }) => ledgerApi.accounts(orgId, { activeOnly: true }, { signal }), { enabled: Boolean(orgId) })
  const categoriesQ = useQuery(['expense-categories-picker', orgId], ({ signal }) => expenseCategoriesApi.list(orgId, {}, { signal }), { enabled: Boolean(orgId) })
  const subsQ = useQuery(['subscriptions-picker', orgId], ({ signal }) => subscriptionsApi.list(orgId, { limit: 100 }, { signal }), { enabled: Boolean(orgId) })

  const [form, setForm] = useState({
    vendor_id: '',
    name: '',
    currency: 'INR',
    period: 'month',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: '',
    next_bill_date: '',
    due_days: '15',
    notes: '',
  })
  const [lines, setLines] = useState([{ ...EMPTY_LINE }])
  const [version, setVersion] = useState(1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    const rb = existingQ.data
    if (!rb) return
    setVersion(rb.version)
    setForm({
      vendor_id: rb.vendor_id || '',
      name: rb.name || '',
      currency: rb.currency || 'INR',
      period: rb.period || 'month',
      start_date: rb.start_date || '',
      end_date: rb.end_date || '',
      next_bill_date: rb.next_bill_date || '',
      due_days: String(rb.due_days ?? 0),
      notes: rb.notes || '',
    })
    setLines(
      rb.lines?.length
        ? rb.lines.map((l) => ({
            description: l.description,
            ledger_account_id: l.ledger_account_id || '',
            expense_category_id: l.expense_category_id || '',
            quantity: String(l.quantity),
            unit_price: String(l.unit_price),
            subscription_id: l.subscription_id || '',
            itc_claimable: Boolean(l.itc_claimable),
          }))
        : [{ ...EMPTY_LINE }],
    )
  }, [existingQ.data])

  const set = (key, val) => setForm((f) => ({ ...f, [key]: val }))
  const setLine = (idx, key, val) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, [key]: val } : l)))

  async function onSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const payload = {
      vendor_id: form.vendor_id,
      name: form.name.trim(),
      currency: form.currency,
      period: form.period,
      start_date: form.start_date,
      end_date: form.end_date || null,
      next_bill_date: form.next_bill_date || null,
      due_days: Number(form.due_days) || 0,
      notes: form.notes.trim() || null,
      lines: lines
        .filter((l) => l.description.trim() && l.unit_price !== '')
        .map((l) => ({
          description: l.description.trim(),
          ledger_account_id: l.ledger_account_id || null,
          expense_category_id: l.expense_category_id || null,
          quantity: Number(l.quantity) || 1,
          unit_price: l.unit_price,
          subscription_id: l.subscription_id || null,
          itc_claimable: Boolean(l.itc_claimable),
        })),
    }
    try {
      if (isEdit) await recurringBillsApi.update(orgId, id, payload, version)
      else await recurringBillsApi.create(orgId, payload)
      navigate('/recurring-bills')
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  if (isEdit && existingQ.loading && !existingQ.data) return <PanelSkeleton />
  const vendors = vendorsQ.data?.data ?? []
  const accounts = (accountsQ.data?.data ?? accountsQ.data ?? []).filter((a) => a.account_type === 'expense')
  const categories = categoriesQ.data?.data ?? categoriesQ.data ?? []
  const subs = subsQ.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{isEdit ? 'Edit recurring bill' : 'New recurring bill'}</h1>
          <p className="muted small pb-sub">
            Each scheduled date creates a draft vendor bill ready for approval and posting.
          </p>
        </div>
        <Link className="btn secondary" to="/recurring-bills">Cancel</Link>
      </div>

      <ErrorBanner error={error || existingQ.error} />
      <form className="panel" onSubmit={onSubmit}>
        <section className="pb-section">
          <h2 className="pb-section-title">Vendor and dates</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="rb-name">Name *</label>
              <input id="rb-name" required value={form.name} onChange={(e) => set('name', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rb-vendor">Vendor *</label>
              <select id="rb-vendor" required value={form.vendor_id} onChange={(e) => set('vendor_id', e.target.value)}>
                <option value="">Choose vendor…</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="rb-period">Period</label>
              <select id="rb-period" value={form.period} onChange={(e) => set('period', e.target.value)}>
                <option value="month">Monthly</option>
                <option value="quarter">Quarterly</option>
                <option value="half_year">Half-yearly</option>
                <option value="year">Yearly</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="rb-currency">Currency</label>
              <input id="rb-currency" maxLength={3} value={form.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} />
            </div>
            <div className="field">
              <label htmlFor="rb-start">Start date *</label>
              <input id="rb-start" type="date" required value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rb-end">End date</label>
              <input id="rb-end" type="date" value={form.end_date} onChange={(e) => set('end_date', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rb-next">Next bill date</label>
              <input id="rb-next" type="date" value={form.next_bill_date} onChange={(e) => set('next_bill_date', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="rb-due">Due days after bill date</label>
              <input id="rb-due" type="number" min="0" max="365" value={form.due_days} onChange={(e) => set('due_days', e.target.value)} />
            </div>
          </div>
        </section>

        <section className="pb-section">
          <h2 className="pb-section-title">Lines</h2>
          <div className="pb-lines-scroll">
            <table className="pb-lines-table">
              <thead>
                <tr>
                  <th className="pb-col-desc">Description</th>
                  <th className="pb-col-acct">Account</th>
                  <th className="pb-col-tax">Category</th>
                  <th className="pb-col-qty">Qty</th>
                  <th className="pb-col-rate">Rate</th>
                  <th className="pb-col-itc">ITC</th>
                  <th className="pb-col-act" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={idx}>
                    <td>
                      <input
                        aria-label={`Line ${idx + 1} description`}
                        type="text"
                        placeholder="Item"
                        value={line.description}
                        onChange={(e) => setLine(idx, 'description', e.target.value)}
                        required
                      />
                      <select
                        className="pb-sub-select"
                        value={line.subscription_id}
                        onChange={(e) => setLine(idx, 'subscription_id', e.target.value)}
                        aria-label={`Line ${idx + 1} subscription`}
                      >
                        <option value="">No subscription</option>
                        {subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={`Line ${idx + 1} account`}
                        value={line.ledger_account_id}
                        onChange={(e) => setLine(idx, 'ledger_account_id', e.target.value)}
                      >
                        <option value="">Account…</option>
                        {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={`Line ${idx + 1} category`}
                        value={line.expense_category_id}
                        onChange={(e) => setLine(idx, 'expense_category_id', e.target.value)}
                      >
                        <option value="">Category…</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <input
                        aria-label={`Line ${idx + 1} quantity`}
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={line.quantity}
                        onChange={(e) => setLine(idx, 'quantity', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Line ${idx + 1} unit price`}
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Price"
                        value={line.unit_price}
                        onChange={(e) => setLine(idx, 'unit_price', e.target.value)}
                        required
                      />
                    </td>
                    <td className="pb-cell-center">
                      <input
                        aria-label={`Line ${idx + 1} input tax credit claimable`}
                        type="checkbox"
                        checked={Boolean(line.itc_claimable)}
                        onChange={(e) => setLine(idx, 'itc_claimable', e.target.checked)}
                      />
                    </td>
                    <td className="pb-cell-center">
                      {lines.length > 1 && (
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          aria-label={`Remove line ${idx + 1}`}
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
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
            <button type="button" className="btn secondary small-btn" onClick={() => setLines((prev) => [...prev, { ...EMPTY_LINE }])}>
              + Add line
            </button>
          </div>
        </section>

        <section className="pb-section">
          <h2 className="pb-section-title">Notes</h2>
          <div className="field">
            <label htmlFor="rb-notes">Notes</label>
            <textarea id="rb-notes" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </div>
        </section>

        <div className="pb-form-actions">
          <Link className="btn secondary" to="/recurring-bills">Cancel</Link>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create recurring bill'}
          </button>
        </div>
      </form>
    </div>
  )
}
