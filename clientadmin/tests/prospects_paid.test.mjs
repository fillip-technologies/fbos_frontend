// Paid calls that end without a clear answer, the Find contact answers, and the Find people save/search guards.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  badWebsites, findContactOutcome, groupPicksByCountry, paidErrorMessage, paidOutcomeUnknown, prospectErrorMessage, searchProblem, searchFilters, EMPTY_SEARCH,
} from '../src/features/prospects/rules.js'

const err = (code, status, meta) => ({ code, status, details: meta ? { detail: { code, status, meta } } : undefined })

describe('paidOutcomeUnknown', () => {
  it('is unknown when the server says the charge is unknown', () => {
    assert.equal(paidOutcomeUnknown(err('APOLLO_TIMEOUT', 504, { charge_unknown: true })), true)
    assert.equal(paidOutcomeUnknown(err('APOLLO_UNEXPECTED_RESPONSE', 502, { charge_unknown: true, upstream_status: 500 })), true)
  })
  it('is unknown when the connection failed', () => {
    assert.equal(paidOutcomeUnknown(err('NETWORK_ERROR', 0)), true)
  })
  it('is unknown when the answer has no backend code (gateway 502/503/504, HTML, a body that broke off)', () => {
    assert.equal(paidOutcomeUnknown(err(undefined, 502)), true)
    assert.equal(paidOutcomeUnknown(err(undefined, 503)), true)
    assert.equal(paidOutcomeUnknown(err(undefined, 504)), true)
    assert.equal(paidOutcomeUnknown(err('', 200)), true)
    assert.equal(paidOutcomeUnknown(new TypeError('body stream broke off')), true)
    assert.equal(paidOutcomeUnknown({ code: undefined }), true)
  })
  it('is unknown on a 5xx whose code does not say nothing was charged', () => {
    assert.equal(paidOutcomeUnknown(err('INTERNAL_SERVER_ERROR', 500)), true)
    assert.equal(paidOutcomeUnknown(err('SERVICE_UNAVAILABLE', 503)), true)
    assert.equal(paidOutcomeUnknown(err('SOMETHING_NEW', 502)), true)
  })
  it('is not unknown when a known error says nothing was charged', () => {
    assert.equal(paidOutcomeUnknown(err('APOLLO_TIMEOUT', 504, { charge_unknown: false })), false)
    assert.equal(paidOutcomeUnknown(err('APOLLO_UNAVAILABLE', 502, { charge_unknown: false })), false)
    assert.equal(paidOutcomeUnknown(err('APOLLO_NOT_CONFIGURED', 503)), false)
    assert.equal(paidOutcomeUnknown(err('APOLLO_AUTH_FAILED', 502)), false)
    assert.equal(paidOutcomeUnknown(err('APOLLO_OUT_OF_CREDITS', 502)), false)
  })
  it('does not treat an Apollo timeout without the flag as safe', () => {
    assert.equal(paidOutcomeUnknown(err('APOLLO_TIMEOUT', 504)), true)
  })
  it('is not unknown for refusals made before anything was asked', () => {
    assert.equal(paidOutcomeUnknown(err('COUNTRY_BLOCKED', 409, { country: 'DE', rule: 'blocked' })), false)
    assert.equal(paidOutcomeUnknown(err('CREDIT_LIMIT_REACHED', 409, { limit: 10, used: 10, needed: 1 })), false)
    assert.equal(paidOutcomeUnknown(err('APOLLO_RATE_LIMITED', 429, { retry_after_seconds: 20 })), false)
    assert.equal(paidOutcomeUnknown(err('VALIDATION_ERROR', 422)), false)
    assert.equal(paidOutcomeUnknown(null), false)
  })
})

describe('paidErrorMessage', () => {
  it('uses the specific words when there are some', () => {
    assert.match(paidErrorMessage(err('APOLLO_TIMEOUT', 504, { charge_unknown: true })), /not known yet/)
    assert.match(paidErrorMessage(err('COUNTRY_BLOCKED', 409, { country: 'DE', rule: 'blocked' })), /Nothing was charged/)
  })
  it('says the cost is not known when there was no clear answer', () => {
    assert.match(paidErrorMessage(err(undefined, 502)), /can’t tell whether credits were used/)
    assert.match(paidErrorMessage(err('INTERNAL_SERVER_ERROR', 500)), /stay on hold/)
  })
  it('stays out of the way for a plain refusal', () => {
    assert.equal(paidErrorMessage(err('SOMETHING_ELSE', 422)), null)
  })
  it('keeps the setup name consistent', () => {
    for (const e of [err('COUNTRY_BLOCKED', 409, { country: 'DE', rule: 'blocked' })]) assert.doesNotMatch(prospectErrorMessage(e), /Prospecting settings/)
    assert.doesNotMatch(findContactOutcome({ filled: [], credits_spent: 1, not_filled_reason: 'country_rule' }).text, /settings/)
  })
})

describe('Find contact and the lead’s country rule', () => {
  it('explains a refusal before anything was asked, naming the country', () => {
    const msg = prospectErrorMessage(err('COUNTRY_BLOCKED', 409, { country: 'DE', rule: 'blocked', action: 'email' }))
    assert.match(msg, /Germany isn’t cleared/)
    assert.match(msg, /Nothing was charged/)
  })
  it('explains a contact found in a country that does not allow email (credit spent, nothing saved)', () => {
    const o = findContactOutcome({ filled: [], credits_spent: 1, not_filled_reason: 'country_rule' })
    assert.equal(o.tone, 'warning')
    assert.match(o.text, /country where the rule doesn’t allow email, so it was not saved\. 1 credit used/)
  })
})

describe('Find people: websites', () => {
  it('names the entries that are not websites', () => {
    assert.deepStrictEqual(badWebsites({ websites: 'acme.com, acme, https://beta.co/x; localhost' }), ['acme', 'localhost'])
    assert.match(searchProblem({ websites: 'acme' }), /“acme” isn’t a website/)
    assert.match(searchProblem({ websites: 'acme, foo' }), /“acme”, “foo” aren’t websites/)
  })
  it('has no problem when all are websites or none are typed', () => {
    assert.equal(searchProblem({ websites: 'acme.com, www.beta.co' }), null)
    assert.equal(searchProblem({ websites: '' }), null)
    assert.equal(searchProblem({ ...EMPTY_SEARCH, country: 'IN' }), null)
    assert.deepStrictEqual(searchFilters({ ...EMPTY_SEARCH, websites: 'acme.com' }).q_organization_domains_list, ['acme.com'])
  })
})

describe('Find people: picks keep the country they were found under', () => {
  const row = (id, extra = {}) => ({ apollo_id: id, first_name: 'A', last_name_obfuscated: 'B**', title: 'Founder', organization_name: 'X', has_email: true, has_direct_phone: false, ...extra })
  it('saves each country’s people with that country', () => {
    const groups = groupPicksByCountry([
      { person: row('1'), country: 'DE' },
      { person: row('2'), country: 'IN' },
      { person: row('3'), country: 'DE' },
    ])
    assert.deepStrictEqual(groups.map((g) => [g.country, g.people.map((p) => p.apollo_id)]), [['DE', ['1', '3']], ['IN', ['2']]])
  })
  it('keeps "no country" as null, never as another search’s country', () => {
    const groups = groupPicksByCountry([{ person: row('1'), country: null }, { person: row('2'), country: 'IN' }])
    assert.deepStrictEqual(groups.map((g) => g.country), [null, 'IN'])
  })
  it('strips what the save refuses (prospect_id)', () => {
    const [g] = groupPicksByCountry([{ person: row('1', { prospect_id: null, extra: 1 }), country: 'IN' }])
    assert.deepStrictEqual(Object.keys(g.people[0]).sort(), ['apollo_id', 'first_name', 'has_direct_phone', 'has_email', 'last_name_obfuscated', 'organization_name', 'title'])
  })
})
