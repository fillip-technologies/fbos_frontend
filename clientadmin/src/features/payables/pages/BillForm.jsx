import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { assetsApi } from '@/features/assets/api.js'
import { ledgerApi } from '@/features/finance/api.js'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { billsApi, vendorsApi } from '@/features/payables/api.js'
import { subscriptionsApi } from '@/features/recurring/api.js'
import { hasMsmeWarning, TDS_SECTIONS } from '@/features/payables/payables.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'

const TAX_CATEGORIES = [
  { value: '', label: 'No GST' },
  { value: 'SVC_18', label: 'Services 18%' },
  { value: 'SVC_5', label: 'Services 5%' },
  { value: 'GOODS_18', label: 'Goods 18%' },
  { value: 'GOODS_5', label: 'Goods 5%' },
  { value: 'GOODS_3', label: 'Goods 3%' },
  { value: 'GOODS_40', label: 'Goods 40%' },
  { value: 'EXEMPT', label: 'Exempt' },
]

const emptyLine = (itcDefault = true) => ({
  line_kind: 'expense',
  ledger_account_id: '',
  description: '',
  hsn_sac: '',
  quantity: '1',
  unit_price: '',
  discount_amount: '0',
  tax_category_code: '',
  itc_claimable: itcDefault,
  asset_id: '',
  subscription_id: '',
})

export default function BillForm() {
  const { id } = useParams()
  const editing = Boolean(id)
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canAssets = hasAccess(user, ACCESS.assets)
  const canSubs = hasAccess(user, ACCESS.subscriptions)

  const existingQ = useQuery(['bill', orgId, id], ({ signal }) => billsApi.get(orgId, id, { signal }), { enabled: Boolean(orgId && id) })
  const vendorsQ = useLookup(['vendors', orgId, 'options'], ({ signal }) => vendorsApi.list(orgId, { status: 'active', limit: 100 }, { signal }), { enabled: Boolean(orgId) })
  const accountsQ = useLookup(['finance-ledger-accounts', orgId], ({ signal }) => ledgerApi.accounts(orgId, { activeOnly: true }, { signal }), { enabled: Boolean(orgId) })
  const assetsQ = useLookup(['assets', orgId, 'options'], ({ signal }) => assetsApi.list(orgId, { limit: 100 }, { signal }), { enabled: Boolean(orgId && canAssets) })
  const subsQ = useLookup(['subscriptions', orgId, 'options'], ({ signal }) => subscriptionsApi.list(orgId, { limit: 100 }, { signal }), { enabled: Boolean(orgId && canSubs) })

  const [vendorId, setVendorId] = useState(search.get('vendor') || '')
  const [vendorInvoiceNo, setVendorInvoiceNo] = useState('')
  const [billDate, setBillDate] = useState(todayIso())
  const [dueDate, setDueDate] = useState('')
  const [reverseCharge, setReverseCharge] = useState(false)
  const [tdsEnabled, setTdsEnabled] = useState(true)
  const [tdsSection, setTdsSection] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState([emptyLine()])
  const [preview, setPreview] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [loadedId, setLoadedId] = useState(null)

  const vendors = vendorsQ.data?.data ?? []
  const selectedVendor = vendors.find((v) => v.id === vendorId)
  const accounts = (accountsQ.data?.data ?? []).filter((a) => a.account_type === 'expense' || a.sub_type === 'fixed_asset')
  const assetList = assetsQ.data?.data ?? []
  const subList = subsQ.data?.data ?? []

  useEffect(() => {
    const b = existingQ.data
    if (!b || loadedId === b.id) return
    setLoadedId(b.id)
    setVendorId(b.vendor_id)
    setVendorInvoiceNo(b.vendor_invoice_no || '')
    setBillDate(b.bill_date)
    setDueDate(b.due_date || '')
    setReverseCharge(Boolean(b.reverse_charge))
    setTdsEnabled(Boolean(b.tds_enabled))
    setTdsSection(b.tds_section || '')
    setNotes(b.notes || '')
    setLines(b.lines.map((l) => ({
      line_kind: l.line_kind,
      ledger_account_id: l.ledger_account_id || '',
      description: l.description,
      hsn_sac: l.hsn_sac || '',
      quantity: String(l.quantity),
      unit_price: String(l.unit_price),
      discount_amount: String(l.discount_amount || '0'),
      tax_category_code: l.tax_category_code || '',
      itc_claimable: Boolean(l.itc_claimable),
      asset_id: l.asset_id || '',
      subscription_id: l.subscription_id || '',
    })))
  }, [existingQ.data, loadedId])

  useEffect(() => {
    if (!vendorId || editing) return
    const v = vendors.find((x) => x.id === vendorId)
    if (v && !tdsSection && v.default_tds_section) setTdsSection(v.default_tds_section)
  }, [vendorId, vendors, editing, tdsSection])

  function cleanLines() {
    return lines
      .filter((l) => l.description.trim() && l.unit_price !== '')
      .map((l) => ({
        line_kind: l.line_kind,
        ledger_account_id: l.ledger_account_id || null,
        description: l.description.trim(),
        hsn_sac: l.hsn_sac.trim() || null,
        quantity: Number(l.quantity || 1),
        unit_price: String(l.unit_price),
        discount_amount: String(l.discount_amount || '0'),
        tax_category_code: l.tax_category_code || null,
        itc_claimable: Boolean(l.itc_claimable),
        asset_id: l.line_kind === 'asset' ? l.asset_id || null : null,
        subscription_id: l.subscription_id || null,
      }))
  }

  async function refreshPreview() {
    const cleaned = cleanLines()
    if (!vendorId || cleaned.length === 0) return
    setError(null)
    try {
      const p = await billsApi.preview(orgId, {
        vendor_id: vendorId,
        bill_date: billDate,
        due_date: dueDate || null,
        reverse_charge: reverseCharge,
        tds_enabled: tdsEnabled,
        tds_section: tdsSection || null,
        lines: cleaned,
      })
      setPreview(p)
    } catch (err) {
      setError(err)
    }
  }

  function updateLine(idx, key, value) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, [key]: value } : l)))
  }

  async function submit(e, submitNow = true) {
    e.preventDefault()
    const cleaned = cleanLines()
    if (!vendorId) { setError({ message: 'Choose a vendor.' }); return }
    if (cleaned.length === 0) { setError({ message: 'Add at least one bill line.' }); return }
    setSaving(true)
    setError(null)
    try {
      const body = {
        vendor_id: vendorId,
        vendor_invoice_no: vendorInvoiceNo.trim() || null,
        bill_date: billDate,
        due_date: dueDate || null,
        reverse_charge: reverseCharge,
        tds_enabled: tdsEnabled,
        tds_section: tdsSection || null,
        notes: notes.trim() || null,
        lines: cleaned,
      }
      const saved = editing
        ? await billsApi.update(orgId, id, body, existingQ.data.version)
        : await billsApi.create(orgId, { ...body, submit: submitNow })
      invalidate(['bills', orgId])
      invalidate(['bills-aging', orgId])
      navigate(`/bills/${saved.id}`)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  if (editing && !existingQ.data && !existingQ.error) return <PanelSkeleton panels={2} />
  const msmeWarn = hasMsmeWarning(selectedVendor?.is_msme, billDate, dueDate || preview?.due_date)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{editing ? `Edit ${existingQ.data?.bill_no || 'bill'}` : 'New bill'}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Record a vendor invoice. Tax and TDS are calculated using the tax engine.
          </p>
        </div>
      </div>

      <ErrorBanner error={error || existingQ.error} />

      <form className="panel" onSubmit={(e) => submit(e, true)}>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="b-vendor">Vendor</label>
            <select id="b-vendor" value={vendorId} onChange={(e) => setVendorId(e.target.value)} required disabled={editing}>
              <option value="">Choose vendor…</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.code})</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="b-inv">Vendor invoice no.</label>
            <input id="b-inv" value={vendorInvoiceNo} onChange={(e) => setVendorInvoiceNo(e.target.value)} maxLength={100} />
          </div>
          <div className="field">
            <label htmlFor="b-date">Bill date</label>
            <input id="b-date" type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="b-due">Due date</label>
            <input id="b-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            {msmeWarn && <div className="field-error">MSME vendor: due date is more than 45 days after bill date.</div>}
          </div>
          <div className="field">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={reverseCharge} onChange={(e) => setReverseCharge(e.target.checked)} />
              Reverse charge (GST self-assessed, not paid to vendor)
            </label>
          </div>
          <div className="field" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={tdsEnabled} onChange={(e) => setTdsEnabled(e.target.checked)} />
              Deduct TDS
            </label>
            <select value={tdsSection} onChange={(e) => setTdsSection(e.target.value)} disabled={!tdsEnabled} style={{ flex: 1 }}>
              <option value="">No TDS section</option>
              {TDS_SECTIONS.filter((s) => s.value !== 'SALARY').map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </div>
        {preview?.tds_threshold_hint && <p className="hint">{preview.tds_threshold_hint}</p>}

        <h2 style={{ fontSize: 15, marginTop: 18 }}>Lines</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Kind</th>
                <th>Account / Asset</th>
                <th>Description</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>Tax</th>
                <th>ITC</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx}>
                  <td>
                    <select value={line.line_kind} onChange={(e) => updateLine(idx, 'line_kind', e.target.value)}>
                      <option value="expense">Expense</option>
                      <option value="asset">Fixed asset</option>
                    </select>
                  </td>
                  <td>
                    {line.line_kind === 'expense' ? (
                      <select value={line.ledger_account_id} onChange={(e) => updateLine(idx, 'ledger_account_id', e.target.value)} required>
                        <option value="">Account…</option>
                        {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
                      </select>
                    ) : (
                      <select value={line.asset_id} onChange={(e) => updateLine(idx, 'asset_id', e.target.value)}>
                        <option value="">No asset linked</option>
                        {assetList.map((a) => <option key={a.id} value={a.id}>{a.asset_tag || a.name} · {a.name}</option>)}
                      </select>
                    )}
                  </td>
                  <td>
                    <input value={line.description} onChange={(e) => updateLine(idx, 'description', e.target.value)} required placeholder="Item" />
                    {canSubs && (
                      <select
                        value={line.subscription_id || ''}
                        onChange={(e) => updateLine(idx, 'subscription_id', e.target.value)}
                        style={{ marginTop: 4, fontSize: 12 }}
                        aria-label="Charged to subscription"
                      >
                        <option value="">No subscription</option>
                        {subList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    )}
                  </td>
                  <td><input type="number" step="0.001" min="0.001" style={{ width: 70 }} value={line.quantity} onChange={(e) => updateLine(idx, 'quantity', e.target.value)} /></td>
                  <td><input type="number" step="0.01" min="0" style={{ width: 100 }} value={line.unit_price} onChange={(e) => updateLine(idx, 'unit_price', e.target.value)} required /></td>
                  <td>
                    <select value={line.tax_category_code} onChange={(e) => updateLine(idx, 'tax_category_code', e.target.value)}>
                      {TAX_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </select>
                  </td>
                  <td><input type="checkbox" checked={Boolean(line.itc_claimable)} onChange={(e) => updateLine(idx, 'itc_claimable', e.target.checked)} title="Input tax credit claimable" /></td>
                  <td>
                    {lines.length > 1 && <button type="button" className="btn secondary" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>×</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row-actions" style={{ marginTop: 8 }}>
          <button type="button" className="btn secondary" onClick={() => setLines((prev) => [...prev, emptyLine(Boolean(selectedVendor?.gstin))])}>+ Add line</button>
          <button type="button" className="btn secondary" onClick={refreshPreview}>Preview tax &amp; TDS</button>
        </div>

        {preview && (
          <div className="panel" style={{ marginTop: 12, background: 'var(--surface-alt, #f8fafc)' }}>
            <div className="grid-2">
              <div>Taxable: <span className="mono">{money(preview.taxable_total, 'INR')}</span></div>
              <div>GST ({reverseCharge ? 'RCM' : 'charged'}): <span className="mono">{money(preview.tax_total, 'INR')}</span> (CGST {money(preview.cgst_total, 'INR')} · SGST {money(preview.sgst_total, 'INR')} · IGST {money(preview.igst_total, 'INR')})</div>
              <div>TDS deducted: <span className="mono">{money(preview.tds_amount, 'INR')}</span></div>
              <div><strong>Net payable to vendor: <span className="mono">{money(preview.net_payable, 'INR')}</span></strong></div>
            </div>
          </div>
        )}

        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="b-notes">Notes</label>
          <textarea id="b-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          {!editing && <div className="hint">Save the bill first to attach the vendor&apos;s invoice PDF.</div>}
        </div>

        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={() => navigate('/bills')}>Cancel</button>
          {!editing && (
            <button type="button" className="btn secondary" disabled={saving} onClick={(e) => submit(e, false)}>Save draft</button>
          )}
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>{editing ? 'Save bill' : 'Save & submit'}</button>
        </div>
      </form>
    </div>
  )
}
