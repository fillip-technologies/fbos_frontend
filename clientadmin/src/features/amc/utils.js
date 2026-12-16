import { formatMoney } from '../customers/utils.js'
// Pure AMC formatting and settings-list helpers (unit-tested in tests/amc_settings.test.mjs).

export const SETTING_KEY_RE = /^[a-z0-9][a-z0-9_]{0,49}$/

export const ENTITLEMENT_UNITS = {
  visit: 'Visit',
  call: 'Call',
  hour: 'Hour',
  amount: 'Amount',
  report: 'Report',
  item: 'Item',
}

export const ENTITLEMENT_COUNTED_BY = {
  manual: 'Entered manually',
  tickets: 'Support tickets',
  visits: 'Inventory preventive visits',
}

export const SERVICE_HOUR_LABELS = {
  business_hours: 'Business hours',
  extended: 'Extended hours',
  '24x7': '24 × 7',
}

export const COVERS_LABELS = {
  devices: 'Devices',
  sites: 'Sites',
  software: 'Software',
  other: 'Other',
}

export const AMC_STATUS_LABELS = {
  pending_signature: 'Pending signature',
  scheduled: 'Scheduled',
  active: 'Active',
  expiring: 'Expiring soon',
  expired: 'Expired',
  renewed: 'Renewed',
  cancelled: 'Cancelled',
}

export function suggestSettingKey(label, existingKeys = []) {
  const base = String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
  if (!base || !/^[a-z0-9]/.test(base)) return ''
  const taken = new Set(existingKeys)
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}_${n}`)) n += 1
  return `${base}_${n}`
}

export function moveListItem(items, index, delta) {
  const nextIndex = index + delta
  if (nextIndex < 0 || nextIndex >= items.length) return items
  const copy = items.slice()
  const [moved] = copy.splice(index, 1)
  copy.splice(nextIndex, 0, moved)
  return copy.map((item, idx) => ({ ...item, sort: idx }))
}

export function normalizeSettingsPayload(listSlug, items) {
  const isEntitlement = listSlug === 'entitlement-kinds'
  return items.map((item, idx) => ({
    key: String(item.key || '').trim(),
    label: String(item.label || '').trim(),
    unit: isEntitlement ? (item.unit || 'visit') : null,
    counted_by: isEntitlement ? (item.counted_by || 'manual') : null,
    active: Boolean(item.active),
    sort: idx,
  }))
}

export function validateSettingsList(listSlug, items) {
  const errors = []
  if (!items.length) return ['Keep at least one item in this list.']
  const seen = new Set()
  items.forEach((item, idx) => {
    const key = String(item.key || '').trim()
    const label = String(item.label || '').trim()
    const rowNum = idx + 1
    if (!SETTING_KEY_RE.test(key)) {
      errors.push(`Row ${rowNum}: key must start with a letter or digit and use only a-z, 0-9 or _.`)
    } else if (seen.has(key)) {
      errors.push(`Row ${rowNum}: duplicate key “${key}”.`)
    } else {
      seen.add(key)
    }
    if (!label || label.length > 120) {
      errors.push(`Row ${rowNum}: label is required (max 120 characters).`)
    }
    if (listSlug === 'entitlement-kinds') {
      if (!item.unit || !ENTITLEMENT_UNITS[item.unit]) errors.push(`Row ${rowNum}: choose a unit.`)
      if (!item.counted_by || !ENTITLEMENT_COUNTED_BY[item.counted_by]) {
        errors.push(`Row ${rowNum}: choose how it is counted.`)
      }
    }
  })
  return errors
}

export function pricingRuleSummary(terms, currency = 'INR') {
  if (!terms?.pricing) return '—'
  const { type, amount, percent } = terms.pricing
  if (type === 'flat') return `${currency} ${Number(amount?.amount ?? 0).toLocaleString('en-IN')} / term`
  if (type === 'per_item') return `${currency} ${Number(amount?.amount ?? 0).toLocaleString('en-IN')} per unit`
  if (type === 'percent_of_line') return `${Number(percent ?? 0)}% of line value`
  return '—'
}

export function offeringAmcSummary(offering) {
  const req = offering?.amc_requirement
  const opts = offering?.amc_options || []
  if (!req || req === 'none' || !opts.length) return ''
  const names = opts.map((o) => `${o.name}${o.is_default ? ' (default)' : ''}`).join(', ')
  return `AMC: ${names} · ${req}`
}

function amcOptionPriceLabel(pricing) {
  if (!pricing) return ''
  if (pricing.type === 'percent_of_line') return pricing.percent != null ? `${Number(pricing.percent)}% of the line` : ''
  if (!pricing.amount) return ''
  const money = formatMoney(pricing.amount)
  return pricing.type === 'per_item' ? `${money} per item` : money
}

// The hint on a quotation line whose offering has AMC options: the choice itself is made at onboarding.
export function quotationAmcHint(offering) {
  const req = offering?.amc_requirement
  const opts = offering?.amc_options || []
  if (!req || req === 'none' || !opts.length) return ''
  const plans = [...opts]
    .sort((a, b) => Number(Boolean(b.is_default)) - Number(Boolean(a.is_default)))
    .map((o) => {
      const price = amcOptionPriceLabel(o.pricing)
      const term = o.term_months ? `${o.term_months} months` : ''
      const detail = [price, term].filter(Boolean).join(' / ')
      return `${o.name}${detail ? ` (${detail})` : ''}`
    })
    .join(', ')
  const label = req === 'required' ? 'AMC required' : 'AMC optional'
  return `${label}: ${plans}. Chosen at onboarding, billed on its own AMC contract.`
}

const PERIOD_MONTHS = { month: 1, quarter: 3, year: 12 }

function findVisitEntitlement(terms, entitlementKinds = []) {
  const ents = terms?.entitlements || []
  const byKey = new Map((entitlementKinds || []).map((k) => [k.key, k.counted_by]))
  const fromSettings = ents.find((e) => byKey.get(e.kind) === 'visits')
  if (fromSettings) return fromSettings
  return (
    ents.find((e) => {
      if (byKey.has(e.kind) && byKey.get(e.kind) !== 'visits') return false
      return e.kind === 'preventive_visit' || e.kind?.includes('visit')
    }) || null
  )
}

export function preventiveVisitsPerTerm(terms, entitlementKinds = []) {
  const visitEnt = findVisitEntitlement(terms, entitlementKinds)
  if (!visitEnt || visitEnt.quantity == null) return 0
  if (visitEnt.per === 'term') return Number(visitEnt.quantity)
  const step = PERIOD_MONTHS[terms?.billing_period] || 12
  const periods = Math.max(1, Math.floor(Number(terms?.term_months || 12) / step))
  return Number(visitEnt.quantity) * periods
}

export function frequencyDaysForAmc(startIso, endIso, terms, entitlementKinds = []) {
  const visits = preventiveVisitsPerTerm(terms, entitlementKinds)
  if (!visits || !startIso || !endIso) return null
  const startMs = Date.parse(`${startIso}T00:00:00Z`)
  const endMs = Date.parse(`${endIso}T00:00:00Z`)
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return null
  const termDays = Math.floor((endMs - startMs) / 86400000) + 1
  return Math.max(1, Math.min(730, Math.floor(termDays / visits)))
}

export function amcPlanIdSet(maintPlans, contractId) {
  if (!contractId) return new Set()
  return new Set((maintPlans || []).filter((p) => p.contract_id === contractId).map((p) => p.id))
}

export function hasSiteMaintenancePlan(maintPlans, contractId, siteId) {
  if (!contractId || !siteId) return false
  return (maintPlans || []).some((p) => p.contract_id === contractId && p.site_id === siteId)
}

export function uncountedCompletedVisits(visits, amcPlanIds, usageEntries) {
  const recordedIds = new Set(
    (usageEntries || []).filter((e) => e.source === 'visit' && e.source_id).map((e) => e.source_id),
  )
  return (visits || []).filter(
    (v) =>
      v.status === 'completed' &&
      v.visit_type === 'preventive' &&
      v.maintenance_plan?.id &&
      amcPlanIds.has(v.maintenance_plan.id) &&
      !recordedIds.has(v.id),
  )
}

export function pickVisitEntitlementKind(terms, entitlementKinds = []) {
  const visitEnt = findVisitEntitlement(terms, entitlementKinds)
  if (visitEnt) return visitEnt.kind
  const ents = terms?.entitlements || []
  return ents[0]?.kind || 'preventive_visit'
}
