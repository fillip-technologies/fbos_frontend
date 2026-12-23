// The prospect list's filters and what they send, the bulk change's refusals, the Apollo search form,
// and the settings lists (features/prospects/rules.js).
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  EMPTY_SEARCH, NO_FILTERS, bulkFailures, countryName, doNotContactBody, filterDoNotContact, filtersFromSearch, filtersToSearch,
  formFromFilters, hasFilters, isStuck, listParams, personName, savePicks, searchFilters, searchIsEmpty, searchWarning, sortRules,
  splitList, domainOf,
} from '../src/features/prospects/rules.js'

const UUID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'

describe('filtersFromSearch', () => {
  it('reads every filter, the page and the page size from the address', () => {
    const { filters, page, size } = filtersFromSearch(`?q=acme&status=shortlisted&source=apollo&country=in&owner=${UUID}&contact=yes&page=3&size=50`)
    assert.deepStrictEqual(filters, { q: 'acme', status: 'shortlisted', source: 'apollo', country: 'IN', owner: UUID, contact: 'yes' })
    assert.equal(page, 3)
    assert.equal(size, 50)
  })
  it('starts plain when the address says nothing', () => {
    assert.deepStrictEqual(filtersFromSearch(''), { filters: NO_FILTERS, page: 1, size: 25 })
  })
  it('drops what it does not know instead of sending it', () => {
    const { filters, page, size } = filtersFromSearch('?status=weird&source=google&country=India&owner=nobody&contact=maybe&page=-2&size=7')
    assert.deepStrictEqual(filters, NO_FILTERS)
    assert.equal(page, 1)
    assert.equal(size, 25)
  })
  it('keeps "unknown" as the country', () => {
    assert.equal(filtersFromSearch('?country=UNKNOWN').filters.country, 'unknown')
  })
})

describe('filtersToSearch', () => {
  it('writes only what is set, so the plain list has a plain address', () => {
    assert.equal(filtersToSearch(NO_FILTERS).toString(), '')
    assert.equal(filtersToSearch({ ...NO_FILTERS, status: 'new', country: 'unknown' }, 2, 100).toString(), 'status=new&country=unknown&page=2&size=100')
  })
  it('reads back what it wrote', () => {
    const filters = { q: 'a b&c', status: 'rejected', source: 'colorado', country: 'GB', owner: UUID, contact: 'no' }
    assert.deepStrictEqual(filtersFromSearch(filtersToSearch(filters, 4, 50)), { filters, page: 4, size: 50 })
  })
  it('knows when a filter is on', () => {
    assert.equal(hasFilters(NO_FILTERS), false)
    assert.equal(hasFilters({ ...NO_FILTERS, q: 'x' }), true)
  })
})

describe('listParams', () => {
  it('sends the filters under the API’s names', () => {
    assert.deepStrictEqual(
      listParams({ q: 'acme', status: 'new', source: 'apollo', country: 'IN', owner: UUID, contact: 'yes' }, 2, 50),
      { page: 2, limit: 50, q: 'acme', status: 'new', source: 'apollo', country: 'IN', owner_user_id: UUID, has_contact: 'true' },
    )
  })
  it('sends "no contact" as false, and "unknown" as it is', () => {
    const p = listParams({ ...NO_FILTERS, contact: 'no', country: 'unknown' }, 1, 25)
    assert.equal(p.has_contact, 'false')
    assert.equal(p.country, 'unknown')
  })
  it('does not send a one-letter search or empty filters', () => {
    assert.deepStrictEqual(listParams({ ...NO_FILTERS, q: 'a' }, 1, 25), { page: 1, limit: 25 })
  })
})

describe('bulkFailures', () => {
  const rows = [{ id: 'p1', company_name: 'Acme Ltd' }, { id: 'p2', contact_name: 'Asha Rao' }]
  const refused = (prospects) => ({ code: 'PROSPECTS_NOT_UPDATABLE', details: { detail: { code: 'PROSPECTS_NOT_UPDATABLE', meta: { prospects } } } })
  it('names each prospect that stopped the change and why', () => {
    assert.deepStrictEqual(
      bulkFailures(refused([{ id: 'p1', reason: 'already_a_lead' }, { id: 'p2', reason: 'handled_by_someone_else' }, { id: 'p9', reason: 'not_found' }]), rows),
      [
        { id: 'p1', name: 'Acme Ltd', why: 'it is already a lead' },
        { id: 'p2', name: 'Asha Rao', why: 'someone else handles it' },
        { id: 'p9', name: 'A prospect that is no longer in this list', why: 'it no longer exists' },
      ],
    )
  })
  it('says nothing for any other error', () => {
    assert.deepStrictEqual(bulkFailures({ code: 'VERSION_CONFLICT' }, rows), [])
    assert.deepStrictEqual(bulkFailures(refused('nope'), rows), [])
    assert.deepStrictEqual(bulkFailures(null, rows), [])
  })
})

describe('countryName', () => {
  it('names a country, and says Unknown for none', () => {
    assert.equal(countryName('IN'), 'India')
    assert.equal(countryName('gb'), 'United Kingdom')
    assert.equal(countryName(null), 'Unknown')
    assert.equal(countryName(''), 'Unknown')
  })
})

describe('the Apollo search form', () => {
  it('splits typed lists on commas and new lines, without repeats', () => {
    assert.deepStrictEqual(splitList('Founder, CEO\nfounder ;  Head of sales,'), ['Founder', 'CEO', 'Head of sales'])
    assert.deepStrictEqual(splitList(''), [])
  })
  it('reads a domain out of what was pasted', () => {
    assert.equal(domainOf('https://www.Acme.com/about?x=1'), 'acme.com')
    assert.equal(domainOf('acme.co.uk'), 'acme.co.uk')
    assert.equal(domainOf('not a domain'), '')
    assert.equal(domainOf('javascript:alert(1)'), '')
  })
  it('sends only what was filled', () => {
    assert.deepStrictEqual(searchFilters(EMPTY_SEARCH), {})
    assert.deepStrictEqual(
      searchFilters({ country: 'in', cities: 'Pune, Mumbai', titles: 'Founder', seniorities: ['founder', 'c_suite'], sizes: ['11,20'], websites: 'https://acme.com/x, acme.com', keywords: ' solar ' }),
      {
        country: 'IN', person_locations: ['Pune', 'Mumbai'], person_titles: ['Founder'], person_seniorities: ['founder', 'c_suite'],
        organization_num_employees_ranges: ['11,20'], q_organization_domains_list: ['acme.com'], q_keywords: 'solar',
      },
    )
  })
  it('knows an empty search, and warns when there is no country', () => {
    assert.equal(searchIsEmpty(EMPTY_SEARCH), true)
    assert.equal(searchIsEmpty({ ...EMPTY_SEARCH, keywords: 'x' }), false)
    assert.match(searchWarning({ ...EMPTY_SEARCH, titles: 'CEO' }), /unknown country/)
    assert.equal(searchWarning({ ...EMPTY_SEARCH, country: 'IN' }), null)
  })
  it('fills the form again from a saved search', () => {
    const form = { country: 'GB', cities: 'London, Leeds', titles: 'CEO', seniorities: ['owner'], sizes: ['1,10'], websites: 'acme.com', keywords: 'solar' }
    assert.deepStrictEqual(formFromFilters(searchFilters(form)), form)
    assert.deepStrictEqual(formFromFilters(null ?? undefined), EMPTY_SEARCH)
    assert.deepStrictEqual(formFromFilters({ person_titles: 'oops' }), EMPTY_SEARCH)
  })
  it('sends picked people as the save call takes them, without what it refuses', () => {
    const results = [
      { apollo_id: 'a1', first_name: 'Asha', last_name_obfuscated: 'Ra***', title: 'CEO', organization_name: 'Acme', has_email: true, has_direct_phone: false, prospect_id: null },
      { apollo_id: 'a2', first_name: 'Bo', prospect_id: 'p-saved' },
      { apollo_id: 'a3', first_name: 'Cy' },
    ]
    const picks = savePicks(results, new Set(['a1', 'a2']))
    assert.deepStrictEqual(picks, [
      { apollo_id: 'a1', first_name: 'Asha', last_name_obfuscated: 'Ra***', title: 'CEO', organization_name: 'Acme', has_email: true, has_direct_phone: false },
    ])
    assert.ok(!('prospect_id' in picks[0]))
  })
  it('names a person from the parts Apollo gives', () => {
    assert.equal(personName({ first_name: 'Asha', last_name_obfuscated: 'Ra***' }), 'Asha Ra***')
    assert.equal(personName({}), 'Name hidden')
  })
})

describe('settings lists', () => {
  it('sends only the do-not-contact details that were given', () => {
    assert.deepStrictEqual(doNotContactBody({ email: ' a@b.co ', phone: '', domain: '', reason: 'asked us' }), { email: 'a@b.co', reason: 'asked us' })
    assert.deepStrictEqual(doNotContactBody({ email: '', phone: '', domain: '', reason: 'only a reason' }), {})
    assert.deepStrictEqual(doNotContactBody({ phone: '+91 98765 43210', domain: 'acme.com' }), { phone: '+91 98765 43210', domain: 'acme.com' })
  })
  it('searches the do-not-contact list in the page', () => {
    const list = [
      { id: '1', kind: 'email', value: 'asha@acme.com', reason: 'Replied STOP' },
      { id: '2', kind: 'domain', value: 'bigco.in', reason: null },
    ]
    assert.deepStrictEqual(filterDoNotContact(list, 'ASHA').map((e) => e.id), ['1'])
    assert.deepStrictEqual(filterDoNotContact(list, 'stop').map((e) => e.id), ['1'])
    assert.deepStrictEqual(filterDoNotContact(list, 'website').map((e) => e.id), ['2'])
    assert.deepStrictEqual(filterDoNotContact(list, '  '), list)
  })
  it('lists the country rules by country name', () => {
    assert.deepStrictEqual(sortRules([{ country: 'US' }, { country: 'IN' }, { country: 'GB' }]).map((r) => r.country), ['IN', 'GB', 'US'])
  })
  it('calls a hold stuck only after five minutes without an answer', () => {
    const now = Date.parse('2026-12-23T10:10:00Z')
    assert.equal(isStuck({ status: 'reserved', created_at: '2026-12-23T10:04:00' }, now), true)
    assert.equal(isStuck({ status: 'reserved', created_at: '2026-12-23T10:06:00' }, now), false)
    assert.equal(isStuck({ status: 'settled', created_at: '2026-12-23T09:00:00' }, now), false)
    assert.equal(isStuck({ status: 'reserved', created_at: '2026-12-23T10:04:00Z' }, now), true)
    assert.equal(isStuck({ status: 'reserved', created_at: null }, now), false)
  })
})
