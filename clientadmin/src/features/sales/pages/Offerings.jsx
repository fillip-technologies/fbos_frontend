import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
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
import SearchBox from '@/shared/components/SearchBox.jsx'
import { searchRows } from '@/shared/utils/search.js'
import OfferingTermsFields from '@/features/sales/components/OfferingTermsFields.jsx'
import { termsBody, termsForm, termsLine, termsProblems } from '@/features/sales/sellingTerms.js'
import { errorMeta } from '@/features/tax/utils.js'
import OfferingAmcDialog from '@/features/amc/components/OfferingAmcDialog.jsx'
import { offeringAmcSummary } from '@/features/amc/utils.js'

// "AMC" as a product line means the offering is the maintenance contract itself, the line AMC plans
// are invoiced as; a product sold with an AMC keeps its own line and gets plans in "AMC options".
const PRODUCT_LINE_CHOICES = { ...PRODUCT_LINES, amc: 'AMC (billing item for AMC plans)' }
const AMC_LINE_HINT =
  'Only for the line AMC plans are invoiced as. To sell an AMC with a product, keep the product’s own line and use AMC options in the list.'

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

// An offering's saved values as the form holds them (editing).
const fromOffering = (o) => ({
  code: o.code,
  name: o.name,
  vertical_id: o.vertical?.id || '',
  sac_code: o.sac_code || '',
  tax_category_code: o.tax_category_code || '',
  unit: o.unit,
  billing_model: o.billing_model,
  fulfilment: o.fulfilment || 'none',
  default_work_template_code: o.default_work_template_code || '',
  product_line: o.product_line || '',
  price: String(Number(o.list_price?.amount ?? 0)),
  currency: o.list_price?.currency || 'INR',
})

// Only the fields that changed: setting the tax category, even to the same one, drops an older rate.
function changedOnly(before, after, keys) {
  const out = {}
  for (const key of keys) {
    const value = String(after[key] ?? '').trim()
    if (value !== String(before[key] ?? '').trim()) out[key] = value || null
  }
  return out
}

// New offering, or (with `offering`) changing one: its code, name and business line stay. A change
// applies to quotations made from now on; those already made keep what they copied.
function OfferingForm({ orgId, verticals, takenCodes = [], defaultCurrency, offering = null, onCreated, onCancel }) {
  const [form, setForm] = useState(() => (offering ? fromOffering(offering) : EMPTY(defaultCurrency)))
  const [terms, setTerms] = useState(() => termsForm(offering || {}))
  const recurring = form.billing_model === 'recurring'
  const problems = termsProblems(terms, recurring)
  const { categories } = useTaxCategories(orgId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  if (error?.code === 'DUPLICATE_CODE') fieldErrors.code = friendlyMessage(error)
  if (error?.code === 'OFFERING_TERMS_INVALID' && errorMeta(error)?.field) fieldErrors[errorMeta(error).field] = friendlyMessage(error)
  // The code follows the name ("Website design" -> "WEBSITE-DESIGN") until it is typed by hand.
  const codeFor = (name) => suggestCode(name, takenCodes)
  const set = (k, v) =>
    setForm((f) => (k === 'name' ? { ...f, name: v, code: followName(f.code, f.name, v, codeFor) } : { ...f, [k]: v }))
  // Without access to project templates the choice is simply left empty.
  const { data: templates } = useLookup(['project-templates', orgId], ({ signal }) => journeyApi.projectTemplates(orgId, { signal }), { enabled: Boolean(orgId) })

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const currency = form.currency.trim().toUpperCase()
    const usesTemplate = form.fulfilment === 'project' || recurring
    const selling = {
      unit: form.unit,
      billing_model: form.billing_model,
      fulfilment: form.fulfilment,
      list_price: { amount: Number(form.price), currency },
      ...termsBody(terms, recurring, currency),
    }
    try {
      if (offering) {
        await offeringsApi.update(orgId, offering.id, {
          ...selling,
          default_work_template_code: usesTemplate ? form.default_work_template_code || null : null,
          ...changedOnly(fromOffering(offering), form, ['sac_code', 'tax_category_code', 'product_line']),
        })
      } else {
        const body = {
          code: form.code.trim(),
          name: form.name.trim(),
          vertical_id: form.vertical_id,
          ...(form.sac_code.trim() && { sac_code: form.sac_code.trim() }),
          ...(form.tax_category_code && { tax_category_code: form.tax_category_code }),
          ...(usesTemplate && form.default_work_template_code && { default_work_template_code: form.default_work_template_code }),
          ...(form.product_line && { product_line: form.product_line }),
          ...selling,
        }
        // A new offering leaves out what it doesn't use.
        for (const key of Object.keys(body)) if (body[key] === null) delete body[key]
        await offeringsApi.create(orgId, body)
      }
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
      <h3>{offering ? `Change ${offering.name}` : 'New offering'}</h3>
      {offering && <p className="muted small">Quotations made from now on use these; quotations and contracts already made keep theirs.</p>}
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <div className="grid-3">
        {field('name', 'Name *', { required: true, maxLength: 255, disabled: Boolean(offering) })}
        {field('code', 'Code *', { required: true, maxLength: 100, className: 'mono-input', disabled: Boolean(offering) }, offering ? undefined : 'Filled in from the name and unique. You can change it.')}
        <div className="field">
          <label htmlFor="off-vertical">Business line *</label>
          <select id="off-vertical" required value={form.vertical_id} disabled={Boolean(offering)} onChange={(e) => set('vertical_id', e.target.value)}>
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
            {Object.entries(PRODUCT_LINE_CHOICES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          {form.product_line === 'amc' && <div className="hint">{AMC_LINE_HINT}</div>}
          {fieldErrors.product_line && <div className="field-error">{fieldErrors.product_line}</div>}
        </div>
        <div className="field">
          <label htmlFor="off-fulfilment">Once won, set up</label>
          <select id="off-fulfilment" value={form.fulfilment} onChange={(e) => set('fulfilment', e.target.value)}>
            {Object.entries(FULFILMENTS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        {(form.fulfilment === 'project' || recurring) && (
          <div className="field">
            <label htmlFor="off-template">With which project template</label>
            <select id="off-template" value={form.default_work_template_code} onChange={(e) => set('default_work_template_code', e.target.value)}>
              <option value="">— Choose when the project is made —</option>
              {(templates ?? []).filter((t) => t.status === 'active' && t.published_version_no).map((t) => (
                <option key={t.code} value={t.code}>{t.name}</option>
              ))}
            </select>
            <div className="hint">
              When this is sold, New project starts with this template already chosen.
              {recurring && ' For ongoing work, choose a template of an ongoing kind: its repeating tasks are the monthly work.'}
            </div>
          </div>
        )}
      </div>
      {recurring && (
        <OfferingTermsFields orgId={orgId} terms={terms} setTerms={setTerms} templateCode={form.default_work_template_code} fieldErrors={fieldErrors} />
      )}
      {problems.length > 0 && <div className="alert warn">{problems.map((x) => <div key={x}>{x}</div>)}</div>}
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
      <div className="row-actions">
        <button className="btn" type="submit" disabled={saving || problems.length > 0}>
          {saving ? 'Saving…' : offering ? 'Save changes' : 'Add offering'}
        </button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}

// The catalog of what the company sells; quotation lines are picked from it.
export default function Offerings() {
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const { verticals, verticalName } = useVerticals(orgId)
  const canManage = hasAccess(me, ACCESS.manageOfferings)
  const canManageAmcPlans = hasAccess(me, ACCESS.amcPlans)
  const { categories } = useTaxCategories(orgId)
  const { data, error, loading, reload } = useLookup(['offerings', orgId, 'all'], ({ signal }) => offeringsApi.listAll(orgId, { signal }), {
    enabled: Boolean(orgId),
  })
  const offerings = data ?? []
  const [q, setQ] = useState('')
  const shown = searchRows(offerings, q, (o) => [o.name, o.code, o.vertical ? verticalName(o.vertical.id) : ''])
  const pagedOfferings = usePageSlice(shown)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null) // the offering being changed
  const [amcTarget, setAmcTarget] = useState(null)
  const [amcPreselect, setAmcPreselect] = useState('')
  // Back from New plan (opened from an offering's AMC options): reopen that box with the plan ticked.
  const [searchParams, setSearchParams] = useSearchParams()
  const amcFor = searchParams.get('amc_for')
  useEffect(() => {
    if (!amcFor || !data) return
    const target = data.find((o) => o.id === amcFor)
    if (target && target.product_line !== 'amc') {
      setAmcTarget(target)
      setAmcPreselect(searchParams.get('amc_plan') || '')
    }
    setSearchParams({}, { replace: true })
  }, [amcFor, data, searchParams, setSearchParams])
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
          <OrgSwitcher onChange={() => setAdding(false)} />
          {canManage && !adding && <button className="btn" onClick={() => { setEditing(null); setAdding(true) }}>+ New offering</button>}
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
      {editing && (
        <OfferingForm
          key={editing.id}
          orgId={orgId}
          verticals={verticals}
          offering={editing}
          onCreated={() => {
            setEditing(null)
            invalidate(['offerings', orgId])
          }}
          onCancel={() => setEditing(null)}
        />
      )}
      {amcTarget && (
        <OfferingAmcDialog
          orgId={orgId}
          offering={amcTarget}
          preselectPlanId={amcPreselect}
          onSaved={() => {
            setAmcTarget(null)
            setAmcPreselect('')
            invalidate(['offerings', orgId])
            invalidate(['amc-plans', orgId])
          }}
          onClose={() => {
            setAmcTarget(null)
            setAmcPreselect('')
          }}
        />
      )}
      {offerings.length > 0 && (
        <div className="toolbar">
          <SearchBox value={q} placeholder="Search offering, code or vertical" immediate onChange={setQ} />
        </div>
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
              <th>AMC options</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={9} />
            ) : shown.length === 0 ? (
              <tr><td colSpan={9} className="center-note">{q ? `No offerings match “${q}”.` : 'No offerings yet.'}</td></tr>
            ) : (
              pagedOfferings.rows.map((o) => (
                <tr key={o.id} style={{ cursor: 'default' }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{o.name}</div>
                    <div className="muted small mono">{o.code}</div>
                    {canManage && !editing && (
                      <button type="button" className="link-btn small" onClick={() => { setAdding(false); setEditing(o) }}>Change</button>
                    )}
                  </td>
                  <td>{(o.vertical && verticalName(o.vertical.id)) || <span className="muted">—</span>}</td>
                  <td>
                    {formatMoney(o.list_price)} <span className="muted small">/ {o.billing_model === 'recurring' ? o.billing_period || 'month' : OFFERING_UNITS[o.unit] || o.unit}</span>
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
                  <td>
                    {BILLING_MODELS[o.billing_model] || o.billing_model}
                    {o.billing_model === 'recurring' && <div className="muted small">{termsLine(o)}</div>}
                  </td>
                  <td>
                    {canManage ? (
                      <select
                        aria-label={`Product line of ${o.name}`}
                        value={o.product_line || ''}
                        disabled={savingId === o.id}
                        onChange={(e) => saveOffering(o, { product_line: e.target.value || null })}
                      >
                        <option value="">Not said</option>
                        {Object.entries(PRODUCT_LINE_CHOICES).map(([value, label]) => (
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
                    {o.product_line === 'amc' ? (
                      <div className="muted small" title={AMC_LINE_HINT}>
                        Billing item for <Link to="/amc/plans">AMC plans</Link>
                      </div>
                    ) : (
                      <div>
                        <div className="small">
                          {offeringAmcSummary(o) || <span className="muted">None</span>}
                        </div>
                        {canManageAmcPlans && (
                          <button
                            type="button"
                            className="link-btn small"
                            onClick={() => setAmcTarget(o)}
                          >
                            AMC options
                          </button>
                        )}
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
