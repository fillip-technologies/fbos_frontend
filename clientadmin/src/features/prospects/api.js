import { api } from '@/shared/api/http.js'
import { REVENUE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

const BASE = `${REVENUE}/prospects`
// The version the person read, so a change made meanwhile by someone else is refused, not overwritten.
const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })
const org = (orgId, signal) => ({ headers: inOrg(orgId), signal })

// ---------- Prospects: businesses and people found through Apollo, company registers and new websites ----------
export const prospectsApi = {
  // { available, apollo_configured }: any signed-in person may ask; it says whether this company may prospect at all.
  availability: (orgId, { signal } = {}) => api.get(`${BASE}/availability`, org(orgId, signal)),

  // Filters: status, source, country (two letters, or 'unknown'), owner_user_id, q (2+ characters), has_contact
  // ('true' | 'false'), incorporated_from / incorporated_to. `page` (from 1) answers page.total.
  list: (orgId, opts, { signal } = {}) => api.get(`${BASE}?${pageQuery(opts)}`, org(orgId, signal)),
  get: (orgId, id, { signal } = {}) => api.get(`${BASE}/${id}`, org(orgId, signal)),
  // Only the details that changed (company_name, country, region, city, address, postal_code, website, industry,
  // employee_count, contact_name, contact_title, contact_email, contact_phone); null clears an optional one.
  update: (orgId, id, version, body) => api.patch(`${BASE}/${id}`, body, { headers: ifMatch(orgId, version) }),
  shortlist: (orgId, prospect) => api.post(`${BASE}/${prospect.id}/shortlist`, undefined, { headers: ifMatch(orgId, prospect.version) }),
  reject: (orgId, prospect, reason) => api.post(`${BASE}/${prospect.id}/reject`, { reason }, { headers: ifMatch(orgId, prospect.version) }),
  // toUserId null frees it. Giving it to someone else needs revenue.lead.assign.
  assign: (orgId, prospect, toUserId) =>
    api.post(`${BASE}/${prospect.id}/assign`, { to_user_id: toUserId }, { headers: ifMatch(orgId, prospect.version) }),
  // Up to 100 at once, all or none: 409 PROSPECTS_NOT_UPDATABLE names the ones that can't change in meta.prospects.
  changeStatuses: (orgId, ids, status, reason) =>
    api.post(`${BASE}/status-changes`, { prospect_ids: ids, status, reason: reason || null }, { headers: inOrg(orgId) }),
  // { leads: [match], customers: [match] }: existing records that may be the same business.
  matches: (orgId, id, { signal } = {}) => api.get(`${BASE}/${id}/matches`, org(orgId, signal)),
  // → { prospect, lead, created }. 409 PROSPECT_MATCHES_FOUND (meta = the matches) until confirm_matches is true.
  addAsLead: (orgId, id, confirmMatches = false) =>
    api.post(`${BASE}/${id}/lead`, { confirm_matches: confirmMatches }, { headers: inOrg(orgId) }),

  // Paid calls. None of these is ever retried by the website: a second press is a second spend.
  revealEmail: (orgId, id) => api.post(`${BASE}/${id}/email-reveal`, undefined, { headers: inOrg(orgId) }),
  revealMobile: (orgId, id) => api.post(`${BASE}/${id}/mobile-reveal`, undefined, { headers: inOrg(orgId) }),
  // Free: collects a started mobile reveal.
  pollMobile: (orgId, id, { signal } = {}) => api.post(`${BASE}/${id}/mobile-reveal/poll`, undefined, { headers: inOrg(orgId), signal }),

  // ---------- Apollo people search (0 credits, no contact details) ----------
  // { filters: { country, person_titles, person_seniorities, person_locations, organization_num_employees_ranges,
  //   q_organization_domains_list, q_keywords }, page, per_page } → { total_entries, page, per_page, country, person_locations, results }
  search: (orgId, body) => api.post(`${BASE}/apollo-search`, body, { headers: inOrg(orgId) }),
  // { country, people: [picked results] } → { created: [prospect], existing: [prospect] }
  saveFound: (orgId, body) => api.post(`${BASE}/apollo-search/save`, body, { headers: inOrg(orgId) }),
  searches: (orgId, { signal } = {}) => api.get(`${BASE}/searches`, org(orgId, signal)),
  saveSearch: (orgId, body) => api.post(`${BASE}/searches`, body, { headers: inOrg(orgId) }),
  removeSearch: (orgId, id) => api.del(`${BASE}/searches/${id}`, { headers: inOrg(orgId) }),

  // ---------- The company's own provider keys ----------
  // [{ provider, configured, last4, monthly_limit, needs_reentry, updated_by, updated_at }] for apollo, opencorporates
  // and companies_house: a key is never returned, only its last 4 characters. Read needs prospect.read.
  keys: (orgId, { signal } = {}) => api.get(`${BASE}/keys`, org(orgId, signal)),
  // { key?, monthly_limit? }: leaving `key` out keeps the saved one. Needs prospect.manage. 503 ENCRYPTION_UNAVAILABLE.
  saveKey: (orgId, provider, body) => api.put(`${BASE}/keys/${provider}`, body, { headers: inOrg(orgId) }),
  // 204; the limit is kept.
  removeKey: (orgId, provider) => api.del(`${BASE}/keys/${provider}`, { headers: inOrg(orgId) }),
  // { status: ok | refused | rate_limited | unavailable }; free calls only.
  checkKey: (orgId, provider) => api.post(`${BASE}/keys/${provider}/check`, undefined, { headers: inOrg(orgId) }),

  // ---------- Sources, runs and results ----------
  // [{ source, enabled, countries, regions, industry_keywords, industry_codes, tlds, max_new_per_run, monthly_cost,
  //    cost_currency, configured }] for every source; read needs prospect.read.
  sources: (orgId, { signal } = {}) => api.get(`${BASE}/sources`, org(orgId, signal)),
  // Replaces everything: send every field. Needs prospect.manage.
  saveSource: (orgId, source, body) => api.put(`${BASE}/sources/${source}`, body, { headers: inOrg(orgId) }),
  // Filters: source, country, status; numbered pages (page, limit).
  // `background` keeps the page's progress bar still, for the quiet refresh while a run is going.
  runs: (orgId, opts, { signal, background = false } = {}) => api.get(`${BASE}/runs?${pageQuery(opts)}`, { headers: inOrg(orgId), signal, background }),
  // { source, country } → the run (status running), 202. Needs prospect.manage.
  startRun: (orgId, body) => api.post(`${BASE}/runs`, body, { headers: inOrg(orgId) }),
  // from, to (India dates, both included; at most 400 days) → { date_from, date_to, rows }
  results: (orgId, from, to, { signal } = {}) => api.get(`${BASE}/results?from=${from}&to=${to}`, org(orgId, signal)),

  // ---------- From a company to a person ----------
  // Free. Reads the site (up to about 20 seconds) → { prospect, filled, reason, pages_read, country_guess, business_name }
  websiteCheck: (orgId, id) => api.post(`${BASE}/${id}/website-check`, undefined, { headers: inOrg(orgId) }),
  // Free by the company's domain; with search_companies_by_name it costs 1 credit and only lists candidate companies.
  peopleSearch: (orgId, id, body) => api.post(`${BASE}/${id}/people-search`, body, { headers: inOrg(orgId) }),

  // ---------- Settings ----------
  // { default_rule: 'blocked', rules: [{ country, rule, origin, note, reviewed_by, reviewed_at }] }
  countryRules: (orgId, { signal } = {}) => api.get(`${BASE}/country-rules`, org(orgId, signal)),
  setCountryRule: (orgId, country, body) => api.put(`${BASE}/country-rules/${country}`, body, { headers: inOrg(orgId) }),
  doNotContact: (orgId, { signal } = {}) => api.get(`${BASE}/do-not-contact`, org(orgId, signal)),
  // { email?, phone?, domain?, reason? } → one entry for each given
  addDoNotContact: (orgId, body) => api.post(`${BASE}/do-not-contact`, body, { headers: inOrg(orgId) }),
  removeDoNotContact: (orgId, id) => api.del(`${BASE}/do-not-contact/${id}`, { headers: inOrg(orgId) }),
  // { provider, month, limit, spent, held, remaining, uses: [{ id, kind, reserved, spent, status, ... }] }
  creditUsage: (orgId, { signal } = {}) => api.get(`${BASE}/credit-usage`, org(orgId, signal)),
  // outcome: 'charged' | 'not_charged'
  resolveCreditUse: (orgId, id, outcome) => api.post(`${BASE}/credit-uses/${id}/resolution`, { outcome }, { headers: inOrg(orgId) }),
}

// ---------- Enrich leads with Apollo (1 credit, or up to 9 with a mobile number) ----------
export const leadEnrichApi = {
  // { lead_ids (1-100), mobile: bool } → { eligible, skipped: [{ lead_id, reason }], max_credits, remaining, limit }.
  // Never calls Apollo.
  preview: (orgId, body, { signal } = {}) => api.post(`${REVENUE}/leads/enrichment-preview`, body, { headers: inOrg(orgId), signal }),
  // Paid call. Never retried by the website: a second press is a second spend.
  // { mobile: bool } → { lead, enrichment, filled, credits_spent, found, already_enriched, not_stored, phone_status, retry_after_seconds }
  enrich: (orgId, leadId, body) => api.post(`${REVENUE}/leads/${leadId}/enrich`, body, { headers: inOrg(orgId) }),
  // Free: collects a pending mobile number.
  poll: (orgId, leadId, { signal } = {}) => api.post(`${REVENUE}/leads/${leadId}/enrich/poll`, undefined, { headers: inOrg(orgId), signal }),
  // Enrichment | null (needs revenue.lead.read).
  get: (orgId, leadId, { signal } = {}) => api.get(`${REVENUE}/leads/${leadId}/enrichment`, org(orgId, signal)),
}
