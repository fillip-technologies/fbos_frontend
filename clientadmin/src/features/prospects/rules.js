// What the Prospects screens decide, without React so it can be tested (tests/prospects_*.test.mjs):
// who may see and do what, what the filters send, what each answer means in plain words, when to
// poll a mobile, and which outside values may become links.
//
// The API is revenue's /prospects (routes/prospects.py, schemas/prospect.py). Relative imports only:
// node's test runner can't resolve the `@/` alias.
import { prospectCaps } from './access.js'
import { PROSPECT_SOURCES } from './sources.js'

export { PROSPECT_SOURCES, prospectCaps }
export { navItemOpen } from './access.js'

// ---------------------------------------------------------------- words

export const STATUS_LABELS = {
  new: 'New',
  shortlisted: 'Shortlisted',
  rejected: 'Rejected',
  added_as_lead: 'Added as lead',
}
// The badge's shorter words (the badge writes each word with a capital).
export const BADGE_LABELS = { ...STATUS_LABELS, added_as_lead: 'Lead' }
// The colour comes from the status code in the shared badge styles: these are the existing codes that fit.
export const STATUS_TONE = { new: 'new', shortlisted: 'approved', rejected: 'rejected', added_as_lead: 'converted' }

export const RULE_LABELS = {
  email_allowed: 'Email and calls',
  call_only: 'Calls only',
  blocked: 'Blocked',
}
export const RULE_HINTS = {
  email_allowed: 'An email and a mobile number may be revealed, and the person may be added as a lead.',
  call_only: 'Only a mobile number may be revealed. The person may be added as a lead, but not emailed.',
  blocked: 'Nothing may be revealed and the person can’t be added as a lead until a manager reviews this country.',
}

// The countries the search can be limited to (the server's list). Others can still be named by their two-letter code.
export const COUNTRY_CODES = [
  'AE', 'AR', 'AT', 'AU', 'BD', 'BE', 'BR', 'CA', 'CH', 'CL', 'CN', 'CO', 'CZ', 'DE', 'DK', 'EG', 'ES', 'FI', 'FR', 'GB',
  'GR', 'HK', 'ID', 'IE', 'IL', 'IN', 'IT', 'JP', 'KE', 'KR', 'LK', 'MX', 'MY', 'NG', 'NL', 'NO', 'NP', 'NZ', 'PH', 'PK',
  'PL', 'PT', 'QA', 'SA', 'SE', 'SG', 'TH', 'TR', 'US', 'VN', 'ZA',
]

let regionNames = null
function names() {
  if (regionNames === null) {
    try {
      regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
    } catch {
      regionNames = false
    }
  }
  return regionNames
}

// "IN" -> "India"; an empty country is "Unknown"; a code the browser can't name stays as it is.
export function countryName(code) {
  if (!code || String(code).toUpperCase() === 'ZZ') return 'Unknown'
  const upper = String(code).toUpperCase()
  try {
    return names() ? names().of(upper) || upper : upper
  } catch {
    return upper
  }
}

export const count = (n) => Number(n ?? 0).toLocaleString('en-IN')
const plural = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`

// ---------------------------------------------------------------- who may do what

// A prospect somebody handles is worked by them or by a sales manager.
export const canWork = (p, caps) => !p.owner_user_id || p.owner_user_id === caps.userId || caps.assign

export function ruleAllows(rule, channel) {
  if (rule === 'email_allowed') return true
  return rule === 'call_only' && (channel === 'phone' || channel === 'lead')
}

const isApolloPerson = (p) => p.source === 'apollo' && p.kind === 'person'
const phoneHandled = (p) => Boolean(p.contact_phone) || ['revealed', 'not_found', 'pending', 'failed', 'withheld'].includes(p.phone_status)

const shown = (reason, extra = {}) => ({ show: true, ok: false, reason, ...extra })
const allowed = { show: true, ok: true, reason: null }
const hidden = { show: false, ok: false, reason: null }

function countryReason(p, channel) {
  const country = p.country ? countryName(p.country) : 'An unknown country'
  const rule = p.country_rule?.rule
  const what = { email: 'revealing an email', phone: 'revealing a mobile number', lead: 'adding as a lead' }[channel]
  if (!p.country) return `The country is unknown, so ${what} is blocked. Set the country first (a manager can review it).`
  return `${country} is ${rule === 'call_only' ? 'set to calls only' : 'blocked'}, so ${what} isn’t allowed. A manager can review the country.`
}

// Every button of a prospect: { show, ok, reason }. A button the person has no permission for is not shown;
// one the status, the country rule or the do-not-contact list stops is shown disabled with the reason.
export function prospectActions(p, caps, { apolloConfigured = true } = {}) {
  const asLead = p.status === 'added_as_lead'
  const mine = canWork(p, caps)
  const workNote = 'Someone else handles this prospect. Only they, or a sales manager, can change it.'
  const open = caps.write ? (mine ? allowed : shown(workNote)) : hidden
  const notLead = (action) => (asLead ? shown('It is already a lead.') : action)
  const do_not_contact = Boolean(p.do_not_contact)

  const reveal = (channel, needed) => {
    if (!needed || !isApolloPerson(p)) return hidden
    if (channel === 'email' && p.email_revealed_at) return hidden
    if (channel === 'phone' && phoneHandled(p)) return hidden
    if (!apolloConfigured) return shown('Apollo isn’t set up for this company yet, so contacts can’t be revealed.', { needsKey: true })
    if (p.status === 'rejected') return shown('This prospect was rejected. Shortlist it again to reveal a contact.')
    if (do_not_contact) return shown('This person, phone number or website is on the do-not-contact list.')
    if (!ruleAllows(p.country_rule?.rule, channel)) return shown(countryReason(p, channel))
    return allowed
  }

  let addAsLead = hidden
  if (caps.write && caps.writeLeads) {
    if (asLead) addAsLead = shown('It is already a lead.')
    else if (!mine) addAsLead = shown(workNote)
    else if (p.status === 'rejected') addAsLead = shown('This prospect was rejected. Shortlist it again to add it as a lead.')
    else if (do_not_contact) addAsLead = shown('This person, phone number or website is on the do-not-contact list.')
    else if (!ruleAllows(p.country_rule?.rule, 'lead')) addAsLead = shown(countryReason(p, 'lead'))
    else addAsLead = allowed
  }

  const unowned = !p.owner_user_id
  return {
    edit: notLead(open),
    shortlist: notLead(p.status === 'shortlisted' ? hidden : open),
    reject: notLead(p.status === 'rejected' ? hidden : open),
    // Take it when nobody handles it.
    take: caps.write && unowned && !asLead ? allowed : hidden,
    // Give it to someone (sales managers), or free it again (the person handling it, or a manager).
    give: caps.write && caps.assign && !asLead ? allowed : hidden,
    free: caps.write && !unowned && !asLead && mine ? allowed : hidden,
    addAsLead,
    revealEmail: reveal('email', caps.spend),
    revealMobile: reveal('phone', caps.mobile),
  }
}

// Whether a row of the list can be ticked for a bulk shortlist or reject.
export const bulkSelectable = (p, caps) => caps.write && p.status !== 'added_as_lead' && canWork(p, caps)

// ---------------------------------------------------------------- the list's filters

export const PAGE_SIZES = [25, 50, 100]
export const NO_FILTERS = { q: '', status: '', source: '', country: '', owner: '', contact: '' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The filters, page and page size from the address (anything not recognised is dropped).
export function filtersFromSearch(search) {
  const params = search instanceof URLSearchParams ? search : new URLSearchParams(search || '')
  const get = (key) => (params.get(key) || '').trim()
  const country = get('country')
  const page = Number.parseInt(get('page'), 10)
  const size = Number.parseInt(get('size'), 10)
  return {
    filters: {
      q: get('q'),
      status: STATUS_LABELS[get('status')] ? get('status') : '',
      source: PROSPECT_SOURCES[get('source')] ? get('source') : '',
      country: /^unknown$/i.test(country) ? 'unknown' : /^[a-z]{2}$/i.test(country) ? country.toUpperCase() : '',
      owner: UUID.test(get('owner')) ? get('owner') : '',
      contact: ['yes', 'no'].includes(get('contact')) ? get('contact') : '',
    },
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    size: PAGE_SIZES.includes(size) ? size : PAGE_SIZES[0],
  }
}

// The address for the filters: only what is set, so the plain list has a plain address.
export function filtersToSearch(filters, page = 1, size = PAGE_SIZES[0]) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
  if (page > 1) params.set('page', String(page))
  if (size !== PAGE_SIZES[0]) params.set('size', String(size))
  return params
}

export const hasFilters = (filters) => Object.values(filters).some(Boolean)

// What GET /prospects takes. A search needs 2 characters; "has contact" is sent as true or false.
export function listParams(filters, page, size) {
  const params = { page, limit: size }
  if (filters.q && filters.q.length >= 2) params.q = filters.q
  if (filters.status) params.status = filters.status
  if (filters.source) params.source = filters.source
  if (filters.country) params.country = filters.country === 'unknown' ? 'unknown' : filters.country
  if (filters.owner) params.owner_user_id = filters.owner
  if (filters.contact) params.has_contact = filters.contact === 'yes' ? 'true' : 'false'
  return params
}

// ---------------------------------------------------------------- bulk shortlist and reject

const REFUSAL_WORDS = {
  not_found: 'it no longer exists',
  already_a_lead: 'it is already a lead',
  handled_by_someone_else: 'someone else handles it',
}
export const refusalWords = (reason) => REFUSAL_WORDS[reason] || 'it can’t be changed'

// 409 PROSPECTS_NOT_UPDATABLE: [{ id, name, why }] for each prospect that stopped the change. `rows` are the
// prospects the page holds, to name them.
export function bulkFailures(err, rows = []) {
  if (err?.code !== 'PROSPECTS_NOT_UPDATABLE') return []
  const refused = errorMeta(err).prospects
  if (!Array.isArray(refused)) return []
  return refused.map((r) => {
    const row = rows.find((p) => p.id === r.id)
    return { id: r.id, name: row ? prospectTitle(row) : 'A prospect that is no longer in this list', why: refusalWords(r.reason) }
  })
}

// ---------------------------------------------------------------- reading a prospect

export function prospectTitle(p) {
  return p.company_name || p.contact_name || p.domain || 'Unnamed prospect'
}

// The place as one line: city, region, country.
export function placeLine(p) {
  return [p.city, p.region, p.country ? countryName(p.country) : null].filter(Boolean).join(', ')
}

// The backend sends times without a zone; they are UTC. A Date for showing and for ages.
export function utcDate(value) {
  if (!value) return null
  const text = String(value)
  const d = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/.test(text) ? text : `${text}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

// ---------------------------------------------------------------- links from outside values

// A website a record holds, as a link target: http or https only, else null. A bare "acme.com" is read as https.
export function safeWebUrl(value) {
  const text = String(value ?? '').trim()
  if (!text || /\s/.test(text)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(text) ? `https://${text}` : null
  if (!withScheme) return null
  try {
    const url = new URL(withScheme)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

const MAIL = /^[^\s@?&#<>"'%]+@[^\s@?&#<>"'%]+\.[^\s@?&#<>"'%]+$/
export const mailHref = (email) => (MAIL.test(String(email ?? '').trim()) ? `mailto:${String(email).trim()}` : null)

export function telHref(phone) {
  const text = String(phone ?? '').trim()
  const digits = text.replace(/\D/g, '')
  if (!/^\+?[\d\s().-]+$/.test(text) || digits.length < 7 || digits.length > 15) return null
  return `tel:${text.startsWith('+') ? '+' : ''}${digits}`
}

// ---------------------------------------------------------------- credits and reveals

export const EMAIL_CREDITS = 1
export const MOBILE_CREDITS = 9

// "A reveal costs…" and what is left, for the question asked before spending. `usage` is GET /credit-usage (or null
// when the person may not read it).
export function creditQuestion(kind, usage) {
  const cost =
    kind === 'mobile'
      ? 'A mobile number costs up to 9 credits: 9 are held now, and you are charged 9 only if a number is found (1 if Apollo only knows the person).'
      : kind === 'find'
        ? 'Finding a contact costs 1 credit.'
        : kind === 'company'
          ? 'Searching Apollo for the company by name costs 1 credit for each page of companies shown.'
          : 'Revealing an email costs 1 credit.'
  const needed = kind === 'mobile' ? MOBILE_CREDITS : EMAIL_CREDITS
  if (!usage) return { text: cost, canAfford: true, needed }
  const left = `${count(usage.remaining)} of ${count(usage.limit)} credits remain this month${usage.held ? ` (${count(usage.held)} on hold)` : ''}.`
  return { text: `${cost} ${left}`, canAfford: usage.remaining >= needed, needed }
}

const spentWords = (n) => (n > 0 ? `${plural(n, 'credit', 'credits')} used.` : 'Nothing was charged.')

// What a reveal answer means. `{ tone: 'success' | 'info' | 'warning', text }`.
export function revealOutcome(kind, result) {
  const p = result.prospect || {}
  const country = countryName(p.country)
  const notes = []
  if (result.country_changed) {
    notes.push(`Apollo showed a different country, so it is now ${country} (${RULE_LABELS[p.country_rule?.rule] || 'blocked'}).`)
  }
  const note = notes.length ? ` ${notes.join(' ')}` : ''
  const withheld =
    result.withheld_reason === 'country_rule'
      ? `Apollo found it, but it was not saved: ${p.country ? country : 'this person’s country'} doesn’t allow ${kind === 'email' ? 'email' : 'it'}.`
      : result.withheld_reason === 'do_not_contact'
        ? 'Apollo found it, but it was not saved: it is on the do-not-contact list.'
        : null

  if (result.already_revealed && kind === 'email') return { tone: 'info', text: 'This was revealed before, so nothing was asked of Apollo and nothing was charged.' }
  if (kind === 'email') {
    if (withheld) return { tone: 'warning', text: `${withheld} ${spentWords(result.credits_spent)}${note}` }
    if (!p.contact_email) {
      return result.credits_spent > 0
        ? { tone: 'warning', text: `Apollo knows this person but has no email for them. ${spentWords(result.credits_spent)}${note}` }
        : { tone: 'info', text: `Apollo has no email for this person. Nothing was charged.${note}` }
    }
    return { tone: 'success', text: `Email revealed. ${spentWords(result.credits_spent)}${note}` }
  }

  const status = result.phone_status || p.phone_status
  if (result.already_revealed && status !== 'pending') return { tone: 'info', text: `A mobile reveal was already done for this person, so nothing was charged.` }
  if (status === 'pending') {
    return {
      tone: 'info',
      text: `Apollo is looking for the number. It can take a few minutes, and this page checks for you. ${count(MOBILE_CREDITS)} credits are on hold meanwhile.${note}`,
    }
  }
  if (status === 'revealed') return { tone: 'success', text: `Mobile revealed. ${spentWords(result.credits_spent)}${note}` }
  if (status === 'withheld' || withheld) return { tone: 'warning', text: `${withheld || 'Apollo found a number, but it was not saved.'} ${spentWords(result.credits_spent)}${note}` }
  if (status === 'not_found') return { tone: 'info', text: `Apollo has no mobile number for this person. ${spentWords(result.credits_spent)}${note}` }
  if (status === 'failed') {
    return {
      tone: 'warning',
      text: 'Apollo’s answer didn’t come through. The credits stay on hold until a manager checks whether Apollo charged them (Prospecting setup, credits).',
    }
  }
  return { tone: 'info', text: 'Done.' }
}

// How a mobile that was started earlier reads when the page opens.
export function mobileState(p) {
  if (p.contact_phone || p.phone_status === 'revealed') return 'revealed'
  return p.phone_status || null
}

export const MOBILE_STATE_WORDS = {
  pending: 'Apollo is still looking for the number.',
  not_found: 'Apollo has no mobile number for this person.',
  withheld: 'Apollo found a number, but it was not saved because of the country rule or the do-not-contact list.',
  failed: 'Apollo’s answer didn’t come through. A manager can settle the held credits in the Prospecting setup.',
}

// ---------------------------------------------------------------- polling a mobile

export const POLL_MAX_ATTEMPTS = 12
const POLL_DEFAULT_MS = 8_000
const POLL_MIN_MS = 3_000
const POLL_MAX_MS = 60_000

export function pollDelayMs(retryAfterSeconds) {
  const seconds = Number(retryAfterSeconds)
  if (!Number.isFinite(seconds) || seconds <= 0) return POLL_DEFAULT_MS
  return Math.min(POLL_MAX_MS, Math.max(POLL_MIN_MS, Math.round(seconds * 1000)))
}

// After a reveal or a poll answered: poll again (after how long), or stop (finished, or tried often enough).
export function pollPlan(phoneStatus, retryAfterSeconds, attemptsMade) {
  if (phoneStatus !== 'pending') return { wait: false, gaveUp: false }
  if (attemptsMade >= POLL_MAX_ATTEMPTS) return { wait: false, gaveUp: true }
  return { wait: true, gaveUp: false, delayMs: pollDelayMs(retryAfterSeconds) }
}

// ---------------------------------------------------------------- errors in words

export function errorMeta(err) {
  const meta = err?.details?.detail?.meta ?? err?.details?.meta
  return meta && typeof meta === 'object' ? meta : {}
}

function wait(seconds) {
  const n = Math.max(1, Math.round(Number(seconds)))
  if (!Number.isFinite(n)) return 'a minute'
  return n >= 90 ? `about ${Math.round(n / 60)} minutes` : n >= 60 ? 'about a minute' : `${n} seconds`
}

const WORDS = {
  PROSPECTING_NOT_AVAILABLE: 'Prospecting isn’t open to this company.',
  PROSPECT_NOT_FOUND: 'This prospect no longer exists.',
  PROSPECT_NOT_OWNER: 'Someone else handles this prospect. Only they, or a sales manager, can do this.',
  PROSPECT_ASSIGNEE_NOT_ALLOWED: 'That person can’t take prospects: they must be active and allowed to work prospects.',
  PROSPECT_MATCHES_FOUND: 'Existing leads or customers look like this prospect. Check them, then confirm to add it anyway.',
  PROSPECT_NOT_REVEALABLE: 'Contact details can be revealed only for people found through Apollo.',
  PROSPECT_REJECTED: 'This prospect was rejected, so no contact will be revealed for it. Shortlist it again first.',
  REVEAL_IN_PROGRESS: 'A reveal for this person is already running, or an earlier one ended without an answer and may have been charged. Nothing more was charged.',
  REVEAL_STILL_PENDING: 'Apollo is still working on this mobile number. Check it again instead.',
  DO_NOT_CONTACT: 'This person, phone number or website is on the do-not-contact list.',
  INVALID_COUNTRY: 'A country is two letters, like IN or GB.',
  RUN_ALREADY_RUNNING: 'A run for this source and country is already going. Wait for it to finish.',
  SOURCE_NOT_CONFIGURED: 'This source’s key isn’t added yet, so it can’t run. Add it in Prospecting setup, or ask someone who manages prospecting.',
  PROSPECT_HAS_NO_WEBSITE: 'This prospect has no website to check. Add one by editing it.',
  PROSPECT_NEEDS_DOMAIN: 'This company has no website yet. Type one, or search Apollo for the company by name.',
  PARENT_PROSPECT_INVALID: 'People can only be linked to a company or website prospect.',
  COUNTRY_NOT_SUPPORTED: 'Searching in that country isn’t supported yet.',
  FREE_MAIL_DOMAIN: 'That is a free mail address, like gmail.com: listing it would block everyone who uses it. List the person’s own email address instead.',
  PROSPECT_SEARCH_NOT_FOUND: 'This saved search no longer exists.',
  DO_NOT_CONTACT_ENTRY_NOT_FOUND: 'This entry was already removed.',
  APOLLO_NOT_CONFIGURED: 'Apollo isn’t set up for this company yet. Add its key in Prospecting setup, or ask someone who manages prospecting.',
  APOLLO_AUTH_FAILED: 'Apollo did not accept the company’s key or plan for that request. Nothing was charged.',
  APOLLO_OUT_OF_CREDITS: 'The company’s Apollo account has no credits left. Nothing was charged.',
  APOLLO_REJECTED_REQUEST: 'Apollo did not accept these search details. Change them and try again.',
  FIND_CONTACT_NEEDS_DETAILS: 'Add the contact’s name and the company (or its website) to this lead first.',
  FIND_CONTACT_NOTHING_TO_FILL: 'This lead already has an email, so nothing was searched or charged.',
  CREDIT_USE_NOT_FOUND: 'That credit use no longer exists.',
  CREDIT_USE_NOT_OPEN: 'That credit use is already settled.',
  CREDIT_USE_TOO_RECENT: 'That reveal started a moment ago and may still be running. Try again in a few minutes.',
}

// Prospect-specific words for an error, or null to fall back to the usual wording.
export function prospectErrorMessage(err) {
  const code = err?.code
  const meta = errorMeta(err)
  switch (code) {
    case 'COUNTRY_BLOCKED': {
      const country = meta.country ? countryName(meta.country) : 'An unknown country'
      return `${country} isn’t cleared for this (${RULE_LABELS[meta.rule] || 'blocked'}). A manager can review the country in the Prospecting setup. Nothing was charged.`
    }
    case 'CREDIT_LIMIT_REACHED':
      return `This month’s Apollo credit limit would be exceeded: ${count(meta.used)} of ${count(meta.limit)} used or on hold, and ${count(meta.needed)} needed. Nothing was charged.`
    case 'APOLLO_RATE_LIMITED':
      return `Apollo is limiting requests right now. Try again in ${wait(meta.retry_after_seconds ?? 60)}. Nothing was charged.`
    case 'APOLLO_TIMEOUT':
    case 'APOLLO_UNAVAILABLE':
    case 'APOLLO_UNEXPECTED_RESPONSE':
      return `${code === 'APOLLO_TIMEOUT' ? 'Apollo did not answer in time.' : 'Apollo could not be reached right now.'}${
        meta.charge_unknown ? ' Whether credits were used is not known yet, so they stay on hold until a manager checks.' : ' Nothing was charged.'
      }`
    case 'CONFLICTING_LOCATION':
      return `“${meta.location || 'That place'}” is in a different country than the one searched. Change the country, or the place.`
    case 'PROSPECTS_NOT_UPDATABLE':
      return 'Some of the selected prospects can’t be changed, so none were. They are listed below.'
    default:
      return WORDS[code] || null
  }
}

// The words for a failed paid call: the specific ones, or (when there was no clear answer) that the cost is not known.
export function paidErrorMessage(err) {
  return (
    prospectErrorMessage(err) ||
    (paidOutcomeUnknown(err) ? 'We didn’t get a clear answer, so we can’t tell whether credits were used. They stay on hold until a manager checks.' : null)
  )
}

// Server answers (5xx) that say for certain nothing was charged: Apollo is not set up, refused our key, or has no
// credits. The other Apollo errors say it themselves with `charge_unknown: false`.
const NOTHING_CHARGED_5XX = new Set(['APOLLO_NOT_CONFIGURED', 'APOLLO_AUTH_FAILED', 'APOLLO_OUT_OF_CREDITS'])
const APOLLO_REPORTS_CHARGE = new Set(['APOLLO_TIMEOUT', 'APOLLO_UNAVAILABLE', 'APOLLO_UNEXPECTED_RESPONSE'])

// A paid call ended without a clear answer, so it may have been charged and must not be pressed again from here.
// Unknown when: the server says so (`charge_unknown`); the connection failed; the answer has no backend code (a
// gateway 502/503/504, an HTML page, a body that broke off while reading); or it is a 5xx whose code is not one
// that says nothing was charged. A refusal (4xx with a code) or a known "nothing was charged" error is not unknown.
export function paidOutcomeUnknown(err) {
  if (!err) return false
  const meta = errorMeta(err)
  if (meta.charge_unknown === true) return true
  const code = err.code
  if (code === 'NETWORK_ERROR' || typeof code !== 'string' || code === '') return true
  if (APOLLO_REPORTS_CHARGE.has(code)) return meta.charge_unknown !== false
  const status = Number(err.status) || 0
  if (status >= 500) return !NOTHING_CHARGED_5XX.has(code)
  return false
}

// ---------------------------------------------------------------- Apollo people search

export const SENIORITIES = [
  ['owner', 'Owner'], ['founder', 'Founder'], ['c_suite', 'C-suite'], ['partner', 'Partner'], ['vp', 'VP'],
  ['head', 'Head'], ['director', 'Director'], ['manager', 'Manager'], ['senior', 'Senior'], ['entry', 'Entry level'], ['intern', 'Intern'],
]
export const SIZE_RANGES = [
  ['1,10', '1–10'], ['11,20', '11–20'], ['21,50', '21–50'], ['51,100', '51–100'], ['101,200', '101–200'],
  ['201,500', '201–500'], ['501,1000', '501–1,000'], ['1001,2000', '1,001–2,000'], ['2001,5000', '2,001–5,000'], ['5001,10000', '5,001–10,000'],
]
export const EMPTY_SEARCH = { country: '', cities: '', titles: '', seniorities: [], sizes: [], websites: '', keywords: '' }
export const SEARCH_PAGE_SIZE = 25

// A typed list (commas or new lines) as clean entries, no repeats.
export function splitList(text, max = 50) {
  const seen = new Set()
  const out = []
  for (const part of String(text ?? '').split(/[\n,;]+/)) {
    const entry = part.trim()
    const key = entry.toLowerCase()
    if (entry && !seen.has(key)) {
      seen.add(key)
      out.push(entry)
    }
  }
  return out.slice(0, max)
}

// "https://www.Acme.com/about" -> "acme.com"
export function domainOf(text) {
  const bare = String(text ?? '').trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split(/[/?#]/)[0].replace(/^www\./, '').replace(/:\d+$/, '')
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(bare) ? bare : ''
}

// The search form as the API's filters (empty ones left out).
export function searchFilters(form) {
  const filters = {}
  if (form.country) filters.country = form.country.toUpperCase()
  const cities = splitList(form.cities)
  if (cities.length) filters.person_locations = cities
  const titles = splitList(form.titles)
  if (titles.length) filters.person_titles = titles
  if (form.seniorities?.length) filters.person_seniorities = [...form.seniorities]
  if (form.sizes?.length) filters.organization_num_employees_ranges = [...form.sizes]
  const domains = [...new Set(splitList(form.websites, 100).map(domainOf).filter(Boolean))]
  if (domains.length) filters.q_organization_domains_list = domains
  if (form.keywords?.trim()) filters.q_keywords = form.keywords.trim()
  return filters
}

// The form again from saved filters (the same names the API uses).
export function formFromFilters(filters = {}) {
  const list = (value) => (Array.isArray(value) ? value : [])
  return {
    country: typeof filters.country === 'string' ? filters.country.toUpperCase() : '',
    cities: list(filters.person_locations).join(', '),
    titles: list(filters.person_titles).join(', '),
    seniorities: list(filters.person_seniorities),
    sizes: list(filters.organization_num_employees_ranges),
    websites: list(filters.q_organization_domains_list).join(', '),
    keywords: typeof filters.q_keywords === 'string' ? filters.q_keywords : '',
  }
}

// Typed websites that are not a domain ("acme"): they would be dropped and the search would run wider than asked.
export const badWebsites = (form) => splitList(form.websites, 100).filter((entry) => !domainOf(entry))

// What is wrong with the typed search before it may run (or be saved), or null.
export function searchProblem(form) {
  const bad = badWebsites(form)
  if (bad.length === 0) return null
  return `${bad.map((b) => `“${b}”`).join(', ')} ${bad.length === 1 ? 'isn’t a website' : 'aren’t websites'}. Use a website like acme.com, or take ${bad.length === 1 ? 'it' : 'them'} out.`
}

export const searchIsEmpty = (form) => Object.keys(searchFilters(form)).length === 0

// What to tell the person before the search runs, or null.
export function searchWarning(form) {
  if (form.country) return null
  return 'No country chosen. People you save will have an unknown country, and an unknown country is blocked: you can’t reveal their contact or add them as leads until someone sets their country or a manager reviews it.'
}

// The results the person ticked, as the save call takes them (it refuses anything extra, such as prospect_id).
export function savePicks(results, picked) {
  return results
    .filter((r) => picked.has(r.apollo_id) && !r.prospect_id)
    .map((r) => ({
      apollo_id: r.apollo_id,
      first_name: r.first_name ?? null,
      last_name_obfuscated: r.last_name_obfuscated ?? null,
      title: r.title ?? null,
      organization_name: r.organization_name ?? null,
      has_email: Boolean(r.has_email),
      has_direct_phone: Boolean(r.has_direct_phone),
    }))
}

// Picks are kept with the country of the search they were found in: [{ person, country }]. Saving sends each country
// its own people, so a person is never saved under the country of another search.
export function groupPicksByCountry(picks) {
  const groups = new Map()
  for (const { person, country } of picks) {
    const key = country || ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(person)
  }
  return [...groups].map(([country, people]) => ({
    country: country || null,
    people: savePicks(people, new Set(people.map((r) => r.apollo_id))),
  }))
}

export const personName = (r) => [r.first_name, r.last_name_obfuscated].filter(Boolean).join(' ') || 'Name hidden'

// ---------------------------------------------------------------- settings

// POST /do-not-contact takes an email, a phone and/or a domain; blank ones are left out.
export function doNotContactBody({ email = '', phone = '', domain = '', reason = '' }) {
  const body = {}
  if (email.trim()) body.email = email.trim()
  if (phone.trim()) body.phone = phone.trim()
  if (domain.trim()) body.domain = domain.trim()
  if (body.email || body.phone || body.domain) {
    if (reason.trim()) body.reason = reason.trim()
  }
  return body
}

export const DNC_KIND_LABELS = { email: 'Email', phone: 'Phone', domain: 'Website' }

// In-page search of the do-not-contact list.
export function filterDoNotContact(entries, text) {
  const wanted = String(text ?? '').trim().toLowerCase()
  if (!wanted) return entries
  return entries.filter((e) => `${e.value} ${e.reason ?? ''} ${DNC_KIND_LABELS[e.kind] ?? e.kind}`.toLowerCase().includes(wanted))
}

// A manager's rule rows: the reviewed and built-in rules, countries in order of name.
export const sortRules = (rules) => [...rules].sort((a, b) => countryName(a.country).localeCompare(countryName(b.country)))

export const STUCK_MINUTES = 5

// A credit use that is still held after five minutes: Apollo's call has surely ended, so a manager can say what happened.
export function isStuck(use, now = Date.now()) {
  if (use.status !== 'reserved') return false
  const started = utcDate(use.created_at)
  return Boolean(started) && now - started.getTime() >= STUCK_MINUTES * 60_000
}

export function creditUseLabel(use) {
  if (use.lead_id) return 'Find contact on a lead'
  if (use.kind === 'company') return 'Company search'
  if (use.kind === 'mobile') return 'Mobile reveal'
  if (use.kind === 'email') return 'Email reveal'
  return 'Apollo use'
}

export const CREDIT_STATUS_LABELS = { reserved: 'On hold', settled: 'Charged', released: 'Not charged' }

// What "Find contact" did, in words. `filled` are lead field names.
const FIELD_WORDS = { contact_email: 'email', company_name: 'company', contact_phone: 'phone', contact_name: 'name' }
export function findContactOutcome(result) {
  if (result.already_searched) return { tone: 'info', text: 'This lead was searched before, so nothing was asked of Apollo and nothing was charged.' }
  const filled = (result.filled || []).map((f) => FIELD_WORDS[f] || f.replace(/_/g, ' '))
  if (result.not_filled_reason === 'do_not_contact') {
    return { tone: 'warning', text: `Apollo found a contact, but it is on the do-not-contact list, so it was not saved. ${spentWords(result.credits_spent)}` }
  }
  if (result.not_filled_reason === 'country_rule') {
    return { tone: 'warning', text: `Apollo found a contact in a country where the rule doesn’t allow email, so it was not saved. ${spentWords(result.credits_spent)}` }
  }
  if (filled.length === 0) return { tone: 'info', text: `Apollo found nothing to add. ${spentWords(result.credits_spent)}` }
  return { tone: 'success', text: `Filled in: ${filled.join(', ')}. ${spentWords(result.credits_spent)}` }
}

// The "Find contact" button on a lead page: prospecting open, may spend credits, may edit the lead, no email yet.
export function canFindContact({ lead, caps, available, apolloConfigured, canEditDetails }) {
  if (!available || !caps.spend || !canEditDetails) return { show: false, ok: false, reason: null }
  if (lead.contact_email) return { show: false, ok: false, reason: null }
  if (!apolloConfigured) return { show: true, ok: false, reason: 'Apollo isn’t set up for this company yet.', needsKey: true }
  return { show: true, ok: true, reason: null }
}
