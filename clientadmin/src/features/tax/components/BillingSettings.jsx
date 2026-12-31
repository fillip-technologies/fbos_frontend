import { useState } from 'react'
import { Link } from 'react-router-dom'
import { billingSettingsApi, moneyBillingSettingsApi } from '@/features/tax/api.js'
import TaxCategorySelect from '@/features/tax/components/TaxCategorySelect.jsx'
import { useTaxCategories, useTaxEntries } from '@/features/tax/useTaxConfig.js'
import { BILLING_MODES, DEADLINE_MODES } from '@/features/tax/utils.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

const MONEY_FIELDS = [
  'invoice_requires_schedule',
  'credit_note_deadline_mode',
  'collections_on_net',
  'default_payment_terms_days',
  'default_tax_category',
  'deductee_type',
  'subscription_invoice_mode',
  'subscription_reminder_days',
]
const CRM_FIELDS = [
  'billing_mode',
  'quotation_approval_discount_pct',
  'ad_campaign_approval_limit',
  'subscription_renewal_task_days',
  'recurring_fee_drafts',
  'spend_wait_days',
]

const toForm = (money, crm) => ({
  billing_mode: crm.billing_mode,
  invoice_requires_schedule: money.invoice_requires_schedule,
  credit_note_deadline_mode: money.credit_note_deadline_mode,
  collections_on_net: money.collections_on_net,
  default_payment_terms_days: String(money.default_payment_terms_days),
  default_tax_category: money.default_tax_category || '',
  deductee_type: money.deductee_type || '',
  subscription_invoice_mode: money.subscription_invoice_mode || 'draft',
  subscription_reminder_days: String(money.subscription_reminder_days ?? 30),
  quotation_approval_discount_pct: String(crm.quotation_approval_discount_pct ?? 10),
  ad_campaign_approval_limit: crm.ad_campaign_approval_limit == null ? '' : String(crm.ad_campaign_approval_limit),
  subscription_renewal_task_days: String(crm.subscription_renewal_task_days ?? 15),
  recurring_fee_drafts: crm.recurring_fee_drafts ?? true,
  spend_wait_days: String(crm.spend_wait_days ?? 3),
})

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// The company's fiscal year start comes back as MM-DD ("04-01"); shown as "1 April".
function fiscalYearStartText(value) {
  const [month, day] = String(value || '').split('-').map(Number)
  if (!month || !day || !MONTHS[month - 1]) return null
  return `${day} ${MONTHS[month - 1]}`
}

function coerce(key, value) {
  if (key === 'default_payment_terms_days' || key === 'quotation_approval_discount_pct' || key === 'subscription_renewal_task_days' || key === 'subscription_reminder_days' || key === 'spend_wait_days') {
    return Number(value)
  }
  if (key === 'ad_campaign_approval_limit') return value === '' ? null : Number(value)
  if (typeof value === 'string') return value === '' ? null : value
  return value
}

// How the company runs billing. Billing/tax fields live on Finance; CRM approval/renewal fields stay
// on Revenue; each resource keeps its own version (If-Match). Every setting starts at version 0.
export default function BillingSettings({ orgId, canManage }) {
  const {
    data: moneySettings,
    error: moneyError,
    loading: moneyLoading,
    reload: reloadMoney,
    setData: setMoneySettings,
  } = useQuery(
    ['money-billing-settings', orgId],
    ({ signal }) => moneyBillingSettingsApi.get(orgId, { signal }),
    { enabled: Boolean(orgId), live: false }
  )
  const {
    data: crmSettings,
    error: crmError,
    loading: crmLoading,
    reload: reloadCrm,
    setData: setCrmSettings,
  } = useQuery(
    ['billing-settings', orgId],
    ({ signal }) => billingSettingsApi.get(orgId, { signal }),
    { enabled: Boolean(orgId), live: false }
  )
  const { categories } = useTaxCategories(orgId)
  const { entries: regimes } = useTaxEntries(orgId, 'regime')
  const deducteeTypes = [...new Set(regimes.flatMap((regime) => regime.data.deductee_types || []))]
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)

  if (moneyLoading || crmLoading) return <PanelSkeleton />
  if (!moneySettings || !crmSettings) {
    return (
      <ErrorBanner
        error={moneyError || crmError}
        onRetry={() => {
          reloadMoney()
          reloadCrm()
        }}
      />
    )
  }
  const current = form ?? toForm(moneySettings, crmSettings)
  const set = (k, v) => {
    setSaved(false)
    setForm({ ...current, [k]: v })
  }

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const base = toForm(moneySettings, crmSettings)
      const moneyChanges = {}
      const crmChanges = {}
      for (const k of MONEY_FIELDS) {
        if (current[k] !== base[k]) moneyChanges[k] = coerce(k, current[k])
      }
      for (const k of CRM_FIELDS) {
        if (current[k] !== base[k]) crmChanges[k] = coerce(k, current[k])
      }
      const nextForm = { ...current }
      if (Object.keys(moneyChanges).length > 0) {
        const updatedMoney = await moneyBillingSettingsApi.update(orgId, moneySettings, moneyChanges)
        setMoneySettings(updatedMoney)
        for (const k of MONEY_FIELDS) nextForm[k] = toForm(updatedMoney, crmSettings)[k]
      }
      if (Object.keys(crmChanges).length > 0) {
        const updatedCrm = await billingSettingsApi.update(orgId, crmSettings, crmChanges)
        setCrmSettings(updatedCrm)
      }
      invalidate(['invoices', orgId])
      setForm(null)
      setSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const disabled = !canManage || saving
  return (
    <form className="panel" onSubmit={submit}>
      <h2 style={{ fontSize: 17, marginTop: 0 }}>Billing settings</h2>
      <ErrorBanner error={error} />
      {saved && <div className="alert success">Saved.</div>}

      <div className="field">
        <label htmlFor="fs-mode">How contracts are billed</label>
        <select id="fs-mode" disabled={disabled} value={current.billing_mode} onChange={(e) => set('billing_mode', e.target.value)}>
          {Object.entries(BILLING_MODES).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <div className="hint">
          GST is owed on what is invoiced, not on what is paid. Billing in stages keeps the GST you pay close to the money you receive.
        </div>
      </div>
      <label className="inline-check">
        <input type="checkbox" disabled={disabled} checked={current.invoice_requires_schedule} onChange={(e) => set('invoice_requires_schedule', e.target.checked)} />
        A contract with a billing schedule is only invoiced from it
      </label>
      <p className="muted small" style={{ margin: '4px 0 14px' }}>So nothing is billed twice. Invoices without a contract aren’t affected.</p>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="fs-deadline">A credit note after its legal deadline</label>
          <select id="fs-deadline" disabled={disabled} value={current.credit_note_deadline_mode} onChange={(e) => set('credit_note_deadline_mode', e.target.value)}>
            {Object.entries(DEADLINE_MODES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="fs-terms">Days to pay, when an invoice doesn’t say</label>
          <input id="fs-terms" type="number" min="0" max="365" disabled={disabled} value={current.default_payment_terms_days} onChange={(e) => set('default_payment_terms_days', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="fs-disc">Quotations above this discount (%) need approval</label>
          <input id="fs-disc" type="number" min="0" max="100" step="0.5" disabled={disabled} value={current.quotation_approval_discount_pct} onChange={(e) => set('quotation_approval_discount_pct', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="fs-camp-limit">Ad campaigns above this budget need approval</label>
          <input id="fs-camp-limit" type="number" min="0" step="100" placeholder="No limit" disabled={disabled} value={current.ad_campaign_approval_limit} onChange={(e) => set('ad_campaign_approval_limit', e.target.value)} />
          <div className="hint">Blank means no budget approval limit.</div>
        </div>
        <div className="field">
          <label htmlFor="fs-renewal-task">Renewal task for client subscriptions, days before (0 = off)</label>
          <input id="fs-renewal-task" type="number" min="0" max="90" step="1" disabled={disabled} value={current.subscription_renewal_task_days} onChange={(e) => set('subscription_renewal_task_days', e.target.value)} />
          <div className="hint">The customer’s owner gets a task this many days before a subscription renews.</div>
        </div>
        <div className="field">
          <label htmlFor="fs-sub-invoice-mode">Subscription billing day action</label>
          <select id="fs-sub-invoice-mode" disabled={disabled} value={current.subscription_invoice_mode} onChange={(e) => set('subscription_invoice_mode', e.target.value)}>
            <option value="draft">Create draft invoice (recommended)</option>
            <option value="issue">Issue invoice automatically</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="fs-sub-reminder-days">Subscription renewal reminder days (0 = off)</label>
          <input id="fs-sub-reminder-days" type="number" min="0" max="365" step="1" disabled={disabled} value={current.subscription_reminder_days} onChange={(e) => set('subscription_reminder_days', e.target.value)} />
          <div className="hint">Default window for subscription renewal notifications and tasks.</div>
        </div>
      </div>
      <label className="inline-check">
        <input type="checkbox" disabled={disabled} checked={current.collections_on_net} onChange={(e) => set('collections_on_net', e.target.checked)} />
        Collections chase the balance less the TDS the customer is expected to withhold
      </label>
      <p className="muted small" style={{ margin: '4px 0 14px' }}>Customers keep TDS by law, so chasing it only annoys them.</p>
      <label className="inline-check">
        <input type="checkbox" disabled={disabled} checked={current.recurring_fee_drafts} onChange={(e) => set('recurring_fee_drafts', e.target.checked)} />
        Make the draft invoice of an ongoing fee on its billing day
      </label>
      <p className="muted small" style={{ margin: '4px 0 14px' }}>
        Only a draft: someone checks and issues it. Off: the fee just shows as ready to bill.
      </p>
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor="fs-spend-wait">Days to wait for ad spend after a month ends</label>
        <input id="fs-spend-wait" type="number" min="0" max="31" step="1" disabled={disabled} value={current.spend_wait_days} onChange={(e) => set('spend_wait_days', e.target.value)} />
        <div className="hint">A fee worked out from ad spend is drafted this many days after its month, so spend entered late still counts.</div>
      </div>

      <div className="grid-3">
        <div className="field">
          <label htmlFor="fs-category">Default tax category</label>
          <TaxCategorySelect id="fs-category" disabled={disabled} categories={categories} value={current.default_tax_category} onChange={(v) => set('default_tax_category', v)} blankLabel="The tax system’s default" />
          <div className="hint">For lines that name no category or offering.</div>
        </div>
        <div className="field">
          <label htmlFor="fs-deductee">What your company is, for TDS</label>
          <select id="fs-deductee" disabled={disabled} value={current.deductee_type} onChange={(e) => set('deductee_type', e.target.value)}>
            <option value="">Not set (the sections’ default rate)</option>
            {deducteeTypes.map((type) => (
              <option key={type} value={type}>{type}</option>
            ))}
          </select>
          <div className="hint">Some sections deduct at different rates for individuals and companies.</div>
        </div>
        <div className="field">
          <label htmlFor="fs-fy">Fiscal year starts</label>
          <input id="fs-fy" readOnly disabled value={fiscalYearStartText(moneySettings.fiscal_year_start) || 'The tax system’s (1 April for India GST)'} />
          <div className="hint">Set on the <Link to={`/organizations/${orgId}`}>company page</Link>; every invoice series and report follows it.</div>
        </div>
      </div>

      {canManage && (
        <div className="row-actions">
          <button className="btn" type="submit" disabled={saving || !form} aria-busy={saving}>{saving ? 'Saving…' : 'Save settings'}</button>
        </div>
      )}
    </form>
  )
}
