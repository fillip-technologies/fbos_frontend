// Pure campaign presentation, form payload, and summary helpers (no React, tested in tests/campaigns.test.mjs).

export const CAMPAIGN_PLATFORMS = {
  google: 'Google Ads',
  meta: 'Meta (Facebook / Instagram)',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  other: 'Other',
}

export const CAMPAIGN_OBJECTIVES = {
  leads: 'Lead generation',
  traffic: 'Website traffic',
  sales: 'Sales & conversions',
  awareness: 'Brand awareness',
  engagement: 'Engagement',
  app_promotion: 'App promotion',
}

export const CAMPAIGN_FOR_WHOM = {
  company: 'Our company',
  customer: 'For a customer',
}

// Who pays the ad platform. Our own campaigns are always paid by us.
export const CAMPAIGN_SPEND_PAID_BY = {
  client: 'The customer, on their own ad account',
  agency: 'We pay, and bill it to the customer',
}

export const CAMPAIGN_BUDGET_TYPES = {
  daily: 'Daily',
  monthly: 'Monthly',
  total: 'Total budget',
}

export const CAMPAIGN_STATUS_LABELS = {
  draft: 'Draft',
  pending_approval: 'Waiting for approval',
  live: 'Live',
  paused: 'Paused',
  ended: 'Ended',
}

export const CAMPAIGN_CHECKLIST_OPTIONS = [
  { key: 'daily_spend_check', label: 'Daily spend & pacing check', cadence: 'Repeats daily while live' },
  { key: 'weekly_optimisation', label: 'Weekly campaign optimisation', cadence: 'Repeats weekly while live' },
  { key: 'weekly_client_report', label: 'Weekly client report', cadence: 'Repeats weekly while live' },
  { key: 'monthly_billing', label: 'Monthly campaign billing check', cadence: 'Repeats monthly while live' },
]

export const CHECKLIST_LABEL_BY_KEY = Object.fromEntries(
  CAMPAIGN_CHECKLIST_OPTIONS.map((item) => [item.key, item.label]),
)

export function formatRoas(roas) {
  if (roas == null || !Number.isFinite(Number(roas))) return '—'
  return `${Number(roas).toFixed(2)}x`
}

export function formatMoney(amount, currency = 'INR') {
  if (amount == null || !Number.isFinite(Number(amount))) return '—'
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
    }).format(Number(amount))
  } catch {
    return `${currency || 'INR'} ${Number(amount).toFixed(2)}`
  }
}

export function sortDailyAsc(rows = []) {
  return [...rows].sort((a, b) => String(a.metric_date).localeCompare(String(b.metric_date)))
}

export function campaignNeedsApproval(budgetAmount, limitAmount, approvedBudgetAmount = null) {
  if (limitAmount == null || limitAmount === '') return false
  const budget = Number(budgetAmount || 0)
  const limit = Number(limitAmount)
  if (!Number.isFinite(limit) || budget <= limit) return false
  if (approvedBudgetAmount != null && budget <= Number(approvedBudgetAmount)) return false
  return true
}

export function buildCampaignPayload(form) {
  const payload = {
    name: (form.name || '').trim(),
    platform: form.platform || 'google',
    objective: form.objective || 'leads',
    for_whom: form.client_id ? 'customer' : (form.for_whom || 'company'),
    budget_type: form.budget_type || 'monthly',
    budget_amount: form.budget_amount === '' ? 0 : Number(form.budget_amount),
    currency: ((form.currency || 'INR').trim() || 'INR').toUpperCase(),
    checklist: Array.isArray(form.checklist) ? [...form.checklist] : [],
  }
  payload.spend_paid_by = payload.for_whom === 'customer' ? (form.spend_paid_by || 'client') : 'agency'
  if (form.campaign_no?.trim()) payload.campaign_no = form.campaign_no.trim()
  payload.client_id = form.client_id || null
  payload.project_id = form.project_id || null
  payload.client_service_id = form.client_service_id || null
  payload.ad_account_id = form.ad_account_id?.trim() || null
  payload.start_date = form.start_date || null
  payload.end_date = form.end_date || null
  payload.owner_user_id = form.owner_user_id || null
  payload.team_unit_id = form.team_unit_id || null
  payload.landing_page_url = form.landing_page_url?.trim() || null
  payload.utm_campaign = form.utm_campaign?.trim() || null
  payload.notes = form.notes?.trim() || null
  return payload
}

export function chartSeriesFromDaily(rows = [], maxPoints = 30) {
  const ordered = sortDailyAsc(rows).slice(-maxPoints)
  if (ordered.length === 0) return { points: [], maxSpend: 0, maxLeads: 0 }
  const maxSpend = Math.max(1, ...ordered.map((r) => Number(r.spend || 0)))
  const maxLeads = Math.max(1, ...ordered.map((r) => Number(r.leads_reported || 0)))
  const points = ordered.map((r, idx) => ({
    idx,
    date: r.metric_date,
    spend: Number(r.spend || 0),
    leads: Number(r.leads_reported || 0),
    clicks: Number(r.clicks || 0),
    impressions: Number(r.impressions || 0),
    spendRatio: Number(r.spend || 0) / maxSpend,
    leadsRatio: Number(r.leads_reported || 0) / maxLeads,
  }))
  return { points, maxSpend, maxLeads }
}
