import { useState } from 'react'
import { amcBillingItemApi } from '@/features/amc/api.js'
import TaxCategorySelect from '@/features/tax/components/TaxCategorySelect.jsx'
import { useTaxCategories } from '@/features/tax/useTaxConfig.js'
import { billingItemBody, billingItemProblems, emptyBillingItem } from '@/features/amc/plans.js'
import { useLookup } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { friendlyMessage, getFieldErrors } from '@/shared/api/errors.js'
import { followName, suggestCode } from '@/shared/utils/codes.js'

// Shown on a new plan when the company has no AMC billing item yet: makes one (an offering with
// product line AMC) without leaving the page, then hands its id back.
export default function AmcBillingItemForm({ orgId, currency, takenCodes = [], canCreate, onCreated }) {
  const { data: verticalRows } = useLookup(
    ['verticals', orgId, 'active'],
    ({ signal }) => amcBillingItemApi.verticals(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const verticals = verticalRows ?? []
  const { categories } = useTaxCategories(orgId)
  const codeFor = (name) => suggestCode(name, takenCodes)
  const [item, setItem] = useState(() => {
    const blank = emptyBillingItem(currency)
    return { ...blank, code: codeFor(blank.name) }
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [tried, setTried] = useState(false)
  const fieldErrors = getFieldErrors(error)
  if (error?.code === 'DUPLICATE_CODE') fieldErrors.code = friendlyMessage(error)

  const set = (key, value) =>
    setItem((it) => (key === 'name' ? { ...it, name: value, code: followName(it.code, it.name, value, codeFor) } : { ...it, [key]: value }))

  const problems = billingItemProblems(item)

  async function create() {
    setTried(true)
    if (problems.length > 0) return
    setSaving(true)
    setError(null)
    try {
      const created = await amcBillingItemApi.create(orgId, billingItemBody(item))
      onCreated(created)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  if (!canCreate) {
    return (
      <div className="alert warn small">
        This company has no AMC billing item yet (an offering with product line AMC). Ask someone who manages
        offerings to add one, then come back.
      </div>
    )
  }

  // Not a <form>: it sits inside the plan's form.
  return (
    <div className="subpanel">
      <div className="subpanel-head">
        <div className="subpanel-title">First, the AMC billing item</div>
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>
        AMC invoices need a line item: its name, SAC code and tax are printed on them. Make it once here; every
        plan can use it. The price still comes from each plan. It is not the product you sell; products get an
        AMC through <strong>AMC options</strong> in Offerings.
      </p>
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <div className="grid-3">
        <div className="field">
          <label htmlFor="bi-name">Name *</label>
          <input id="bi-name" maxLength={255} value={item.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="bi-code">Code *</label>
          <input id="bi-code" className="mono-input" maxLength={100} value={item.code} onChange={(e) => set('code', e.target.value)} />
          {fieldErrors.code && <div className="field-error">{fieldErrors.code}</div>}
        </div>
        <div className="field">
          <label htmlFor="bi-vertical">Business line *</label>
          <select id="bi-vertical" value={item.vertical_id} onChange={(e) => set('vertical_id', e.target.value)}>
            <option value="">— Choose —</option>
            {verticals.map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="bi-sac">SAC code</label>
          <input id="bi-sac" className="mono-input" maxLength={20} value={item.sac_code} onChange={(e) => set('sac_code', e.target.value)} />
          <div className="hint">GST services code for maintenance, e.g. 998713. Optional.</div>
          {fieldErrors.sac_code && <div className="field-error">{fieldErrors.sac_code}</div>}
        </div>
        <div className="field">
          <label htmlFor="bi-tax">Default tax (optional)</label>
          <TaxCategorySelect
            id="bi-tax"
            blankLabel="None: decided when billing"
            categories={categories}
            value={item.tax_category_code}
            onChange={(v) => set('tax_category_code', v)}
          />
          {fieldErrors.tax_category_code && <div className="field-error">{fieldErrors.tax_category_code}</div>}
        </div>
      </div>
      {tried && problems.length > 0 && <div className="alert warn small">{problems.map((p) => <div key={p}>{p}</div>)}</div>}
      <div className="row-actions">
        <button type="button" className="btn" onClick={create} disabled={saving}>
          {saving ? 'Creating…' : 'Create billing item and use it'}
        </button>
      </div>
    </div>
  )
}
