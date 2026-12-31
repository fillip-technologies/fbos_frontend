import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { amcPlansApi, amcSettingsApi } from '@/features/amc/api.js'
import AmcBillingItemForm from '@/features/amc/components/AmcBillingItemForm.jsx'
import {
  PRIORITIES,
  defaultBillingItemId,
  emptyPlanForm,
  planFormProblems,
  planToForm,
  planToPayload,
  suggestPlanCode,
} from '@/features/amc/plans.js'
import {
  COVERS_LABELS,
  SERVICE_HOUR_LABELS,
  pricingRuleSummary,
} from '@/features/amc/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { offeringsApi } from '@/features/sales/api.js'
import CustomFieldsSection from '@/features/custom-fields/components/CustomFieldsSection.jsx'
import useFormFields from '@/features/custom-fields/useFormFields.js'
import { errorMeta } from '@/features/tax/utils.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { friendlyMessage } from '@/shared/api/errors.js'
import { invalidate, useLookup } from '@/shared/api/useQuery.js'
import { checkFields, toAttributes, toFormValues } from '@/shared/utils/customFields.js'
import { followName } from '@/shared/utils/codes.js'

const BILLING_PERIOD_LABELS = { month: 'Monthly', quarter: 'Quarterly', year: 'Yearly' }
const BILL_TIMING_LABELS = { advance: 'In advance', arrears: 'In arrears' }

export default function AmcPlanDetail() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const navigate = useNavigate()
  const location = useLocation()
  // Opened from an offering's AMC options: go back there with the new plan ticked.
  const [searchParams] = useSearchParams()
  const forOfferingId = isNew ? searchParams.get('for_offering') || '' : ''
  const { user } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.amcPlans)
  const canReadSettings = hasAccess(user, ACCESS.amcs)
  const canCreateOfferings = hasAccess(user, ACCESS.manageOfferings)
  const defaultCurrency = activeOrg?.base_currency || 'INR'

  const { data: plan, error: loadError, loading, reload } = useLookup(
    ['amc-plan', orgId, id],
    ({ signal }) => amcPlansApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId && !isNew), live: !canManage },
  )
  const { data: existingPlans } = useLookup(
    ['amc-plans', orgId, ''],
    ({ signal }) => amcPlansApi.listAll(orgId, {}, { signal }),
    { enabled: Boolean(orgId && isNew) },
  )
  const { data: offerings } = useLookup(
    ['offerings', orgId, 'all'],
    ({ signal }) => offeringsApi.listAll(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const { data: settings } = useLookup(
    ['amc-settings', orgId],
    ({ signal }) => amcSettingsApi.get(orgId, { signal }).catch(() => null),
    { enabled: Boolean(orgId && canReadSettings) },
  )

  // A billing item made on this page counts at once, before the offerings list reloads.
  const [madeItem, setMadeItem] = useState(null)
  const amcOfferings = useMemo(() => {
    const rows = (offerings ?? []).filter((o) => o.status === 'active' && o.product_line === 'amc')
    return madeItem && !rows.some((o) => o.id === madeItem.id) ? [...rows, madeItem] : rows
  }, [offerings, madeItem])
  const coverageTypes = settings?.coverage_types ?? [
    { key: 'comprehensive', label: 'Comprehensive (labour and parts)', active: true },
    { key: 'labour_only', label: 'Labour only (parts billed)', active: true },
    { key: 'software_support', label: 'Software support', active: true },
  ]
  const entitlementKinds = settings?.entitlement_kinds ?? [
    { key: 'preventive_visit', label: 'Preventive visit', unit: 'visit', active: true },
    { key: 'breakdown_call', label: 'Breakdown call', unit: 'call', active: true },
  ]
  const exclusionOptions = settings?.exclusions ?? []

  const [form, setForm] = useState(() => emptyPlanForm(defaultCurrency, 'comprehensive'))
  const [customValues, setCustomValues] = useState({})
  const [fieldProblems, setFieldProblems] = useState({})
  const [extraDraft, setExtraDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [savedVersion, setSavedVersion] = useState(location.state?.savedVersion || null)
  const [viewingVersion, setViewingVersion] = useState(null)
  const [versionError, setVersionError] = useState(null)

  const customFields = useFormFields(orgId, 'revenue.amc_plan', { values: customValues })

  useEffect(() => {
    if (isNew) {
      setForm(emptyPlanForm(defaultCurrency, coverageTypes[0]?.key || 'comprehensive'))
      setCustomValues({})
    } else if (plan) {
      setForm(planToForm(plan))
      setCustomValues(toFormValues(customFields, plan.attributes || {}))
    }
  }, [isNew, plan, defaultCurrency, customFields.length])

  // With exactly one AMC billing item, a new plan uses it without asking.
  useEffect(() => {
    if (!isNew) return
    setForm((f) => {
      const id = defaultBillingItemId(amcOfferings, f.billed_as_offering_id)
      return id === f.billed_as_offering_id ? f : { ...f, billed_as_offering_id: id }
    })
  }, [isNew, amcOfferings])

  const noBillingItem = isNew && offerings != null && amcOfferings.length === 0

  function adoptBillingItem(created) {
    setMadeItem(created)
    invalidate(['offerings', orgId])
    setForm((f) => ({ ...f, billed_as_offering_id: created.id }))
  }

  const takenCodes = (existingPlans ?? []).map((p) => p.code)
  const codeFor = (name) => suggestPlanCode(name, takenCodes)

  function setField(key, value) {
    setForm((f) =>
      isNew && key === 'name'
        ? { ...f, name: value, code: followName(f.code, f.name, value, codeFor) }
        : { ...f, [key]: value },
    )
  }

  function setTerm(key, value) {
    setForm((f) => ({ ...f, terms: { ...f.terms, [key]: value } }))
  }

  function addServiceLevel() {
    const used = new Set(form.terms.service_levels.map((sl) => sl.priority))
    const nextPriority = PRIORITIES.find((p) => !used.has(p))
    if (!nextPriority) return
    setTerm('service_levels', [
      ...form.terms.service_levels,
      { priority: nextPriority, response_hours: 4, resolution_hours: 24, on_site: true },
    ])
  }

  function updateServiceLevel(idx, patch) {
    setTerm(
      'service_levels',
      form.terms.service_levels.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    )
  }

  function addEntitlement() {
    const firstKind = entitlementKinds.find((k) => k.active)?.key || entitlementKinds[0]?.key || 'preventive_visit'
    setTerm('entitlements', [
      ...form.terms.entitlements,
      {
        kind: firstKind,
        unlimited: false,
        quantity: 2,
        per: 'term',
        has_overage: false,
        overage_amount: 0,
        overage_currency: form.terms.pricing.amount?.currency || defaultCurrency,
      },
    ])
  }

  function updateEntitlement(idx, patch) {
    setTerm(
      'entitlements',
      form.terms.entitlements.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    )
  }

  function toggleExclusion(key) {
    const set = new Set(form.terms.exclusions)
    if (set.has(key)) set.delete(key)
    else set.add(key)
    setTerm('exclusions', [...set])
  }

  function addExtraExclusion() {
    const text = extraDraft.trim()
    if (!text || form.terms.extra_exclusions.length >= 30) return
    setTerm('extra_exclusions', [...form.terms.extra_exclusions, text])
    setExtraDraft('')
  }

  async function openVersion(versionNo) {
    setVersionError(null)
    try {
      const v = await amcPlansApi.version(orgId, id, versionNo)
      setViewingVersion(v)
    } catch (err) {
      setVersionError(err)
    }
  }

  async function toggleStatus() {
    if (!plan) return
    setSaving(true)
    setSaveError(null)
    try {
      const nextStatus = plan.status === 'active' ? 'retired' : 'active'
      await amcPlansApi.patch(orgId, plan.id, plan.version, { status: nextStatus })
      invalidate(['amc-plan', orgId, id])
      invalidate(['amc-plans', orgId])
      reload()
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  const problems = planFormProblems(form, { isNew })

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canManage) return
    const cfProblems = checkFields(customFields, customValues)
    setFieldProblems(cfProblems)
    if (problems.length > 0 || Object.keys(cfProblems).length > 0) return

    setSaving(true)
    setSaveError(null)
    try {
      const attributes = toAttributes(customFields, customValues)
      const body = planToPayload(form, attributes, { isNew })
      if (isNew) {
        const created = await amcPlansApi.create(orgId, body)
        invalidate(['amc-plans', orgId])
        if (forOfferingId) {
          navigate(`/offerings?amc_for=${encodeURIComponent(forOfferingId)}&amc_plan=${encodeURIComponent(created.id)}`, { replace: true })
        } else {
          navigate(`/amc/plans/${created.id}`, { replace: true, state: { savedVersion: created.current_version } })
        }
      } else {
        const updated = await amcPlansApi.updateTerms(orgId, plan.id, plan.version, body)
        invalidate(['amc-plan', orgId, id])
        invalidate(['amc-plans', orgId])
        setSavedVersion(updated.current_version)
        reload()
      }
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  if (!isNew && loading && !plan) return <PanelSkeleton lines={6} />

  const apiField = saveError?.code === 'AMC_PLAN_TERMS_INVALID' ? errorMeta(saveError)?.field : null
  const disabled = !canManage

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="muted small"><Link to="/amc/plans">AMC plans</Link> / {isNew ? 'New' : plan?.code || 'Plan'}</div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>{isNew ? 'New AMC plan' : plan?.name || 'AMC plan'}</span>
            {!isNew && plan && <StatusBadge status={plan.status} />}
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Standard terms, service levels, entitlements and renewal rules copied onto AMCs sold under this plan.
          </p>
        </div>
        <div className="row-actions">
          {!isNew && canManage && plan && (
            <button type="button" className="btn secondary" onClick={toggleStatus} disabled={saving}>
              {plan.status === 'active' ? 'Retire plan' : 'Reactivate plan'}
            </button>
          )}
          <Link className="btn secondary" to="/amc/plans">Back to plans</Link>
        </div>
      </div>

      <ErrorBanner error={loadError} onRetry={reload} />
      <ErrorBanner error={saveError} />
      {apiField && <div className="alert warn small">{friendlyMessage(saveError)} (field: {apiField})</div>}
      {savedVersion != null && (
        <div className="alert success small">
          Saved as version {savedVersion}; AMCs already sold keep their version.
        </div>
      )}

      <form onSubmit={handleSubmit} className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="plan-name">Plan name *</label>
            <input
              id="plan-name"
              required
              disabled={disabled}
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="e.g. Gold 12-Month Care"
            />
          </div>
          <div className="field">
            <label htmlFor="plan-code">Code *</label>
            <input
              id="plan-code"
              className="mono-input"
              required
              disabled={disabled || !isNew}
              value={form.code}
              onChange={(e) => setField('code', e.target.value.toUpperCase())}
              placeholder="GOLD-CARE"
            />
          </div>
        </div>

        {noBillingItem && (
          <AmcBillingItemForm
            orgId={orgId}
            currency={defaultCurrency}
            takenCodes={(offerings ?? []).map((o) => o.code)}
            canCreate={canCreateOfferings}
            onCreated={adoptBillingItem}
          />
        )}

        <div className="grid-2">
          <div className="field">
            <label htmlFor="plan-offering">Billed as (AMC billing item) *</label>
            <select
              id="plan-offering"
              required
              disabled={disabled}
              value={form.billed_as_offering_id}
              onChange={(e) => setField('billed_as_offering_id', e.target.value)}
            >
              <option value="">{noBillingItem ? '— Create the billing item above —' : '— Choose an AMC billing item —'}</option>
              {amcOfferings.map((o) => (
                <option key={o.id} value={o.id}>{o.name} ({o.code})</option>
              ))}
              {plan?.billed_as && !amcOfferings.some((o) => o.id === plan.billed_as.id) && (
                <option value={plan.billed_as.id}>{plan.billed_as.name} ({plan.billed_as.code})</option>
              )}
            </select>
            <div className="hint">
              The line on AMC invoices: its name, SAC code and tax. These are offerings with product line AMC, not the
              products you sell.
            </div>
          </div>

          <div className="field">
            <label htmlFor="plan-coverage">Coverage type *</label>
            <select
              id="plan-coverage"
              disabled={disabled}
              value={form.terms.coverage_type}
              onChange={(e) => setTerm('coverage_type', e.target.value)}
            >
              {coverageTypes.map((ct) => (
                <option key={ct.key} value={ct.key}>
                  {ct.label}{ct.active === false ? ' (turned off)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-3">
          <div className="field">
            <label htmlFor="plan-term">Term (months)</label>
            <input
              id="plan-term"
              type="number"
              min={1}
              max={60}
              disabled={disabled}
              value={form.terms.term_months}
              onChange={(e) => setTerm('term_months', Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label htmlFor="plan-billing-period">Billing period</label>
            <select
              id="plan-billing-period"
              disabled={disabled}
              value={form.terms.billing_period}
              onChange={(e) => setTerm('billing_period', e.target.value)}
            >
              {Object.entries(BILLING_PERIOD_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>{lbl}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="plan-bill-timing">Bill timing</label>
            <select
              id="plan-bill-timing"
              disabled={disabled}
              value={form.terms.bill_timing}
              onChange={(e) => setTerm('bill_timing', e.target.value)}
            >
              {Object.entries(BILL_TIMING_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>{lbl}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-3">
          <div className="field">
            <label htmlFor="plan-start-rule">Starts</label>
            <select
              id="plan-start-rule"
              disabled={disabled}
              value={form.terms.start_rule.type}
              onChange={(e) => setTerm('start_rule', { ...form.terms.start_rule, type: e.target.value })}
            >
              <option value="with_sale">When the sale contract starts</option>
              <option value="after_months">After warranty / delay months</option>
            </select>
          </div>
          {form.terms.start_rule.type === 'after_months' && (
            <div className="field">
              <label htmlFor="plan-start-months">Delay (months)</label>
              <input
                id="plan-start-months"
                type="number"
                min={1}
                max={60}
                disabled={disabled}
                value={form.terms.start_rule.months ?? 1}
                onChange={(e) => setTerm('start_rule', { ...form.terms.start_rule, months: Number(e.target.value) })}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="plan-covers">Covers</label>
            <select
              id="plan-covers"
              disabled={disabled}
              value={form.terms.covers}
              onChange={(e) => setTerm('covers', e.target.value)}
            >
              {Object.entries(COVERS_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>{lbl}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="plan-hours">Service hours</label>
            <select
              id="plan-hours"
              disabled={disabled}
              value={form.terms.service_hours}
              onChange={(e) => setTerm('service_hours', e.target.value)}
            >
              {Object.entries(SERVICE_HOUR_LABELS).map(([val, lbl]) => (
                <option key={val} value={val}>{lbl}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="subpanel">
          <div className="subpanel-head">
            <div className="subpanel-title">Pricing rule</div>
          </div>
          <div className="grid-3">
            <div className="field">
              <label htmlFor="plan-price-type">How it is priced</label>
              <select
                id="plan-price-type"
                disabled={disabled}
                value={form.terms.pricing.type}
                onChange={(e) => setTerm('pricing', { ...form.terms.pricing, type: e.target.value })}
              >
                <option value="flat">Flat price per term</option>
                <option value="per_item">Per unit on the quotation line</option>
                <option value="percent_of_line">% of quotation line value</option>
              </select>
            </div>
            {form.terms.pricing.type === 'percent_of_line' ? (
              <div className="field">
                <label htmlFor="plan-price-pct">Percent (%)</label>
                <input
                  id="plan-price-pct"
                  type="number"
                  min={0.01}
                  max={100}
                  step="0.01"
                  disabled={disabled}
                  value={form.terms.pricing.percent ?? 10}
                  onChange={(e) => setTerm('pricing', { ...form.terms.pricing, percent: Number(e.target.value) })}
                />
              </div>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="plan-price-amt">Amount</label>
                  <input
                    id="plan-price-amt"
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={disabled}
                    value={form.terms.pricing.amount?.amount ?? 0}
                    onChange={(e) =>
                      setTerm('pricing', {
                        ...form.terms.pricing,
                        amount: { ...form.terms.pricing.amount, amount: Number(e.target.value) },
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="plan-price-cur">Currency</label>
                  <input
                    id="plan-price-cur"
                    className="mono-input"
                    maxLength={3}
                    disabled={disabled}
                    value={form.terms.pricing.amount?.currency || defaultCurrency}
                    onChange={(e) =>
                      setTerm('pricing', {
                        ...form.terms.pricing,
                        amount: { ...form.terms.pricing.amount, currency: e.target.value.toUpperCase() },
                      })
                    }
                  />
                </div>
              </>
            )}
          </div>
        </div>

        <div className="subpanel">
          <div className="subpanel-head">
            <div className="subpanel-title">Service levels (SLA targets)</div>
            {canManage && form.terms.service_levels.length < 4 && (
              <button type="button" className="btn secondary small" onClick={addServiceLevel}>+ Add priority</button>
            )}
          </div>
          {form.terms.service_levels.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No priority SLA overrides; company support defaults apply.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Priority</th>
                  <th>Response (hrs)</th>
                  <th>Resolution (hrs)</th>
                  <th>On-site</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {form.terms.service_levels.map((sl, idx) => (
                  <tr key={idx} style={{ cursor: 'default' }}>
                    <td>
                      <select
                        disabled={disabled}
                        value={sl.priority}
                        onChange={(e) => updateServiceLevel(idx, { priority: e.target.value })}
                      >
                        {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={720}
                        disabled={disabled}
                        value={sl.response_hours}
                        onChange={(e) => updateServiceLevel(idx, { response_hours: Number(e.target.value) })}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={2160}
                        disabled={disabled}
                        value={sl.resolution_hours}
                        onChange={(e) => updateServiceLevel(idx, { resolution_hours: Number(e.target.value) })}
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={Boolean(sl.on_site)}
                        onChange={(e) => updateServiceLevel(idx, { on_site: e.target.checked })}
                      />
                    </td>
                    {canManage && (
                      <td>
                        <button
                          type="button"
                          className="link-btn small"
                          onClick={() => setTerm('service_levels', form.terms.service_levels.filter((_, i) => i !== idx))}
                        >
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="subpanel">
          <div className="subpanel-head">
            <div className="subpanel-title">Included entitlements</div>
            {canManage && (
              <button type="button" className="btn secondary small" onClick={addEntitlement}>+ Add entitlement</button>
            )}
          </div>
          {form.terms.entitlements.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No metered entitlements listed.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Kind</th>
                  <th>Included qty</th>
                  <th>Per</th>
                  <th>Extra use charge</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {form.terms.entitlements.map((ent, idx) => (
                  <tr key={idx} style={{ cursor: 'default' }}>
                    <td>
                      <select
                        disabled={disabled}
                        value={ent.kind}
                        onChange={(e) => updateEntitlement(idx, { kind: e.target.value })}
                      >
                        {entitlementKinds.map((ek) => (
                          <option key={ek.key} value={ek.key}>
                            {ek.label}{ek.unit ? ` (${ek.unit})` : ''}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={Boolean(ent.unlimited)}
                            onChange={(e) => updateEntitlement(idx, { unlimited: e.target.checked })}
                          />
                          <span>Unlimited</span>
                        </label>
                        {!ent.unlimited && (
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            style={{ width: 80 }}
                            disabled={disabled}
                            value={ent.quantity}
                            onChange={(e) => updateEntitlement(idx, { quantity: Number(e.target.value) })}
                          />
                        )}
                      </div>
                    </td>
                    <td>
                      <select
                        disabled={disabled}
                        value={ent.per}
                        onChange={(e) => updateEntitlement(idx, { per: e.target.value })}
                      >
                        <option value="term">Whole term</option>
                        <option value="period">Each billing period</option>
                      </select>
                    </td>
                    <td>
                      {!ent.unlimited ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="checkbox"
                            aria-label={`Charge extra for ${ent.kind}`}
                            disabled={disabled}
                            checked={Boolean(ent.has_overage)}
                            onChange={(e) => updateEntitlement(idx, { has_overage: e.target.checked })}
                          />
                          {ent.has_overage && (
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              style={{ width: 90 }}
                              disabled={disabled}
                              value={ent.overage_amount}
                              onChange={(e) => updateEntitlement(idx, { overage_amount: Number(e.target.value) })}
                            />
                          )}
                        </div>
                      ) : (
                        <span className="muted small">—</span>
                      )}
                    </td>
                    {canManage && (
                      <td>
                        <button
                          type="button"
                          className="link-btn small"
                          onClick={() => setTerm('entitlements', form.terms.entitlements.filter((_, i) => i !== idx))}
                        >
                          Remove
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="subpanel">
          <div className="subpanel-head">
            <div className="subpanel-title">Exclusions</div>
          </div>
          {exclusionOptions.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 12 }}>
              {exclusionOptions.map((ex) => (
                <label key={ex.key} className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={form.terms.exclusions.includes(ex.key)}
                    onChange={() => toggleExclusion(ex.key)}
                  />
                  <span>{ex.label}</span>
                </label>
              ))}
            </div>
          )}
          <div className="field">
            <label>Additional plan-specific exclusions</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                disabled={disabled}
                value={extraDraft}
                onChange={(e) => setExtraDraft(e.target.value)}
                placeholder="e.g. Third-party cabling damage"
              />
              {canManage && (
                <button type="button" className="btn secondary small" onClick={addExtraExclusion}>Add</button>
              )}
            </div>
            {form.terms.extra_exclusions.length > 0 && (
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {form.terms.extra_exclusions.map((item, idx) => (
                  <li key={idx} className="small">
                    <span>{item}</span>{' '}
                    {canManage && (
                      <button
                        type="button"
                        className="link-btn small"
                        onClick={() =>
                          setTerm('extra_exclusions', form.terms.extra_exclusions.filter((_, i) => i !== idx))
                        }
                      >
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="subpanel">
          <div className="subpanel-head">
            <div className="subpanel-title">Renewal defaults</div>
          </div>
          <div className="grid-3">
            <div className="field">
              <label htmlFor="plan-rem-days">Remind before end (days)</label>
              <input
                id="plan-rem-days"
                type="number"
                min={0}
                max={180}
                disabled={disabled}
                value={form.terms.renewal.reminder_days}
                onChange={(e) => setTerm('renewal', { ...form.terms.renewal, reminder_days: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label htmlFor="plan-uplift">Default uplift (%)</label>
              <input
                id="plan-uplift"
                type="number"
                min={0}
                max={100}
                step="0.5"
                disabled={disabled}
                value={form.terms.renewal.uplift_percent}
                onChange={(e) => setTerm('renewal', { ...form.terms.renewal, uplift_percent: Number(e.target.value) })}
              />
            </div>
            <div className="field" style={{ justifyContent: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginTop: 18 }}>
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={Boolean(form.terms.renewal.make_quotation)}
                  onChange={(e) => setTerm('renewal', { ...form.terms.renewal, make_quotation: e.target.checked })}
                />
                <span>Auto-prepare draft renewal quotation</span>
              </label>
            </div>
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="plan-notes">Notes</label>
            <textarea
              id="plan-notes"
              rows={2}
              disabled={disabled}
              value={form.terms.notes}
              onChange={(e) => setTerm('notes', e.target.value)}
            />
          </div>
        </div>

        <CustomFieldsSection
          formCode="revenue.amc_plan"
          fields={customFields}
          values={customValues}
          onChange={setCustomValues}
          errors={fieldProblems}
          idPrefix="plan_cf"
        />

        {problems.length > 0 && (
          <div className="alert warn small">{problems.map((p) => <div key={p}>{p}</div>)}</div>
        )}

        {canManage && (
          <div className="row-actions">
            <button type="submit" className="btn" disabled={saving || problems.length > 0}>
              {saving ? 'Saving…' : isNew ? 'Create AMC plan' : 'Save new version'}
            </button>
          </div>
        )}
      </form>

      {!isNew && plan && (
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="subpanel-head">
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Version history</h2>
            <span className="muted small">Current: v{plan.current_version}</span>
          </div>
          <ErrorBanner error={versionError} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: viewingVersion ? 12 : 0 }}>
            {(plan.versions || []).map((v) => (
              <button
                key={v.version_no}
                type="button"
                className={`btn small ${viewingVersion?.version_no === v.version_no ? '' : 'secondary'}`}
                onClick={() => openVersion(v.version_no)}
              >
                v{v.version_no}
              </button>
            ))}
          </div>
          {viewingVersion && (
            <div className="subpanel" style={{ marginTop: 10 }}>
              <div className="subpanel-head">
                <div className="subpanel-title">Version {viewingVersion.version_no} (read-only)</div>
                <button type="button" className="link-btn small" onClick={() => setViewingVersion(null)}>Close</button>
              </div>
              <div className="grid-3 small">
                <div><strong>Coverage:</strong> {viewingVersion.terms.coverage_type}</div>
                <div><strong>Term:</strong> {viewingVersion.terms.term_months} mo ({viewingVersion.terms.billing_period})</div>
                <div><strong>Pricing:</strong> {pricingRuleSummary(viewingVersion.terms)}</div>
                <div><strong>Service hours:</strong> {SERVICE_HOUR_LABELS[viewingVersion.terms.service_hours] || viewingVersion.terms.service_hours}</div>
                <div><strong>Entitlements:</strong> {(viewingVersion.terms.entitlements || []).length}</div>
                <div><strong>SLAs:</strong> {(viewingVersion.terms.service_levels || []).length}</div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
