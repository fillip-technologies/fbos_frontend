import { useState } from 'react'
import { offeringsApi } from '@/features/sales/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { formatMoney } from '@/features/customers/utils.js'
import { friendlyMessage, getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useLookup } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import TaxCategorySelect from '@/features/tax/components/TaxCategorySelect.jsx'
import { useTaxCategories } from '@/features/tax/useTaxConfig.js'
import useVerticals from '@/features/sales/useVerticals.js'
import { journeyApi } from '@/features/journey/api.js'
import { followName, suggestCode } from '@/shared/utils/codes.js'
import { BILLING_MODELS, FULFILMENTS, OFFERING_UNITS, PRODUCT_LINES } from '@/features/sales/utils.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import RecurringWorkEditor from '@/features/sales/components/RecurringWorkEditor.jsx'
import { recurringWorkPayload, rowsFromRecurringWork, rowsProblem } from '@/features/sales/recurringWork.js'

const EMPTY = (currency) => ({
  code: '',
  name: '',
  vertical_id: '',
  sac_code: '',
  tax_category_code: '',
  unit: 'project',
  billing_model: 'one_time',
  fulfilment: 'none',
  default_work_template_code: '',
  product_line: '',
  price: '',
  currency,
})

function OfferingForm({ orgId, verticals, takenCodes = [], defaultCurrency, onCreated, onCancel }) {
  const [form, setForm] = useState(() => EMPTY(defaultCurrency))
  const [workRows, setWorkRows] = useState([])
  const { categories } = useTaxCategories(orgId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  if (error?.code === 'DUPLICATE_CODE') fieldErrors.code = friendlyMessage(error)
  // The code follows the name ("Website design" -> "WEBSITE-DESIGN") until it is typed by hand.
  const codeFor = (name) => suggestCode(name, takenCodes)
  const set = (k, v) =>
    setForm((f) => (k === 'name' ? { ...f, name: v, code: followName(f.code, f.name, v, codeFor) } : { ...f, [k]: v }))
  // Without access to project templates the choice is simply left empty.
  const { data: templates } = useLookup(['project-templates', orgId], ({ signal }) => journeyApi.projectTemplates(orgId, { signal }), { enabled: Boolean(orgId) })

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    const problem = rowsProblem(workRows)
    if (problem) {
      setError({ message: problem })
      return
    }
    setSaving(true)
    const recurringWork = recurringWorkPayload(workRows)
    try {
      await offeringsApi.create(orgId, {
        code: form.code.trim(),
        name: form.name.trim(),
        vertical_id: form.vertical_id,
        ...(form.sac_code.trim() && { sac_code: form.sac_code.trim() }),
        ...(form.tax_category_code && { tax_category_code: form.tax_category_code }),
        unit: form.unit,
        billing_model: form.billing_model,
        fulfilment: form.fulfilment,
        ...(form.fulfilment === 'project' && form.default_work_template_code && { default_work_template_code: form.default_work_template_code }),
        ...(form.product_line && { product_line: form.product_line }),
        list_price: { amount: Number(form.price), currency: form.currency.trim().toUpperCase() },
        ...(recurringWork && { recurring_work: recurringWork }),
      })
      onCreated()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  const field = (k, label, props = {}, hint) => (
    <div className="field">
      <label htmlFor={`off-${k}`}>{label}</label>
      <input id={`off-${k}`} value={form[k]} onChange={(e) => set(k, e.target.value)} {...props} />
      {hint && <div className="hint">{hint}</div>}
      {fieldErrors[k] && <div className="field-error">{fieldErrors[k]}</div>}
    </div>
  )

  return (
    <form className="inline-panel" onSubmit={handleSubmit} style={{ marginTop: 0, marginBottom: 14 }}>
      <h3>New offering</h3>
      {/* Errors for fields shown inline stay there; any other (e.g. recurring work) shows here. */}
      {error && !['name', 'code', 'sac_code', 'tax_category_code'].some((k) => fieldErrors[k]) && <ErrorBanner error={error} />}
      <div className="grid-3">
        {field('name', 'Name *', { required: true, maxLength: 255 })}
        {field('code', 'Code *', { required: true, maxLength: 100, className: 'mono-input' }, 'Filled in from the name and unique. You can change it.')}
        <div className="field">
          <label htmlFor="off-vertical">Business line *</label>
          <select id="off-vertical" required value={form.vertical_id} onChange={(e) => set('vertical_id', e.target.value)}>
            <option value="">— Choose —</option>
            {verticals.map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid-3">
        <div className="field">
          <label htmlFor="off-price">List price *</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              id="off-price"
              type="number"
              required
              min="0"
              step="0.01"
              value={form.price}
              onChange={(e) => set('price', e.target.value)}
            />
            <input
              aria-label="Currency"
              className="mono-input"
              maxLength={3}
              style={{ width: 70 }}
              value={form.currency}
              onChange={(e) => set('currency', e.target.value.toUpperCase())}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="off-unit">Per</label>
          <select id="off-unit" value={form.unit} onChange={(e) => set('unit', e.target.value)}>
            {Object.entries(OFFERING_UNITS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="off-billing">Billing</label>
          <select id="off-billing" value={form.billing_model} onChange={(e) => set('billing_model', e.target.value)}>
            {Object.entries(BILLING_MODELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="off-product-line">Product line</label>
          <select id="off-product-line" value={form.product_line} onChange={(e) => set('product_line', e.target.value)}>
            <option value="">Not said</option>
            {Object.entries(PRODUCT_LINES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="off-fulfilment">Once won, set up</label>
          <select id="off-fulfilment" value={form.fulfilment} onChange={(e) => set('fulfilment', e.target.value)}>
            {Object.entries(FULFILMENTS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        {form.fulfilment === 'project' && (
          <div className="field">
            <label htmlFor="off-template">With which project template</label>
            <select id="off-template" value={form.default_work_template_code} onChange={(e) => set('default_work_template_code', e.target.value)}>
              <option value="">— Choose when the project is made —</option>
              {(templates ?? []).filter((t) => t.status === 'active' && t.published_version_no).map((t) => (
                <option key={t.code} value={t.code}>{t.name}</option>
              ))}
            </select>
            <div className="hint">When this is sold, New project starts with this template already chosen.</div>
          </div>
        )}
      </div>
      <div className="grid-2">
        {field('sac_code', 'SAC code', { maxLength: 20, className: 'mono-input' }, 'GST services code, e.g. 998313. Optional.')}
        <div className="field">
          <label htmlFor="off-category">Default tax (optional)</label>
          <TaxCategorySelect
            id="off-category"
            blankLabel="None: decided when billing"
            categories={categories}
            value={form.tax_category_code}
            onChange={(v) => set('tax_category_code', v)}
          />
          <div className="hint">
            Only a starting point. Each quotation or invoice line can choose its own tax; with none here or there,
            the company default from Billing settings is used.
          </div>
          {fieldErrors.tax_category_code && <div className="field-error">{fieldErrors.tax_category_code}</div>}
        </div>
      </div>
      <RecurringWorkEditor orgId={orgId} rows={workRows} onChange={setWorkRows} disabled={saving} idPrefix="off-rw" />
      <div className="row-actions">
        <button className="btn" type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add offering'}</button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}

// Edit the repeating work of an offering that exists. Rules already made on projects don't change.
function RecurringWorkPanel({ orgId, offering, onSaved, onCancel }) {
  const [rows, setRows] = useState(() => rowsFromRecurringWork(offering.recurring_work))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function save() {
    const problem = rowsProblem(rows)
    if (problem) {
      setError({ message: problem })
      return
    }
    setError(null)
    setSaving(true)
    try {
      await offeringsApi.update(orgId, offering.id, { recurring_work: recurringWorkPayload(rows) })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <div className="inline-panel" style={{ marginTop: 0, marginBottom: 14 }}>
      <h3>Recurring work of “{offering.name}”</h3>
      <ErrorBanner error={error} />
      <RecurringWorkEditor orgId={orgId} rows={rows} onChange={setRows} disabled={saving} idPrefix={`rw-${offering.code}`} />
      <p className="muted small">Projects already made keep the repeating tasks they have.</p>
      <div className="row-actions">
        <button type="button" className="btn" onClick={save} disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </div>
  )
}

// The catalog of what the company sells; quotation lines are picked from it.
export default function Offerings() {
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const { verticals, verticalName } = useVerticals(orgId)
  const canManage = hasAccess(me, ACCESS.manageOfferings)
  const { categories } = useTaxCategories(orgId)
  const { data, error, loading, reload } = useLookup(['offerings', orgId, 'all'], ({ signal }) => offeringsApi.listAll(orgId, { signal }), {
    enabled: Boolean(orgId),
  })
  const offerings = data ?? []
  const pagedOfferings = usePageSlice(offerings)
  const [adding, setAdding] = useState(false)
  const [editingWorkId, setEditingWorkId] = useState(null)
  const editingWork = offerings.find((o) => o.id === editingWorkId)
  const [savingId, setSavingId] = useState(null)
  const [saveError, setSaveError] = useState(null)

  async function setFulfilment(offering, fulfilment) {
    await saveOffering(offering, { fulfilment })
  }

  async function saveOffering(offering, changes) {
    setSaveError(null)
    setSavingId(offering.id)
    try {
      await offeringsApi.update(orgId, offering.id, changes)
      invalidate(['offerings', orgId])
    } catch (err) {
      setSaveError(err)
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Offerings</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            What {activeOrg ? `“${activeOrg.name}”` : 'this company'} sells, with list prices. Quotations are built from
            these; tax is chosen when quoting and billing.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => { setAdding(false); setEditingWorkId(null) }} />
          {canManage && !adding && <button className="btn" onClick={() => setAdding(true)}>+ New offering</button>}
        </div>
      </div>

      <ErrorBanner error={error} onRetry={reload} />
      <ErrorBanner error={saveError} />
      {adding && (
        <OfferingForm
          orgId={orgId}
          verticals={verticals}
          takenCodes={offerings.map((o) => o.code)}
          defaultCurrency={activeOrg?.base_currency || 'INR'}
          onCreated={() => {
            setAdding(false)
            reload()
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {editingWork && (
        <RecurringWorkPanel
          key={editingWork.id}
          orgId={orgId}
          offering={editingWork}
          onSaved={() => {
            setEditingWorkId(null)
            invalidate(['offerings', orgId])
          }}
          onCancel={() => setEditingWorkId(null)}
        />
      )}
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Offering</th>
              <th>Vertical</th>
              <th>List price</th>
              <th>Default tax</th>
              <th>Billing</th>
              <th>Product line</th>
              <th>Once won</th>
              <th>Recurring work</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={9} />
            ) : offerings.length === 0 ? (
              <tr><td colSpan={9} className="center-note">No offerings yet.</td></tr>
            ) : (
              pagedOfferings.rows.map((o) => (
                <tr key={o.id} style={{ cursor: 'default' }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{o.name}</div>
                    <div className="muted small mono">{o.code}</div>
                  </td>
                  <td>{(o.vertical && verticalName(o.vertical.id)) || <span className="muted">—</span>}</td>
                  <td>
                    {formatMoney(o.list_price)} <span className="muted small">/ {OFFERING_UNITS[o.unit] || o.unit}</span>
                  </td>
                  <td>
                    {canManage ? (
                      <TaxCategorySelect
                        aria-label={`Default tax of ${o.name}`}
                        blankLabel="None"
                        categories={categories}
                        value={o.tax_category_code || ''}
                        disabled={savingId === o.id}
                        onChange={(v) => saveOffering(o, { tax_category_code: v || null })}
                      />
                    ) : o.gst_rate != null ? (
                      `${o.gst_rate}%`
                    ) : (
                      <span className="muted">None</span>
                    )}
                    {canManage && !o.tax_category_code && o.gst_rate != null && (
                      <div className="muted small">Older {o.gst_rate}% rate in use</div>
                    )}
                    {o.sac_code && <div className="muted small mono">SAC {o.sac_code}</div>}
                  </td>
                  <td>{BILLING_MODELS[o.billing_model] || o.billing_model}</td>
                  <td>
                    {canManage ? (
                      <select
                        aria-label={`Product line of ${o.name}`}
                        value={o.product_line || ''}
                        disabled={savingId === o.id}
                        onChange={(e) => saveOffering(o, { product_line: e.target.value || null })}
                      >
                        <option value="">Not said</option>
                        {Object.entries(PRODUCT_LINES).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    ) : (
                      PRODUCT_LINES[o.product_line] || '—'
                    )}
                  </td>
                  <td>
                    {canManage ? (
                      <select
                        aria-label={`Once ${o.name} is won, set up`}
                        value={o.fulfilment || 'none'}
                        disabled={savingId === o.id}
                        onChange={(e) => setFulfilment(o, e.target.value)}
                      >
                        {Object.entries(FULFILMENTS).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    ) : (
                      FULFILMENTS[o.fulfilment] || '—'
                    )}
                  </td>
                  <td>
                    {o.recurring_work?.items?.length ? `${o.recurring_work.items.length} repeating` : <span className="muted">None</span>}
                    {canManage && (
                      <div>
                        <button type="button" className="btn secondary small-btn" onClick={() => setEditingWorkId(o.id)}>
                          {o.recurring_work?.items?.length ? 'Edit' : 'Add'}
                        </button>
                      </div>
                    )}
                  </td>
                  <td><StatusBadge status={o.status} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...pagedOfferings.pagerProps} />
    </div>
  )
}
