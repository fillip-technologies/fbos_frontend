// Pure AMC plan form mapping and validation rules (tested in tests/amc_plans.test.mjs).
import { suggestCode } from '../../shared/utils/codes.js'

export const PERIOD_MONTHS = { month: 1, quarter: 3, year: 12 }
export const PRIORITIES = ['critical', 'high', 'medium', 'low']

export const EMPTY_PLAN_TERMS = (currency = 'INR', coverageType = 'comprehensive') => ({
  coverage_type: coverageType,
  term_months: 12,
  start_rule: { type: 'with_sale', months: null },
  billing_period: 'year',
  bill_timing: 'advance',
  covers: 'devices',
  pricing: { type: 'flat', amount: { amount: 0, currency }, percent: null },
  service_hours: 'business_hours',
  service_levels: [],
  entitlements: [],
  exclusions: [],
  extra_exclusions: [],
  renewal: { reminder_days: 30, uplift_percent: 0, make_quotation: true },
  notes: '',
})

export function emptyPlanForm(currency = 'INR', coverageType = 'comprehensive') {
  return {
    code: '',
    name: '',
    billed_as_offering_id: '',
    terms: EMPTY_PLAN_TERMS(currency, coverageType),
  }
}

export function planToForm(plan) {
  const t = plan.terms || EMPTY_PLAN_TERMS()
  const pricing = t.pricing || { type: 'flat', amount: { amount: 0, currency: 'INR' } }
  return {
    code: plan.code || '',
    name: plan.name || '',
    billed_as_offering_id: plan.billed_as?.id || '',
    terms: {
      coverage_type: t.coverage_type || 'comprehensive',
      term_months: Number(t.term_months ?? 12),
      start_rule: {
        type: t.start_rule?.type || 'with_sale',
        months: t.start_rule?.months ?? 1,
      },
      billing_period: t.billing_period || 'year',
      bill_timing: t.bill_timing || 'advance',
      covers: t.covers || 'devices',
      pricing: {
        type: pricing.type || 'flat',
        amount: {
          amount: Number(pricing.amount?.amount ?? 0),
          currency: pricing.amount?.currency || 'INR',
        },
        percent: pricing.percent != null ? Number(pricing.percent) : 10,
      },
      service_hours: t.service_hours || 'business_hours',
      service_levels: (t.service_levels || []).map((sl) => ({ ...sl })),
      entitlements: (t.entitlements || []).map((ent) => ({
        kind: ent.kind,
        unlimited: ent.quantity == null,
        quantity: ent.quantity ?? 1,
        per: ent.per || 'term',
        has_overage: Boolean(ent.overage_price),
        overage_amount: ent.overage_price ? Number(ent.overage_price.amount) : 0,
        overage_currency: ent.overage_price?.currency || pricing.amount?.currency || 'INR',
      })),
      exclusions: [...(t.exclusions || [])],
      extra_exclusions: [...(t.extra_exclusions || [])],
      renewal: {
        reminder_days: Number(t.renewal?.reminder_days ?? 30),
        uplift_percent: Number(t.renewal?.uplift_percent ?? 0),
        make_quotation: t.renewal?.make_quotation ?? true,
      },
      notes: t.notes || '',
    },
  }
}

export function planToPayload(form, attributes, { isNew = false } = {}) {
  const t = form.terms
  const currency = (t.pricing?.amount?.currency || 'INR').trim().toUpperCase() || 'INR'
  const termMonths = Number(t.term_months)
  const pricing =
    t.pricing.type === 'percent_of_line'
      ? { type: 'percent_of_line', percent: Number(t.pricing.percent ?? 0) }
      : {
          type: t.pricing.type,
          amount: { amount: Number(t.pricing.amount?.amount ?? 0), currency },
        }

  const terms = {
    coverage_type: t.coverage_type,
    term_months: termMonths,
    start_rule:
      t.start_rule.type === 'after_months'
        ? { type: 'after_months', months: Number(t.start_rule.months || 1) }
        : { type: 'with_sale', months: null },
    billing_period: t.billing_period,
    bill_timing: t.bill_timing,
    covers: t.covers,
    pricing,
    service_hours: t.service_hours,
    service_levels: (t.service_levels || []).map((sl) => ({
      priority: sl.priority,
      response_hours: Number(sl.response_hours),
      resolution_hours: Number(sl.resolution_hours),
      on_site: Boolean(sl.on_site),
    })),
    entitlements: (t.entitlements || []).map((ent) => ({
      kind: ent.kind,
      quantity: ent.unlimited ? null : Number(ent.quantity),
      per: ent.per || 'term',
      overage_price:
        !ent.unlimited && ent.has_overage
          ? { amount: Number(ent.overage_amount || 0), currency: (ent.overage_currency || currency).toUpperCase() }
          : null,
    })),
    exclusions: [...(t.exclusions || [])],
    extra_exclusions: (t.extra_exclusions || []).map((s) => String(s || '').trim()).filter(Boolean),
    renewal: {
      reminder_days: Number(t.renewal?.reminder_days ?? 30),
      uplift_percent: Number(t.renewal?.uplift_percent ?? 0),
      make_quotation: Boolean(t.renewal?.make_quotation),
    },
    notes: t.notes?.trim() ? t.notes.trim() : null,
  }

  const body = {
    name: String(form.name || '').trim(),
    billed_as_offering_id: form.billed_as_offering_id,
    terms,
  }
  if (isNew) body.code = String(form.code || '').trim()
  if (attributes && Object.keys(attributes).length > 0) body.attributes = attributes
  return body
}

export function planFormProblems(form, { isNew = false } = {}) {
  const problems = []
  if (isNew && !String(form.code || '').trim()) problems.push('Enter a plan code.')
  if (!String(form.name || '').trim()) problems.push('Enter a plan name.')
  if (!form.billed_as_offering_id) problems.push('Choose the AMC billing item this plan is invoiced as (or create it above).')

  const t = form.terms || {}
  const term = Number(t.term_months)
  const step = PERIOD_MONTHS[t.billing_period] || 1
  if (!Number.isInteger(term) || term < 1 || term > 60) {
    problems.push('Term must be between 1 and 60 months.')
  } else if (term % step !== 0) {
    problems.push(`Term (${term} mo) must be a multiple of the billing period (${t.billing_period}).`)
  }
  if (t.start_rule?.type === 'after_months') {
    const m = Number(t.start_rule.months)
    if (!Number.isInteger(m) || m < 1 || m > 60) problems.push('Delay months must be between 1 and 60.')
  }
  if (t.pricing?.type === 'percent_of_line') {
    const pct = Number(t.pricing.percent)
    if (Number.isNaN(pct) || pct <= 0 || pct > 100) problems.push('Percentage of line value must be between 0 and 100.')
  } else if (Number(t.pricing?.amount?.amount) < 0 || Number.isNaN(Number(t.pricing?.amount?.amount))) {
    problems.push('Price cannot be negative.')
  }
  for (const sl of t.service_levels || []) {
    if (Number(sl.resolution_hours) < Number(sl.response_hours)) {
      problems.push(`Service level (${sl.priority}): resolution hours must be at least response hours.`)
    }
  }
  return problems
}

export const suggestPlanCode = (name, takenCodes = []) => suggestCode(name, takenCodes, { max: 50 })

// --- The AMC billing item ---------------------------------------------------------------------
// A plan is billed under an offering whose product line is AMC: its name, SAC code and tax go on
// the AMC invoices. It is not a product the customer buys; products get AMC through "AMC options".

export const AMC_BILLING_ITEM_NAME = 'Annual Maintenance Contract'

export const emptyBillingItem = (currency = 'INR') => ({
  name: AMC_BILLING_ITEM_NAME,
  code: '',
  vertical_id: '',
  sac_code: '',
  tax_category_code: '',
  currency,
})

export function billingItemProblems(item) {
  const problems = []
  if (!String(item.name || '').trim()) problems.push('Enter a name for the AMC billing item.')
  if (!String(item.code || '').trim()) problems.push('Enter a code for the AMC billing item.')
  if (!item.vertical_id) problems.push('Choose the business line the AMC billing item belongs to.')
  return problems
}

// POST /offerings body. The price on the invoice comes from the plan, so the list price is 0;
// billing every period is set by the AMC itself, so the item is one-time.
export function billingItemBody(item) {
  const body = {
    code: String(item.code || '').trim(),
    name: String(item.name || '').trim(),
    vertical_id: item.vertical_id,
    product_line: 'amc',
    unit: 'unit',
    billing_model: 'one_time',
    fulfilment: 'none',
    list_price: { amount: 0, currency: (item.currency || 'INR').trim().toUpperCase() || 'INR' },
  }
  const sac = String(item.sac_code || '').trim()
  if (sac) body.sac_code = sac
  if (item.tax_category_code) body.tax_category_code = item.tax_category_code
  return body
}

// With exactly one AMC billing item and none chosen yet, use it.
export function defaultBillingItemId(amcOfferings, currentId) {
  if (currentId) return currentId
  return (amcOfferings || []).length === 1 ? amcOfferings[0].id : ''
}
