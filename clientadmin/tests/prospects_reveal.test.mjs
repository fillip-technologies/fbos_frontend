// Reveals and what they cost: the question before spending, what each answer means, the polling plan,
// the words for errors, the Find contact answer, and the links made from outside values.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  POLL_MAX_ATTEMPTS, creditQuestion, errorMeta, findContactOutcome, mailHref, mobileState, paidOutcomeUnknown, pollDelayMs, pollPlan,
  prospectErrorMessage, revealOutcome, safeWebUrl, telHref, utcDate,
} from '../src/features/prospects/rules.js'

const rule = (r, country = 'IN') => ({ country, rule: r, origin: 'default' })
const prospect = (over = {}) => ({ id: 'p1', country: 'IN', country_rule: rule('email_allowed'), contact_email: null, contact_phone: null, phone_status: null, ...over })
const apiError = (code, meta, status = 409) => ({ code, status, details: { detail: { code, message: 'x', status, meta } } })

describe('creditQuestion', () => {
  const usage = { limit: 1000, spent: 300, held: 20, remaining: 680 }
  it('states the cost and what remains this month', () => {
    const q = creditQuestion('email', usage)
    assert.match(q.text, /costs 1 credit/)
    assert.match(q.text, /680 of 1,000 credits remain this month \(20 on hold\)/)
    assert.equal(q.canAfford, true)
  })
  it('says a mobile costs up to 9', () => {
    const q = creditQuestion('mobile', usage)
    assert.match(q.text, /up to 9 credits/)
    assert.equal(q.needed, 9)
  })
  it('refuses when fewer credits remain than the reveal could cost', () => {
    assert.equal(creditQuestion('mobile', { ...usage, remaining: 8 }).canAfford, false)
    assert.equal(creditQuestion('email', { ...usage, remaining: 1 }).canAfford, true)
    assert.equal(creditQuestion('email', { ...usage, remaining: 0 }).canAfford, false)
  })
  it('still states the cost when what remains could not be read', () => {
    const q = creditQuestion('find', null)
    assert.match(q.text, /costs 1 credit/)
    assert.equal(q.canAfford, true)
  })
})

describe('revealOutcome: email', () => {
  it('reports an email found', () => {
    const o = revealOutcome('email', { prospect: prospect({ contact_email: 'a@acme.com' }), credits_spent: 1, contact_stored: true })
    assert.equal(o.tone, 'success')
    assert.match(o.text, /Email revealed\. 1 credit used\./)
  })
  it('says nothing was charged when it was revealed before', () => {
    const o = revealOutcome('email', { prospect: prospect({ contact_email: 'a@acme.com' }), already_revealed: true })
    assert.equal(o.tone, 'info')
    assert.match(o.text, /nothing was charged/)
  })
  it('says nothing was charged when Apollo has no email (not_found)', () => {
    const o = revealOutcome('email', { prospect: prospect(), credits_spent: 0 })
    assert.match(o.text, /no email for this person\. Nothing was charged/)
  })
  it('says a credit was used when Apollo knows the person but has no email', () => {
    const o = revealOutcome('email', { prospect: prospect(), credits_spent: 1 })
    assert.equal(o.tone, 'warning')
    assert.match(o.text, /no email for them\. 1 credit used/)
  })
  it('explains an email withheld by the country rule, with its cost', () => {
    const o = revealOutcome('email', { prospect: prospect({ country: 'DE', country_rule: rule('blocked', 'DE') }), credits_spent: 1, contact_stored: false, withheld_reason: 'country_rule' })
    assert.equal(o.tone, 'warning')
    assert.match(o.text, /not saved: Germany doesn’t allow email\. 1 credit used/)
  })
  it('explains an email withheld by the do-not-contact list', () => {
    const o = revealOutcome('email', { prospect: prospect(), credits_spent: 1, contact_stored: false, withheld_reason: 'do_not_contact' })
    assert.match(o.text, /do-not-contact list/)
  })
  it('says when Apollo changed the country, and what the rule is now', () => {
    const o = revealOutcome('email', { prospect: prospect({ contact_email: 'a@acme.de', country: 'DE', country_rule: rule('blocked', 'DE') }), credits_spent: 1, country_changed: true })
    assert.match(o.text, /different country, so it is now Germany \(Blocked\)/)
  })
})

describe('revealOutcome: mobile', () => {
  it('says Apollo is looking, and that credits are on hold', () => {
    const o = revealOutcome('mobile', { prospect: prospect({ phone_status: 'pending' }), phone_status: 'pending', retry_after_seconds: 10 })
    assert.equal(o.tone, 'info')
    assert.match(o.text, /looking for the number/)
    assert.match(o.text, /9 credits are on hold/)
  })
  it('reports a number found, and what it cost', () => {
    const o = revealOutcome('mobile', { prospect: prospect({ contact_phone: '+919876543210', phone_status: 'revealed' }), phone_status: 'revealed', credits_spent: 9 })
    assert.match(o.text, /Mobile revealed\. 9 credits used/)
  })
  it('says not_found plainly, with the one credit that was used', () => {
    const o = revealOutcome('mobile', { prospect: prospect({ phone_status: 'not_found' }), phone_status: 'not_found', credits_spent: 1 })
    assert.match(o.text, /no mobile number for this person\. 1 credit used/)
  })
  it('explains a failed result and who can settle it', () => {
    const o = revealOutcome('mobile', { prospect: prospect({ phone_status: 'failed' }), phone_status: 'failed' })
    assert.equal(o.tone, 'warning')
    assert.match(o.text, /stay on hold until a manager/)
  })
  it('explains a number that was found but withheld', () => {
    const o = revealOutcome('mobile', { prospect: prospect({ phone_status: 'withheld' }), phone_status: 'withheld', credits_spent: 9, contact_stored: false, withheld_reason: 'country_rule' })
    assert.match(o.text, /not saved/)
    assert.match(o.text, /9 credits used/)
  })
  it('reads a mobile started earlier from the prospect', () => {
    assert.equal(mobileState(prospect({ contact_phone: '+9198' })), 'revealed')
    assert.equal(mobileState(prospect({ phone_status: 'pending' })), 'pending')
    assert.equal(mobileState(prospect()), null)
  })
})

describe('polling a mobile', () => {
  it('waits the time the server suggested, kept between 3 and 60 seconds', () => {
    assert.equal(pollDelayMs(10), 10_000)
    assert.equal(pollDelayMs(1), 3_000)
    assert.equal(pollDelayMs(600), 60_000)
    assert.equal(pollDelayMs(undefined), 8_000)
    assert.equal(pollDelayMs(0), 8_000)
    assert.equal(pollDelayMs('soon'), 8_000)
  })
  it('keeps polling while pending, with the suggested wait', () => {
    assert.deepStrictEqual(pollPlan('pending', 12, 1), { wait: true, gaveUp: false, delayMs: 12_000 })
  })
  it('stops when the answer is final', () => {
    for (const status of ['revealed', 'not_found', 'failed', 'withheld']) assert.deepStrictEqual(pollPlan(status, undefined, 1), { wait: false, gaveUp: false }, status)
  })
  it('gives up after the cap, so the person can check again later', () => {
    assert.equal(pollPlan('pending', 5, POLL_MAX_ATTEMPTS - 1).wait, true)
    assert.deepStrictEqual(pollPlan('pending', 5, POLL_MAX_ATTEMPTS), { wait: false, gaveUp: true })
  })
})

describe('prospectErrorMessage', () => {
  it('names the country and the rule when a country is blocked', () => {
    const msg = prospectErrorMessage(apiError('COUNTRY_BLOCKED', { country: 'DE', rule: 'blocked', action: 'reveal an email' }))
    assert.match(msg, /Germany isn’t cleared for this \(Blocked\)/)
  })
  it('says an unknown country is not cleared', () => {
    assert.match(prospectErrorMessage(apiError('COUNTRY_BLOCKED', { country: null, rule: 'blocked' })), /An unknown country isn’t cleared/)
  })
  it('gives the month’s numbers when the credit limit is reached', () => {
    const msg = prospectErrorMessage(apiError('CREDIT_LIMIT_REACHED', { limit: 1000, used: 996, needed: 9 }))
    assert.match(msg, /996 of 1,000 used or on hold, and 9 needed\. Nothing was charged/)
  })
  it('says how long to wait when Apollo limits requests', () => {
    assert.match(prospectErrorMessage(apiError('APOLLO_RATE_LIMITED', { retry_after_seconds: 30 }, 429)), /Try again in 30 seconds/)
    assert.match(prospectErrorMessage(apiError('APOLLO_RATE_LIMITED', { retry_after_seconds: 120 }, 429)), /about 2 minutes/)
    assert.match(prospectErrorMessage(apiError('APOLLO_RATE_LIMITED', {}, 429)), /about a minute/)
  })
  it('covers Apollo not set up and out of credits', () => {
    assert.match(prospectErrorMessage(apiError('APOLLO_NOT_CONFIGURED', undefined, 503)), /isn’t set up/)
    assert.match(prospectErrorMessage(apiError('APOLLO_OUT_OF_CREDITS', undefined, 502)), /no credits left/)
  })
  it('says whether a timeout may have been charged', () => {
    assert.match(prospectErrorMessage(apiError('APOLLO_TIMEOUT', { charge_unknown: true }, 504)), /not known yet, so they stay on hold/)
    assert.match(prospectErrorMessage(apiError('APOLLO_UNAVAILABLE', { charge_unknown: false }, 502)), /Nothing was charged/)
    assert.equal(paidOutcomeUnknown(apiError('APOLLO_TIMEOUT', { charge_unknown: true }, 504)), true)
    assert.equal(paidOutcomeUnknown(apiError('APOLLO_RATE_LIMITED', { retry_after_seconds: 3 }, 429)), false)
  })
  it('words the other prospect errors, and leaves unknown ones to the usual wording', () => {
    assert.match(prospectErrorMessage(apiError('REVEAL_IN_PROGRESS')), /already running/)
    assert.match(prospectErrorMessage(apiError('DO_NOT_CONTACT', { entries: [] })), /do-not-contact/)
    assert.match(prospectErrorMessage(apiError('CONFLICTING_LOCATION', { location: 'Paris, France', country: 'India' }, 422)), /“Paris, France” is in a different country/)
    assert.equal(prospectErrorMessage(apiError('SOMETHING_ELSE')), null)
    assert.equal(prospectErrorMessage(null), null)
  })
  it('never shows an internal term', () => {
    const codes = ['PROSPECT_NOT_FOUND', 'PROSPECT_NOT_OWNER', 'PROSPECT_ASSIGNEE_NOT_ALLOWED', 'PROSPECT_MATCHES_FOUND', 'PROSPECT_NOT_REVEALABLE', 'PROSPECT_REJECTED', 'REVEAL_IN_PROGRESS', 'REVEAL_STILL_PENDING',
      'FREE_MAIL_DOMAIN', 'APOLLO_AUTH_FAILED', 'APOLLO_REJECTED_REQUEST', 'FIND_CONTACT_NEEDS_DETAILS', 'FIND_CONTACT_NOTHING_TO_FILL', 'CREDIT_USE_TOO_RECENT', 'COUNTRY_NOT_SUPPORTED']
    for (const code of codes) assert.doesNotMatch(prospectErrorMessage(apiError(code)), /ETag|source_ref|provider|reservation|If-Match/i, code)
  })
  it('reads an error’s facts from either error shape', () => {
    assert.deepStrictEqual(errorMeta({ details: { detail: { meta: { a: 1 } } } }), { a: 1 })
    assert.deepStrictEqual(errorMeta({ details: { meta: { b: 2 } } }), { b: 2 })
    assert.deepStrictEqual(errorMeta({}), {})
  })
})

describe('findContactOutcome', () => {
  it('lists what was filled, and the cost', () => {
    const o = findContactOutcome({ filled: ['contact_email', 'company_name'], credits_spent: 1 })
    assert.equal(o.tone, 'success')
    assert.match(o.text, /Filled in: email, company\. 1 credit used/)
  })
  it('says why nothing was filled', () => {
    assert.match(findContactOutcome({ filled: [], credits_spent: 1, not_filled_reason: 'do_not_contact' }).text, /do-not-contact list, so it was not saved/)
    assert.match(findContactOutcome({ filled: [], credits_spent: 1, not_filled_reason: 'nothing_found' }).text, /found nothing to add\. 1 credit used/)
    assert.match(findContactOutcome({ filled: [], credits_spent: 0, already_searched: true }).text, /searched before.*nothing was charged/)
  })
})

describe('safeWebUrl', () => {
  it('links http and https, and reads a bare domain as https', () => {
    assert.equal(safeWebUrl('https://acme.com/about'), 'https://acme.com/about')
    assert.equal(safeWebUrl('http://acme.co.uk'), 'http://acme.co.uk/')
    assert.equal(safeWebUrl('acme.com'), 'https://acme.com/')
    assert.equal(safeWebUrl('www.acme.com/contact'), 'https://www.acme.com/contact')
  })
  it('never links anything else', () => {
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>', 'vbscript:x', 'ftp://acme.com', 'file:///etc/passwd', 'mailto:a@b.co', '//evil.com', 'https://', 'not a url', '', null, undefined, 'localhost', 'https://localhost']) {
      assert.equal(safeWebUrl(bad), null, String(bad))
    }
  })
})

describe('mailHref and telHref', () => {
  it('links a plain address and a plain number', () => {
    assert.equal(mailHref('asha@acme.com'), 'mailto:asha@acme.com')
    assert.equal(telHref('+91 98765 43210'), 'tel:+919876543210')
    assert.equal(telHref('(020) 2345 6789'), 'tel:02023456789')
  })
  it('does not link anything that could carry more than an address or a number', () => {
    for (const bad of ['a@b.co?subject=x&bcc=evil@x.co', 'a@b.co,evil@x.co', 'x y@b.co', 'a@b', '', null]) assert.equal(mailHref(bad), null, String(bad))
    for (const bad of ['123', '+91 98765 abc', 'tel:+9198765', '999999999999999999', '', null]) assert.equal(telHref(bad), null, String(bad))
  })
})

describe('utcDate', () => {
  it('reads the backend’s zone-less times as UTC', () => {
    assert.equal(utcDate('2026-12-23T10:00:00').toISOString(), '2026-12-23T10:00:00.000Z')
    assert.equal(utcDate('2026-12-23T10:00:00Z').toISOString(), '2026-12-23T10:00:00.000Z')
    assert.equal(utcDate('2026-12-23T15:30:00+05:30').toISOString(), '2026-12-23T10:00:00.000Z')
    assert.equal(utcDate(null), null)
    assert.equal(utcDate('garbage'), null)
  })
})
