// Pure rules and words for "Enrich leads with Apollo" (no React, no `@/` imports so node tests can load it).
import { MOBILE_CREDITS, EMAIL_CREDITS, count, countryName, safeWebUrl } from './rules.js'

export const ENRICH_CREDITS = EMAIL_CREDITS
export const ENRICH_MOBILE_CREDITS = MOBILE_CREDITS
export const ENRICH_MAX_BATCH = 100

// Closed statuses: left out by Part E (qualified, converted, disqualified).
export const CLOSED_LEAD_STATUSES = ['qualified', 'converted', 'disqualified']
export const HANDLED_PHONE_STATUSES = new Set(['pending', 'revealed', 'not_found', 'failed', 'withheld'])

const plural = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`
const spentWords = (n) => (n > 0 ? `${plural(n, 'credit', 'credits')} used.` : 'Nothing was charged.')

// Lead field labels for what Apollo filled in.
const LEAD_FIELD_WORDS = {
  contact_name: 'name',
  contact_email: 'email',
  company_name: 'company',
  contact_phone: 'phone',
}

// Words for every skip reason returned by POST /leads/enrichment-preview.
export const SKIP_REASON_LABELS = {
  not_found: 'No longer exists',
  not_allowed: 'Handled by someone else',
  closed: 'Already qualified, converted or disqualified',
  already_enriched: 'Already enriched',
  needs_details: 'Missing an email, or a name with a company or website',
  country_blocked: 'Its country is blocked in your country rules',
  do_not_contact: 'On the do-not-contact list',
  in_progress: 'An enrichment is already running or waiting to be checked',
}

export const SKIP_REASON_ORDER = [
  'already_enriched',
  'closed',
  'not_allowed',
  'needs_details',
  'country_blocked',
  'do_not_contact',
  'in_progress',
  'not_found',
]

export function skipReasonLabel(reason) {
  return SKIP_REASON_LABELS[reason] || 'Cannot be enriched'
}

// Plain words for why a single email or phone wasn't stored.
const NOT_STORED_REASON_WORDS = {
  country_rule: 'the country rule doesn’t allow it',
  do_not_contact: 'it is on the do-not-contact list',
}

export function notStoredLine(entry) {
  const field = entry?.field === 'phone' ? 'Mobile number' : entry?.field === 'email' ? 'Email' : 'Contact detail'
  const why = NOT_STORED_REASON_WORDS[entry?.reason] || 'of a contact rule'
  return `${field} was not saved because ${why}.`
}

// Who may see and press "Enrich" or "Find mobile" on a lead page:
// - Hidden when prospecting is closed, the user lacks spend permission, cannot edit, or the lead is closed.
// - Disabled while enrichment is loading or failed to load, so we never offer a wrong price.
// - When already enriched (`enrichment.enriched_at`): shows "Find mobile" only if a mobile can still be asked for;
//   otherwise hidden (the "From Apollo" section already records when it was enriched).
export function canEnrichLead({
  lead,
  enrichment = null,
  enrichmentLoading = false,
  enrichmentError = null,
  caps,
  available,
  apolloConfigured,
  canEditDetails,
}) {
  if (!available || !caps?.spend || !canEditDetails) return { show: false, ok: false, mode: null, reason: null }
  if (lead && CLOSED_LEAD_STATUSES.includes(lead.status)) return { show: false, ok: false, mode: null, reason: null }
  if (enrichmentLoading) {
    return { show: true, ok: false, mode: 'enrich', reason: 'Checking whether this lead was already enriched…' }
  }
  if (enrichmentError) {
    return { show: true, ok: false, mode: 'enrich', reason: 'Couldn’t check whether this lead was already enriched. Reload to try again.' }
  }
  if (enrichment?.enriched_at) {
    if (!canAskEnrichMobile({ lead, enrichment, caps })) return { show: false, ok: false, mode: null, reason: null }
    if (!apolloConfigured) return { show: true, ok: false, mode: 'mobile', reason: 'Apollo isn’t set up for this company yet.', needsKey: true }
    return { show: true, ok: true, mode: 'mobile', reason: null }
  }
  if (!apolloConfigured) return { show: true, ok: false, mode: 'enrich', reason: 'Apollo isn’t set up for this company yet.', needsKey: true }
  return { show: true, ok: true, mode: 'enrich', reason: null }
}

// The unticked "Also find a mobile number (up to 9 credits in all)" box shows only for people who may reveal
// mobiles, when the lead has no phone, and when no mobile lookup has already been started/resolved for it.
export function canAskEnrichMobile({ lead, enrichment, caps }) {
  if (!caps?.mobile || !lead) return false
  if (lead.contact_phone) return false
  if (enrichment?.phone_status && HANDLED_PHONE_STATUSES.has(enrichment.phone_status)) return false
  return true
}

// Plain words telling the user what will be looked up for this lead.
export function enrichLookupText(lead) {
  if (!lead) return 'We’ll look up this lead in Apollo.'
  const email = lead.contact_email?.trim()
  if (email) return `We’ll look up ${email} in Apollo.`
  const name = lead.contact_name?.trim()
  const company = lead.company_name?.trim()
  if (name && company) return `We’ll look up ${name} at ${company} in Apollo.`
  if (name) return `We’ll look up ${name} in Apollo.`
  return 'We’ll look up this lead in Apollo.'
}

// Leads list row selection rules.
export function canAssignLeadRow(lead, { canAssign, openStatuses }) {
  if (!canAssign || !lead) return false
  return !lead.owner && openStatuses.includes(lead.status)
}

export function canEnrichLeadRow(lead, { available, canSpend, canAssign, userId }) {
  if (!available || !canSpend || !lead) return false
  if (CLOSED_LEAD_STATUSES.includes(lead.status)) return false
  return !lead.owner || lead.owner.id === userId || Boolean(canAssign)
}

// Why the Assign button in the bulk bar must be disabled for the currently ticked leads, or null when allowed.
export function bulkAssignDisabledReason(selectedLeads, maxAssign = ENRICH_MAX_BATCH) {
  if (!selectedLeads.length) return 'Select at least one lead.'
  if (selectedLeads.length > maxAssign) return `At most ${maxAssign} at a time: untick some.`
  const owned = selectedLeads.filter((l) => Boolean(l?.owner)).length
  if (owned > 0) {
    return `${plural(owned, 'selected lead already has', 'selected leads already have')} an assigned salesperson. Only unclaimed leads can be assigned in bulk.`
  }
  const closed = selectedLeads.filter((l) => CLOSED_LEAD_STATUSES.includes(l?.status)).length
  if (closed > 0) {
    return `${plural(closed, 'selected lead is', 'selected leads are')} closed. Only open unclaimed leads can be assigned in bulk.`
  }
  return null
}

// Whether the "From Apollo" section on the lead page has anything worth showing.
export function hasEnrichmentDetails(enrichment) {
  if (!enrichment || typeof enrichment !== 'object') return false
  return Boolean(
    enrichment.title ||
      enrichment.website ||
      enrichment.industry ||
      enrichment.employee_count != null ||
      enrichment.city ||
      enrichment.region ||
      enrichment.country ||
      enrichment.linkedin_url ||
      enrichment.phone_status ||
      enrichment.enriched_at ||
      enrichment.enriched_by,
  )
}

// Place line from the stored enrichment (city, region, country name).
export function enrichmentPlaceLine(enrichment) {
  if (!enrichment) return ''
  return [enrichment.city, enrichment.region, enrichment.country ? countryName(enrichment.country) : null].filter(Boolean).join(', ')
}

// Safe external link: http and https only, else null (never javascript:, data:, etc.).
export function safeEnrichLink(value) {
  return safeWebUrl(value)
}

// Mobile state message for a lead's enrichment.
export const LEAD_MOBILE_STATE_WORDS = {
  pending: 'Apollo is still looking for the mobile number.',
  not_found: 'Apollo has no mobile number for this person.',
  withheld: 'Apollo found a mobile number, but it was not saved because of the country rule or the do-not-contact list.',
  failed: 'Apollo’s answer didn’t come through. A manager can settle the held credits in Prospecting setup.',
}

// Outcome of a single POST /leads/{id}/enrich or POST /leads/{id}/enrich/poll call, in plain words.
// Returns { tone: 'success' | 'info' | 'warning', text }.
export function enrichOutcome(result) {
  if (!result) return { tone: 'info', text: 'Done.' }
  const spent = Number(result.credits_spent) || 0
  const filled = (result.filled || []).map((f) => LEAD_FIELD_WORDS[f] || f.replace(/_/g, ' '))
  const notStored = Array.isArray(result.not_stored) ? result.not_stored : []
  const phoneStatus = result.phone_status ?? result.enrichment?.phone_status ?? null

  if (result.already_enriched && phoneStatus !== 'pending' && spent === 0 && notStored.length === 0 && filled.length === 0) {
    return { tone: 'info', text: 'This lead was already enriched, so nothing was asked of Apollo and nothing was charged.' }
  }

  const parts = []
  let tone = 'info'

  if (result.found === false) {
    parts.push('Apollo found nothing matching this lead.')
  } else if (filled.length > 0) {
    parts.push(`Filled in: ${filled.join(', ')}.`)
    tone = 'success'
  } else if (result.found === true && notStored.length === 0 && phoneStatus !== 'pending' && phoneStatus !== 'revealed') {
    parts.push('Apollo found this person. Nothing blank on the lead needed filling.')
  }

  for (const item of notStored) {
    parts.push(notStoredLine(item))
    tone = 'warning'
  }

  const phoneNotStored = notStored.some((item) => item?.field === 'phone')
  if (phoneStatus === 'pending') {
    parts.push(`Apollo is looking for the mobile number (${count(ENRICH_MOBILE_CREDITS)} credits held in all while it checks). It may take a few minutes, and this page checks for you.`)
    if (tone === 'info' && !filled.length) tone = 'info'
  } else if (phoneStatus === 'revealed' && !filled.includes('phone')) {
    parts.push('Mobile number revealed.')
    if (tone === 'info') tone = 'success'
  } else if (phoneStatus === 'not_found') {
    parts.push('No mobile number was found.')
  } else if (phoneStatus === 'withheld' && !phoneNotStored) {
    parts.push('Mobile number was not saved because of the country rule or the do-not-contact list.')
    tone = 'warning'
  } else if (phoneStatus === 'failed') {
    parts.push('Apollo’s mobile answer didn’t come through. The credits stay on hold until a manager checks them in Prospecting setup.')
    tone = 'warning'
  }

  if (phoneStatus === 'pending' && spent === 0) {
    // Held credits aren't spent yet; already stated above.
  } else {
    parts.push(spentWords(spent))
  }

  return { tone, text: parts.join(' ') }
}

// Group preview skipped items by reason, in a steady readable order.
export function groupSkippedByReason(skipped) {
  const map = new Map()
  for (const item of Array.isArray(skipped) ? skipped : []) {
    const reason = item?.reason || 'unknown'
    if (!map.has(reason)) map.set(reason, [])
    map.get(reason).push(item.lead_id)
  }
  const rank = (reason) => {
    const i = SKIP_REASON_ORDER.indexOf(reason)
    return i === -1 ? SKIP_REASON_ORDER.length : i
  }
  return [...map.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([reason, leadIds]) => ({
      reason,
      label: skipReasonLabel(reason),
      count: leadIds.length,
      leadIds,
    }))
}

// Plain summary of POST /leads/enrichment-preview.
export function previewSummary(preview, { mobile = false } = {}) {
  const eligible = Array.isArray(preview?.eligible) ? preview.eligible : []
  const skipped = Array.isArray(preview?.skipped) ? preview.skipped : []
  const skippedGroups = groupSkippedByReason(skipped)
  const maxCredits = Number(preview?.max_credits ?? 0)
  const remaining = preview?.remaining == null ? null : Number(preview.remaining)
  const limit = preview?.limit == null ? null : Number(preview.limit)
  const overLimit = remaining != null && maxCredits > remaining

  let blockReason = null
  if (eligible.length === 0) {
    blockReason = 'None of the selected leads can be enriched.'
  } else if (overLimit) {
    blockReason = `This could cost up to ${plural(maxCredits, 'credit', 'credits')}, more than the ${count(remaining)} remaining this month.`
  }

  const rateText = mobile
    ? `Up to ${count(ENRICH_MOBILE_CREDITS)} credits per lead with mobile (1 if no mobile is found, 0 if no person is found).`
    : `${count(ENRICH_CREDITS)} credit per lead found (0 if no person is found).`

  return {
    eligible,
    eligibleCount: eligible.length,
    skippedCount: skipped.length,
    skippedGroups,
    maxCredits,
    remaining,
    limit,
    overLimit,
    canStart: blockReason === null,
    blockReason,
    rateText,
  }
}

// Labels for why a bulk run ended early.
export const STOP_REASON_LABELS = {
  user: 'Stopped after finishing the current lead. No further leads were sent.',
  credit_limit: 'Stopped because this month’s Apollo credit limit was reached.',
  apollo_credits: 'Stopped because your company’s Apollo account has no credits left.',
  auth_failed: 'Stopped because Apollo refused this company’s key or plan.',
  not_configured: 'Stopped because Apollo isn’t set up for this company.',
  forbidden: 'Stopped because you don’t have permission to enrich leads.',
  signed_out: 'Stopped because your session ended. Sign in again.',
  rate_limited: 'Stopped after Apollo kept limiting requests.',
  org_changed: 'Stopped because the active company changed. No request was sent for the other company.',
  closed: 'Stopped because the dialog was closed.',
}
