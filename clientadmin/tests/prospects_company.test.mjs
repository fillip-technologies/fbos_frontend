// Sources, runs, results and the two steps from a company to a person (features/prospects/company.js).
import { describe, it } from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'

import {
  MAX_RESULT_DAYS, RUN_REASONS, UNKNOWN_REASON, WEBSITE_REASONS, addDays, blockedCountries, companySite, countryBlocked, defaultPeriod, groupResults,
  isCompanyProspect, moneyWords, moreToFetch, peopleSearchBody, periodDays, periodProblem, resultTotals, runCountry, runFiltersFromSearch,
  runFiltersToSearch, runParams, runReasonWords, sourceBody, sourceFields, sourceForm, sourceNotes, sourceProblems, startRunError, typedDomain,
  websiteOutcome, websiteReasonWords,
} from '../src/features/prospects/company.js'
import { countryName, creditUseLabel } from '../src/features/prospects/rules.js'

const err = (code, status, meta) => ({ code, status, details: meta ? { detail: { code, status, meta } } : undefined })

// The values the backend can send, read from its code when it is next to this repo (and listed here as well, so the
// test still guards the words when it is not).
const BACKEND = path.resolve(import.meta.dirname, '../../../fbos_services/src/v1/02_revenue')
const RUN_REASONS_LISTED = ['country_blocked', 'not_configured', 'country_not_supported', 'call_limit', 'cap_reached', 'page_limit', 'auth_failed', 'rate_limited', 'unavailable', 'bad_response', 'error', 'taken_over']
const WEBSITE_REASONS_LISTED = [
  'no_contact_found', 'do_not_contact', 'already_has_contact', 'country_rule', 'unreachable', 'timeout', 'dns_failed', 'server_error', 'http_error', 'not_html',
  'robots_disallowed', 'robots_unreachable', 'blocked_address', 'blocked_port', 'bad_address', 'redirected_elsewhere', 'too_many_redirects', 'too_large',
  'unsupported_encoding', 'bad_encoding', 'unreadable', 'parked', 'for_sale', 'coming_soon', 'default_page', 'too_little_content',
]
const read = (file) => (fs.existsSync(path.join(BACKEND, file)) ? fs.readFileSync(path.join(BACKEND, file), 'utf8') : null)

describe('words for every reason', () => {
  it('has words for every run reason the backend lists', () => {
    const all = new Set(Object.values(RUN_REASONS).flatMap((o) => Object.keys(o)))
    for (const code of RUN_REASONS_LISTED) assert.ok(all.has(code), `no words for run reason ${code}`)
  })
  it('has words for every website reason the backend lists', () => {
    for (const code of WEBSITE_REASONS_LISTED) {
      assert.ok(WEBSITE_REASONS[code], `no words for website reason ${code}`)
      assert.doesNotMatch(WEBSITE_REASONS[code], /^[a-z_]+$/, code)
    }
  })
  it('finds no reason in the backend code that has no words (when the backend is next to this repo)', (t) => {
    const reader = read('services/website_reader.py')
    const extract = read('services/site_extract.py')
    const runs = read('services/prospect_runs.py')
    const company = read('services/prospect_company.py')
    const schema = read('schemas/prospect_runs.py')
    if (!reader || !extract || !runs || !company || !schema) return t.skip('the backend is not next to this repo')
    const website = new Set([
      ...[...reader.matchAll(/ReadFailure\("([a-z_]+)"/g)].map((m) => m[1]),
      ...[...reader.matchAll(/reading\.failure = "([a-z_]+)"/g)].map((m) => m[1]),
      ...[...reader.matchAll(/reading\.failure, reading\.transient = "([a-z_]+)"/g)].map((m) => m[1]),
      ...[...extract.matchAll(/^\s*\("([a-z_]+)", \(/gm)].map((m) => m[1]),
      ...[...extract.matchAll(/return "([a-z_]+)"/g)].map((m) => m[1]),
      ...[...company.matchAll(/(?:return|reason = )"([a-z_]+)"/g)].map((m) => m[1]),
    ])
    assert.ok(website.size > 15, 'found the website reasons in the backend code')
    for (const code of website) assert.ok(WEBSITE_REASONS[code], `no words for website reason ${code} (in the backend code)`)
    const run = new Set([
      ...[...runs.matchAll(/return "([a-z_]+)" (?:if|$)/gm)].map((m) => m[1]),
      ...[...runs.matchAll(/_stop\([^)]*"([a-z_]+)"\)/g)].map((m) => m[1]),
      ...[...runs.matchAll(/SourceAuthError: "([a-z_]+)"|SourceRateLimited: "([a-z_]+)"|SourceUnavailable: "([a-z_]+)"|SourceBadResponse: "([a-z_]+)"/g)].flatMap((m) => m.slice(1).filter(Boolean)),
      ...[...runs.matchAll(/reason="([a-z_]+)"/g)].map((m) => m[1]),
    ])
    const known = new Set(Object.values(RUN_REASONS).flatMap((o) => Object.keys(o)))
    for (const code of run) assert.ok(known.has(code), `no words for run reason ${code} (in the backend code)`)
  })
  it('reads an unknown reason sensibly, never as a raw code', () => {
    assert.equal(websiteReasonWords('brand_new_reason'), UNKNOWN_REASON)
    assert.doesNotMatch(websiteReasonWords('brand_new_reason'), /brand_new_reason/)
    assert.doesNotMatch(runReasonWords({ status: 'failed', reason: 'brand_new_reason' }), /brand_new_reason/)
    assert.equal(websiteReasonWords(null), null)
    assert.equal(runReasonWords({ status: 'done', reason: null }), null)
  })
  it('says call_limit differently for a skipped run and a part-done one', () => {
    assert.match(runReasonWords({ status: 'skipped', reason: 'call_limit' }), /nothing was fetched/)
    assert.match(runReasonWords({ status: 'done', reason: 'call_limit' }), /carries on/)
  })
})

describe('runs', () => {
  it('reads ZZ and a missing country as Unknown', () => {
    assert.equal(runCountry('ZZ'), 'Unknown')
    assert.equal(runCountry('zz'), 'Unknown')
    assert.equal(runCountry(null), 'Unknown')
    assert.equal(countryName('ZZ'), 'Unknown')
    assert.equal(runCountry('GB'), 'United Kingdom')
  })
  it('says there is more to fetch only when resume_from is set', () => {
    assert.equal(moreToFetch({ resume_from: '2026-12-01' }), 'More to fetch next time')
    assert.equal(moreToFetch({ resume_from: null }), null)
  })
  it('keeps the filters and page in the address and reads them back', () => {
    const q = runFiltersToSearch({ source: 'colorado', country: 'US', status: '' }, 3)
    assert.equal(q, '?source=colorado&country=US&page=3')
    assert.deepStrictEqual(runFiltersFromSearch(q), { source: 'colorado', country: 'US', status: '', page: 3 })
    assert.equal(runFiltersToSearch({ source: '', country: '', status: '' }, 1), '')
    assert.equal(runFiltersFromSearch('?page=abc').page, 1)
  })
  it('sends only the filters that are set', () => {
    assert.deepStrictEqual(runParams({ source: 'colorado', country: '', status: 'done' }, 2), { page: 2, limit: 25, source: 'colorado', country: undefined, status: 'done' })
  })
  it('words the refusals of Run now', () => {
    assert.match(startRunError(err('COUNTRY_BLOCKED', 409, { country: 'DE', rule: 'blocked' })), /Germany is blocked/)
    assert.match(startRunError(err('INVALID_FILTER', 422)), /doesn’t cover this country/)
    assert.equal(startRunError(err('RUN_ALREADY_RUNNING', 409)), null)
    assert.equal(startRunError(null), null)
  })
})

describe('source settings', () => {
  const setting = {
    source: 'opencorporates', enabled: true, countries: ['IN'], regions: ['Pune'], industry_keywords: ['solar'], industry_codes: ['47110'],
    tlds: ['in'], max_new_per_run: 300, monthly_cost: 1200, cost_currency: 'INR', configured: true,
  }
  it('shows each source its own fields', () => {
    assert.deepStrictEqual(sourceFields('apollo'), { enabled: false, countries: false, regions: false, keywords: false, codes: false, tlds: false, max: false, cost: true })
    assert.equal(sourceFields('domain_feed').tlds, true)
    // The server never reads these three for new websites, so they are not asked for.
    assert.deepStrictEqual([sourceFields('domain_feed').regions, sourceFields('domain_feed').keywords, sourceFields('domain_feed').max], [false, false, false])
    assert.equal(sourceFields('opencorporates').tlds, false)
    assert.equal(sourceFields('companies_house').countries, false)
    assert.equal(sourceFields('colorado').codes, false)
  })
  it('always sends every field, including the ones the source does not show', () => {
    const body = sourceBody('domain_feed', { ...sourceForm(setting), tlds: '.in, co.uk', regions: '' }, setting)
    assert.deepStrictEqual(Object.keys(body).sort(), ['cost_currency', 'countries', 'enabled', 'industry_codes', 'industry_keywords', 'max_new_per_run', 'monthly_cost', 'regions', 'tlds'])
    assert.deepStrictEqual(body.countries, ['IN'])
    assert.deepStrictEqual(body.industry_codes, ['47110'])
    assert.deepStrictEqual(body.tlds, ['in', 'co.uk'])
    // Hidden fields go back as they were saved, even if the form holds something else.
    assert.deepStrictEqual(body.regions, ['Pune'])
    assert.deepStrictEqual(body.industry_keywords, ['solar'])
    assert.equal(body.max_new_per_run, 300)
  })
  it('fixes the country of a one-country register instead of asking', () => {
    assert.deepStrictEqual(sourceBody('companies_house', sourceForm({ source: 'companies_house', enabled: true, countries: [] }), { countries: [] }).countries, ['GB'])
    assert.deepStrictEqual(sourceBody('colorado', sourceForm({}), {}).countries, ['US'])
  })
  it('keeps Apollo off and sends only its cost with the rest as saved', () => {
    const body = sourceBody('apollo', { ...sourceForm({ source: 'apollo', enabled: true }), cost: '49.5', currency: 'usd' }, { max_new_per_run: 200, countries: [] })
    assert.equal(body.enabled, false)
    assert.equal(body.monthly_cost, 49.5)
    assert.equal(body.cost_currency, 'USD')
    assert.equal(body.max_new_per_run, 200)
  })
  it('sends no cost and no currency when both are empty', () => {
    const body = sourceBody('opencorporates', { ...sourceForm(setting), cost: '', currency: '' }, setting)
    assert.equal(body.monthly_cost, null)
    assert.equal(body.cost_currency, null)
  })
  it('catches a bad size, cost, currency or website ending before saving', () => {
    assert.ok(sourceProblems('opencorporates', { ...sourceForm(setting), max: '0' }).max)
    assert.ok(sourceProblems('opencorporates', { ...sourceForm(setting), max: '5001' }).max)
    assert.ok(sourceProblems('opencorporates', { ...sourceForm(setting), max: '2.5' }).max)
    assert.deepStrictEqual(sourceProblems('opencorporates', { ...sourceForm(setting), max: '5000' }), {})
    assert.ok(sourceProblems('opencorporates', { ...sourceForm(setting), cost: '12', currency: '' }).currency)
    assert.ok(sourceProblems('opencorporates', { ...sourceForm(setting), cost: '', currency: 'INR' }).cost)
    assert.ok(sourceProblems('opencorporates', { ...sourceForm(setting), cost: 'abc', currency: 'INR' }).cost)
    assert.ok(sourceProblems('opencorporates', { ...sourceForm(setting), cost: '1', currency: 'RS' }).currency)
    assert.match(sourceProblems('domain_feed', { ...sourceForm(setting), tlds: 'in, not a tld' }).tlds, /“not a tld” isn’t a website ending/)
    assert.deepStrictEqual(sourceProblems('apollo', { ...sourceForm({}), max: 'nonsense', cost: '5', currency: 'USD' }), {})
  })
  it('warns when a chosen country is blocked, or none is chosen', () => {
    const rules = [{ country: 'IN', rule: 'email_allowed' }, { country: 'AE', rule: 'blocked' }]
    assert.equal(countryBlocked('IN', rules), false)
    assert.equal(countryBlocked('AE', rules), true)
    assert.equal(countryBlocked('DE', rules), true)
    assert.deepStrictEqual(blockedCountries(['IN', 'DE'], rules), ['DE'])
    const notes = sourceNotes('opencorporates', { ...sourceForm(setting), countries: ['IN', 'DE'] }, rules, setting)
    assert.equal(notes.length, 1)
    assert.match(notes[0], /Germany is blocked in the country rules, so runs there are skipped/)
    assert.match(sourceNotes('opencorporates', { ...sourceForm(setting), countries: [] }, rules, setting)[0], /nothing will run/)
    assert.deepStrictEqual(sourceNotes('opencorporates', { ...sourceForm(setting), enabled: false, countries: ['DE'] }, rules, setting), [])
  })
  it('warns when new websites is on with no website endings', () => {
    const feed = { source: 'domain_feed', enabled: true, tlds: [] }
    assert.match(sourceNotes('domain_feed', sourceForm(feed), [], feed).join(' '), /No website endings are chosen/)
    assert.equal(sourceNotes('domain_feed', sourceForm({ ...feed, tlds: ['in'] }), [], { ...feed, tlds: ['in'] }).length, 0)
    assert.equal(sourceNotes('domain_feed', sourceForm({ ...feed, enabled: false }), [], { ...feed, enabled: false }).length, 0)
  })
  it('says daily runs are off on the server only when the server says so, and never for Apollo', () => {
    const on = { source: 'opencorporates', enabled: true, countries: ['IN'], configured: true }
    const rules = [{ country: 'IN', rule: 'email_allowed' }]
    assert.match(sourceNotes('opencorporates', sourceForm(on), rules, { ...on, runs_automatically: false }).join(' '), /Daily runs are switched off on the server.*by hand/)
    assert.equal(sourceNotes('opencorporates', sourceForm(on), rules, { ...on, runs_automatically: true }).length, 0)
    assert.equal(sourceNotes('opencorporates', sourceForm(on), rules, on).length, 0) // field missing
    assert.equal(sourceNotes('opencorporates', sourceForm(on), rules, { ...on, runs_automatically: null }).length, 0)
    assert.equal(sourceNotes('opencorporates', sourceForm({ ...on, enabled: false }), rules, { ...on, enabled: false, runs_automatically: false }).length, 0)
    assert.equal(sourceNotes('apollo', sourceForm({ source: 'apollo' }), [], { source: 'apollo', enabled: true, runs_automatically: false }).length, 0)
    const feed = { source: 'domain_feed', enabled: true, tlds: ['in'] }
    assert.doesNotMatch(sourceNotes('domain_feed', sourceForm(feed), [], { ...feed, runs_automatically: false }).join(' '), /by hand/)
  })
  it('does not call every country blocked while the rules are not loaded', () => {
    const on = { source: 'opencorporates', enabled: true, countries: ['IN', 'DE'] }
    assert.deepStrictEqual(sourceNotes('opencorporates', sourceForm(on), null, on), [])
    assert.deepStrictEqual(sourceNotes('opencorporates', sourceForm(on), undefined, on), [])
    assert.match(sourceNotes('opencorporates', sourceForm(on), [], on)[0], /India, Germany are blocked/)
  })
  it('warns when the source has no key on the server', () => {
    const notes = sourceNotes('colorado', sourceForm({ source: 'colorado' }), [], { configured: false })
    assert.match(notes.join(' '), /key isn’t added yet/)
    assert.equal(sourceNotes('apollo', sourceForm({}), [], { configured: false }).length, 0)
  })
  it('writes a cost with its currency', () => {
    assert.match(moneyWords(12000, 'INR'), /12,000/)
    assert.equal(moneyWords(null, 'INR'), null)
    assert.match(moneyWords(5, 'XXZ?'), /5/)
  })
})

describe('results', () => {
  it('defaults to the last 30 days, both ends included', () => {
    const p = defaultPeriod(new Date('2026-12-23T10:00:00Z'))
    assert.deepStrictEqual(p, { from: '2026-11-24', to: '2026-12-23' })
    assert.equal(periodDays(p), 30)
  })
  it('uses the Indian date for "today"', () => {
    assert.equal(defaultPeriod(new Date('2026-12-23T20:00:00Z')).to, '2026-12-24')
  })
  it('refuses a period of more than 400 days before anything is sent', () => {
    assert.equal(periodProblem({ from: '2026-01-01', to: '2026-12-23' }), null)
    assert.equal(periodDays({ from: '2025-11-19', to: '2026-12-23' }), 400)
    assert.equal(periodProblem({ from: '2025-11-19', to: '2026-12-23' }), null)
    assert.match(periodProblem({ from: '2025-11-18', to: '2026-12-23' }), new RegExp(`at most ${MAX_RESULT_DAYS} days`))
    assert.match(periodProblem({ from: '2026-12-23', to: '2026-12-01' }), /first date must be on or before/)
    assert.match(periodProblem({ from: '', to: '2026-12-01' }), /Choose both dates/)
    assert.match(periodProblem({ from: '2026-02-30', to: '2026-03-02' }), /Choose both dates/)
  })
  it('adds days across month ends', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01')
    assert.equal(addDays('2026-03-01', -1), '2026-02-28')
  })
  const row = (source, country, found, cost, currency, extra = {}) => ({
    source, country, found, shortlisted: 1, rejected: 0, added_as_lead: 1, leads_qualified: 0, leads_converted: 0, apollo_credits_spent: 0, api_calls_used: 2,
    monthly_cost: cost, cost_currency: currency, ...extra,
  })
  it('shows each source’s monthly cost once and never adds it up', () => {
    const groups = groupResults([
      row('opencorporates', 'IN', 10, 1000, 'INR'),
      row('opencorporates', 'GB', 30, 1000, 'INR'),
      row('opencorporates', null, 5, 1000, 'INR'),
      row('colorado', 'US', 7, 50, 'USD'),
      row('apollo', 'IN', 4, null, null, { apollo_credits_spent: 12 }),
    ])
    assert.deepStrictEqual(groups.map((g) => g.source), ['opencorporates', 'colorado', 'apollo'])
    assert.deepStrictEqual(groups[0].monthlyCost, { amount: 1000, currency: 'INR' })
    assert.deepStrictEqual(groups[1].monthlyCost, { amount: 50, currency: 'USD' })
    assert.equal(groups[2].monthlyCost, null)
    assert.equal(groups[0].totals.found, 45)
    assert.deepStrictEqual(groups[0].rows.map((r) => r.country), ['GB', 'IN', null])
    for (const g of groups) assert.ok(!('cost' in g.totals) && !('monthly_cost' in g.totals))
  })
  it('adds up counts across everything, and credits separately from calls', () => {
    const totals = resultTotals([row('apollo', 'IN', 4, null, null, { apollo_credits_spent: 12 }), row('colorado', 'US', 7, 50, 'USD')])
    assert.equal(totals.found, 11)
    assert.equal(totals.apollo_credits_spent, 12)
    assert.equal(totals.api_calls_used, 4)
    assert.equal('monthly_cost' in totals, false)
  })
  it('has nothing to group for an empty answer', () => {
    assert.deepStrictEqual(groupResults([]), [])
    assert.equal(resultTotals([]).found, 0)
  })
})

describe('website check', () => {
  const prospect = (country = null) => ({ id: 'p', country })
  it('says what was filled', () => {
    const o = websiteOutcome({ filled: ['contact_email', 'contact_phone'], reason: null, pages_read: 3, prospect: prospect('IN') })
    assert.equal(o.tone, 'success')
    assert.match(o.text, /Found an email and a phone number on the website and saved them \(3 pages read\)/)
    assert.equal(o.suggestCountry, null)
  })
  it('says why nothing was filled, for every reason, in plain words', () => {
    for (const code of WEBSITE_REASONS_LISTED) {
      const o = websiteOutcome({ filled: [], reason: code, pages_read: 0, prospect: prospect('IN') })
      assert.match(o.text, /^Nothing was filled in/)
      assert.ok(o.text.length > 40, code)
      assert.doesNotMatch(o.text, /[a-z]+_[a-z_]+/, code)
    }
    assert.equal(websiteOutcome({ filled: [], reason: 'already_has_contact', prospect: prospect('IN') }).tone, 'info')
    assert.match(websiteOutcome({ filled: [], reason: 'something_new', prospect: prospect('IN') }).text, /don’t have words/)
  })
  it('suggests the guessed country only when the prospect has none, and never sets it', () => {
    assert.equal(websiteOutcome({ filled: [], reason: 'country_rule', country_guess: 'in', prospect: prospect(null) }).suggestCountry, 'IN')
    assert.equal(websiteOutcome({ filled: [], reason: 'no_contact_found', country_guess: 'IN', prospect: prospect('GB') }).suggestCountry, null)
    assert.equal(websiteOutcome({ filled: [], reason: 'no_contact_found', country_guess: null, prospect: prospect(null) }).suggestCountry, null)
    assert.match(websiteOutcome({ filled: [], reason: 'country_rule', prospect: prospect(null) }).text, /Set the country, then check again/)
  })
})

describe('people at a company', () => {
  it('knows a company or website prospect, and its site', () => {
    assert.equal(isCompanyProspect({ kind: 'company' }), true)
    assert.equal(isCompanyProspect({ kind: 'domain' }), true)
    assert.equal(isCompanyProspect({ kind: 'person' }), false)
    assert.equal(companySite({ website: 'https://acme.com', domain: 'x.com' }), 'https://acme.com')
    assert.equal(companySite({ website: null, domain: 'x.com' }), 'x.com')
    assert.equal(companySite({}), '')
  })
  it('builds the free search by domain, and the paid name search, as the server takes them', () => {
    assert.deepStrictEqual(peopleSearchBody({ titles: 'Founder, CEO', seniorities: ['owner'], domain: 'acme.com', page: 2 }), {
      page: 2, per_page: 25, person_seniorities: ['owner'], person_titles: ['Founder', 'CEO'], domain: 'acme.com',
    })
    const byName = peopleSearchBody({ byName: true })
    assert.equal(byName.search_companies_by_name, true)
    assert.equal('domain' in byName, false)
    assert.equal(peopleSearchBody({ domain: '  ' }).domain, undefined)
  })
  it('takes a typed website only when it is a domain', () => {
    assert.equal(typedDomain('https://www.Acme.com/about'), 'acme.com')
    assert.equal(typedDomain('acme'), '')
    assert.equal(typedDomain(''), '')
  })
})

describe('credit use labels', () => {
  it('names each kind of Apollo use, and reads sensibly for an unknown one', () => {
    assert.equal(creditUseLabel({ kind: 'company' }), 'Company search')
    assert.equal(creditUseLabel({ kind: 'email' }), 'Email reveal')
    assert.equal(creditUseLabel({ kind: 'mobile' }), 'Mobile reveal')
    assert.equal(creditUseLabel({ lead_id: 'x', kind: 'email' }), 'Find contact on a lead')
    assert.equal(creditUseLabel({ kind: 'something_new' }), 'Apollo use')
    assert.equal(creditUseLabel({}), 'Apollo use')
  })
})
