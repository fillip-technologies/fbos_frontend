// Company registers, new websites, runs, results, and the two steps from a company to a person. Plain functions
// with no React and relative imports only, so the tests can load them.
import { COUNTRY_CODES, countryName, count, errorMeta } from './rules.js'
import { PROSPECT_SOURCES } from './sources.js'

export const SOURCE_ORDER = ['opencorporates', 'companies_house', 'colorado', 'domain_feed', 'apollo']
export const RUN_SOURCES = ['opencorporates', 'companies_house', 'colorado']
// Registers that cover one country only: the country is fixed, not asked.
export const ONLY_COUNTRY = { companies_house: 'GB', colorado: 'US' }
export const sourceLabel = (source) => PROSPECT_SOURCES[source] || 'Another source'

export const SOURCE_HELP = {
  opencorporates: 'New companies from the OpenCorporates register, for the countries you choose.',
  companies_house: 'New companies from the UK register (Companies House).',
  colorado: 'New businesses from the Colorado register.',
  domain_feed: 'New websites with a business on them, found from lists of newly registered domains.',
  apollo: 'People found through Apollo. It has no daily run: only the monthly cost is kept here, for the results page.',
}

// Which settings each source shows. Anything not shown is still sent back as it was saved, because saving replaces all.
export function sourceFields(source) {
  if (source === 'apollo') return { enabled: false, countries: false, regions: false, keywords: false, codes: false, tlds: false, max: false, cost: true }
  // The server never reads places, kinds of business or the per-run limit for new websites, so they are not shown.
  if (source === 'domain_feed') return { enabled: true, countries: false, regions: false, keywords: false, codes: false, tlds: true, max: false, cost: true }
  return { enabled: true, countries: !ONLY_COUNTRY[source], regions: true, keywords: true, codes: source !== 'colorado', tlds: false, max: true, cost: true }
}

const lines = (list) => (Array.isArray(list) ? list.join(', ') : '')
export function sourceForm(setting) {
  const s = setting || {}
  return {
    enabled: Boolean(s.enabled),
    countries: Array.isArray(s.countries) ? [...s.countries] : [],
    regions: lines(s.regions),
    keywords: lines(s.industry_keywords),
    codes: lines(s.industry_codes),
    tlds: lines(s.tlds),
    max: String(s.max_new_per_run ?? 200),
    cost: s.monthly_cost == null ? '' : String(s.monthly_cost),
    currency: s.cost_currency || '',
  }
}

export function splitWords(text) {
  const seen = new Set()
  const out = []
  for (const part of String(text ?? '').split(/[\n,;]+/)) {
    const word = part.trim().replace(/\s+/g, ' ')
    if (word && !seen.has(word.toLowerCase())) {
      seen.add(word.toLowerCase())
      out.push(word)
    }
  }
  return out
}

// What is wrong with the form before it is saved: { field: words }.
export function sourceProblems(source, form) {
  const shown = sourceFields(source)
  const found = {}
  if (shown.max) {
    const n = Number(form.max)
    if (!/^\d+$/.test(String(form.max).trim()) || n < 1 || n > 5000) found.max = 'Use a whole number from 1 to 5,000.'
  }
  const hasCost = String(form.cost).trim() !== ''
  const hasCurrency = String(form.currency).trim() !== ''
  if (hasCost && !/^\d{1,10}(\.\d{1,2})?$/.test(String(form.cost).trim())) found.cost = 'Use a number, like 12000 or 49.99.'
  else if (hasCost !== hasCurrency) found[hasCost ? 'currency' : 'cost'] = hasCost ? 'Add the currency, like INR or USD.' : 'Add the amount, or clear the currency.'
  else if (hasCurrency && !/^[A-Za-z]{3}$/.test(String(form.currency).trim())) found.currency = 'Use three letters, like INR or USD.'
  if (shown.tlds) {
    const bad = splitWords(form.tlds).filter((t) => !/^\.?[a-z0-9]+(\.[a-z0-9]+)*$/i.test(t))
    if (bad.length) found.tlds = `${bad.map((b) => `“${b}”`).join(', ')} ${bad.length === 1 ? 'isn’t' : 'aren’t'} a website ending like in or co.uk.`
  }
  return found
}

// The whole replacement the server takes: every field, including the ones this source doesn't show.
export function sourceBody(source, form, original) {
  const o = original || {}
  const shown = sourceFields(source)
  const only = ONLY_COUNTRY[source]
  return {
    enabled: source === 'apollo' ? false : Boolean(form.enabled),
    countries: only ? [only] : shown.countries ? [...form.countries] : [...(o.countries ?? [])],
    regions: shown.regions ? splitWords(form.regions) : [...(o.regions ?? [])],
    industry_keywords: shown.keywords ? splitWords(form.keywords) : [...(o.industry_keywords ?? [])],
    industry_codes: shown.codes ? splitWords(form.codes) : [...(o.industry_codes ?? [])],
    tlds: shown.tlds ? splitWords(form.tlds).map((t) => t.replace(/^\./, '').toLowerCase()) : [...(o.tlds ?? [])],
    max_new_per_run: shown.max ? Number(form.max) : o.max_new_per_run ?? 200,
    monthly_cost: String(form.cost).trim() === '' ? null : Number(form.cost),
    cost_currency: String(form.currency).trim() === '' ? null : String(form.currency).trim().toUpperCase(),
  }
}

// A country is blocked unless the list says otherwise: its runs are skipped.
export const countryBlocked = (code, rules = []) => (rules.find((r) => r.country === code)?.rule ?? 'blocked') === 'blocked'
export const blockedCountries = (countries, rules) => (countries || []).filter((c) => countryBlocked(c, rules))

// Notes shown under a source before it is saved.
export function sourceNotes(source, form, rules, setting) {
  const notes = []
  const shown = sourceFields(source)
  const countries = ONLY_COUNTRY[source] ? [ONLY_COUNTRY[source]] : form.countries
  if (shown.enabled && form.enabled) {
    if (shown.countries && countries.length === 0) notes.push('No country is chosen, so nothing will run.')
    // Only when the rules really loaded: while they load, or if they failed, nothing is said (no country looks blocked).
    const blocked = Array.isArray(rules) ? blockedCountries(shown.countries || ONLY_COUNTRY[source] ? countries : [], rules) : []
    if (shown.tlds && splitWords(form.tlds).length === 0) notes.push('No website endings are chosen, so nothing will be watched.')
    if (blocked.length) {
      notes.push(`${blocked.map(countryName).join(', ')} ${blocked.length === 1 ? 'is' : 'are'} blocked in the country rules, so runs there are skipped. Change the rule under Countries you may contact.`)
    }
  }
  // Only when the server says so: a missing field is not a warning.
  if (source !== 'apollo' && setting && setting.enabled && setting.runs_automatically === false) {
    notes.push('Daily runs are switched off on the server, so nothing runs by itself, even when this is on.' + (source === 'domain_feed' ? '' : ' You can still run a register by hand from the Runs page.'))
  }
  if (source !== 'apollo' && setting && setting.configured === false) {
    notes.push('This source’s key isn’t added yet, so it can’t run. Add it in Prospecting setup.')
  }
  return notes
}

export function moneyWords(amount, currency) {
  if (amount == null) return null
  const n = Number(amount)
  if (!Number.isFinite(n)) return null
  try {
    if (currency) return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
  } catch {
    /* a currency the browser doesn't know */
  }
  return `${n.toLocaleString('en-IN')}${currency ? ` ${currency}` : ''}`
}

// ---------------------------------------------------------------- runs

export const runCountry = (code) => (!code || String(code).toUpperCase() === 'ZZ' ? 'Unknown' : countryName(code))
export const runIsRunning = (run) => run?.status === 'running'
export const RUN_STATUS_WORDS = { running: 'Running', done: 'Done', failed: 'Failed', skipped: 'Skipped' }
export const RUN_STATUS_TONE = { running: 'pending', done: 'approved', failed: 'rejected', skipped: 'draft' }
export const runTrigger = (run) => (run?.trigger === 'manual' ? 'By hand' : 'Scheduled')

// Every reason a run can carry, with the words for it. The same code can mean different things for different statuses.
export const RUN_REASONS = {
  skipped: {
    country_blocked: 'The country’s rule blocks contact, so nothing was fetched.',
    not_configured: 'The key for this source isn’t added yet, so nothing was fetched.',
    country_not_supported: 'This register doesn’t cover that country.',
    call_limit: 'No calls were left today or this month, so nothing was fetched.',
  },
  done: {
    cap_reached: 'Stopped on the limit for new prospects in one run. The next run carries on.',
    page_limit: 'Stopped at the register’s page limit. The next run carries on.',
    call_limit: 'Stopped part-way because no calls were left. The next run carries on.',
  },
  failed: {
    auth_failed: 'The source refused the company’s key. Check or replace it in Prospecting setup.',
    rate_limited: 'The source asked us to slow down. It will be tried again.',
    unavailable: 'The source could not be reached.',
    bad_response: 'The source sent an answer we could not read.',
    error: 'Something unexpected went wrong.',
  },
  running: {
    taken_over: 'Another process took over a run that had stopped.',
  },
}
const ANY_STATUS_REASON = Object.assign({}, ...Object.values(RUN_REASONS))

export function runReasonWords(run) {
  if (!run?.reason) return null
  return RUN_REASONS[run.status]?.[run.reason] || ANY_STATUS_REASON[run.reason] || 'It stopped for a reason we don’t have words for yet.'
}

// "More to fetch next time" when a stop left part of the dates unread.
export function moreToFetch(run) {
  if (!run?.resume_from) return null
  return 'More to fetch next time'
}

export const NO_RUN_FILTERS = { source: '', country: '', status: '' }
export function runParams(filters, page, limit = 25) {
  return { page, limit, source: filters.source || undefined, country: filters.country || undefined, status: filters.status || undefined }
}
export const runFiltersFromSearch = (search) => {
  const q = new URLSearchParams(search)
  return { source: q.get('source') || '', country: q.get('country') || '', status: q.get('status') || '', page: Math.max(1, Number(q.get('page')) || 1) }
}
export function runFiltersToSearch(filters, page) {
  const q = new URLSearchParams()
  for (const k of ['source', 'country', 'status']) if (filters[k]) q.set(k, filters[k])
  if (page > 1) q.set('page', String(page))
  const text = q.toString()
  return text ? `?${text}` : ''
}

// Countries a manual run can be started for.
export const runCountries = (source) => (ONLY_COUNTRY[source] ? [ONLY_COUNTRY[source]] : COUNTRY_CODES)

export function startRunError(err) {
  const code = err?.code
  const meta = errorMeta(err)
  if (code === 'COUNTRY_BLOCKED') {
    return `${meta.country ? countryName(meta.country) : 'That country'} is blocked in the country rules, so nothing can be fetched there. Change the rule under Countries you may contact first.`
  }
  if (code === 'INVALID_FILTER' && err?.status === 422) return 'That register doesn’t cover this country. Pick the country it covers.'
  return null
}

// ---------------------------------------------------------------- results

export const MAX_RESULT_DAYS = 400
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
export const indiaToday = (now = new Date()) => IST_DAY.format(now)
const toDay = (text) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '')
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCMonth() === +m[2] - 1 ? d : null
}
export const addDays = (text, n) => {
  const d = toDay(text)
  return d ? new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10) : ''
}
export const defaultPeriod = (now = new Date()) => {
  const to = indiaToday(now)
  return { from: addDays(to, -29), to }
}
export function periodDays(period) {
  const a = toDay(period?.from)
  const b = toDay(period?.to)
  return a && b ? Math.round((b - a) / 86400000) + 1 : null
}
// Said before anything is sent, or null.
export function periodProblem(period) {
  const days = periodDays(period)
  if (days === null) return 'Choose both dates.'
  if (days < 1) return 'The first date must be on or before the last.'
  if (days > MAX_RESULT_DAYS) return `Choose at most ${MAX_RESULT_DAYS} days at a time. This is ${count(days)}.`
  return null
}

export const RESULT_COLUMNS = [
  ['found', 'Found'],
  ['shortlisted', 'Shortlisted'],
  ['rejected', 'Rejected'],
  ['added_as_lead', 'Added as lead'],
  ['leads_qualified', 'Qualified'],
  ['leads_converted', 'Won'],
  ['apollo_credits_spent', 'Apollo credits'],
  ['api_calls_used', 'Calls'],
]
const sum = (rows, key) => rows.reduce((t, r) => t + (Number(r[key]) || 0), 0)
const totalsOf = (rows) => Object.fromEntries(RESULT_COLUMNS.map(([key]) => [key, sum(rows, key)]))

// One group per source: its rows (country with the most first), the counts added up, and its monthly cost ONCE.
// The cost repeats on every country row of a source; it is never added up, and different currencies never meet.
export function groupResults(rows = []) {
  const by = new Map()
  for (const row of rows) {
    if (!by.has(row.source)) by.set(row.source, [])
    by.get(row.source).push(row)
  }
  const rank = (s) => (SOURCE_ORDER.includes(s) ? SOURCE_ORDER.indexOf(s) : 99)
  const groups = [...by].map(([source, list]) => {
    const withCost = list.find((r) => r.monthly_cost != null)
    return {
      source,
      rows: [...list].sort((a, b) => b.found - a.found),
      totals: totalsOf(list),
      monthlyCost: withCost ? { amount: withCost.monthly_cost, currency: withCost.cost_currency || null } : null,
    }
  })
  return groups.sort((a, b) => rank(a.source) - rank(b.source))
}
export const resultTotals = (rows = []) => totalsOf(rows)

// ---------------------------------------------------------------- from a company to a person

export const isCompanyProspect = (p) => p?.kind === 'company' || p?.kind === 'domain'
export const companySite = (p) => (p?.website || p?.domain || '').trim()

// Every reason a website check can end without filling anything, in words for the person.
export const WEBSITE_REASONS = {
  no_contact_found: 'The website doesn’t show an email or phone number we could use.',
  do_not_contact: 'What was found is on the do-not-contact list, so none of it was saved.',
  already_has_contact: 'This prospect already has an email and a phone number, so nothing was changed.',
  country_rule: 'The country’s rule doesn’t allow saving what was found (a blocked or unknown country, or calls only and only an email was found). Set the country, then check again.',
  unreachable: 'The website couldn’t be reached.',
  timeout: 'The website took too long to answer. Try again in a while.',
  dns_failed: 'That website address doesn’t seem to exist (or isn’t answering yet).',
  server_error: 'The website’s server had an error. Try again later.',
  http_error: 'The website refused to show its page.',
  not_html: 'The address doesn’t lead to a web page.',
  robots_disallowed: 'The website asks not to be read by programs, so it was left alone.',
  robots_unreachable: 'We couldn’t check whether the website allows being read. Try again later.',
  blocked_address: 'That address can’t be read.',
  blocked_port: 'That address can’t be read.',
  bad_address: 'The website address isn’t valid. Edit the prospect and correct it.',
  redirected_elsewhere: 'The website sends visitors to a different site, so it was not read.',
  too_many_redirects: 'The website keeps redirecting, so it could not be read.',
  too_large: 'The website’s page is too large to read.',
  unsupported_encoding: 'The website’s page uses a format we can’t read.',
  bad_encoding: 'The website’s page uses a format we can’t read.',
  unreadable: 'The website’s page couldn’t be read.',
  parked: 'The website is a parked domain, not a business.',
  for_sale: 'The website says the domain is for sale, not a business.',
  coming_soon: 'The website only says “coming soon”, so there was nothing to read.',
  default_page: 'The website shows a server’s default page, not a business.',
  too_little_content: 'The website has almost nothing on it, so there was nothing to read.',
}
export const UNKNOWN_REASON = 'It didn’t work, for a reason we don’t have words for yet.'
export const websiteReasonWords = (reason) => (reason ? WEBSITE_REASONS[reason] || UNKNOWN_REASON : null)

const FIELD_WORDS = { contact_email: 'an email', contact_phone: 'a phone number' }

// What a website check did, in words, and the country it suggests (only when the prospect has none).
export function websiteOutcome(result) {
  const filled = (result?.filled || []).map((f) => FIELD_WORDS[f] || f.replace(/_/g, ' '))
  const pages = Number(result?.pages_read) || 0
  const read = pages ? ` (${pages} ${pages === 1 ? 'page' : 'pages'} read)` : ''
  let out
  if (filled.length) out = { tone: 'success', text: `Found ${filled.join(' and ')} on the website and saved ${filled.length === 1 ? 'it' : 'them'}${read}.` }
  else out = { tone: result?.reason === 'already_has_contact' ? 'info' : 'warning', text: `Nothing was filled in${read}. ${websiteReasonWords(result?.reason) || UNKNOWN_REASON}` }
  const guess = result?.country_guess && !result?.prospect?.country ? String(result.country_guess).toUpperCase() : null
  return { ...out, suggestCountry: guess }
}

export function peopleSearchBody({ titles = '', seniorities = [], domain = '', byName = false, page = 1, perPage = 25 } = {}) {
  const body = { page, per_page: perPage, person_seniorities: [...seniorities] }
  const t = splitWords(titles)
  body.person_titles = t
  if (domain && String(domain).trim()) body.domain = String(domain).trim()
  if (byName) body.search_companies_by_name = true
  return body
}

// A typed website is only taken as a domain when it is one ("acme" is not).
export function typedDomain(text) {
  const bare = String(text ?? '').trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split(/[/?#]/)[0].replace(/^www\./, '').replace(/:\d+$/, '')
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(bare) ? bare : ''
}
