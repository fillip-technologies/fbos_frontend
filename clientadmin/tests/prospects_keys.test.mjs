import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  KEY_INFO, KEY_PROVIDERS, anyKeySaved, canCheckKey, checkErrorMessage, checkWords, hasLimit, keyBody, keyErrorMessage, keyFixWords, keyForm, keyProblems, keyRows, keySaved, keyState, removeWords, savedKeyMessage,
} from '../src/features/prospects/keys.js'
import { canEnrichLead } from '../src/features/prospects/enrich.js'
import { prospectActions, prospectErrorMessage } from '../src/features/prospects/rules.js'

const saved = { provider: 'apollo', configured: true, last4: '1234', monthly_limit: 1000, needs_reentry: false, updated_by: 'u1', updated_at: '2026-12-24T05:00:00' }

describe('provider keys', () => {
  it('describes the three providers, each with a use, a cost line and an https link', () => {
    assert.deepStrictEqual(KEY_PROVIDERS, ['apollo', 'opencorporates', 'companies_house'])
    for (const p of KEY_PROVIDERS) {
      assert.ok(KEY_INFO[p].use && KEY_INFO[p].cost && KEY_INFO[p].label)
      assert.match(KEY_INFO[p].url, /^https:\/\//)
      assert.ok(removeWords(p).length > 20)
    }
    assert.equal(hasLimit('apollo'), true)
    assert.equal(hasLimit('opencorporates'), true)
    assert.equal(hasLimit('companies_house'), false)
    assert.equal(canCheckKey('apollo'), true)
    assert.equal(canCheckKey('companies_house'), true)
    assert.equal(canCheckKey('opencorporates'), false)
  })
  it('words the saved message differently when a provider has no free check', () => {
    assert.equal(savedKeyMessage('opencorporates', true), 'The OpenCorporates key was saved. It is tried on the next run.')
    assert.equal(savedKeyMessage('apollo', true), 'The Apollo key was saved. Check that it works.')
    assert.equal(savedKeyMessage('companies_house', true), 'The Companies House (UK) key was saved. Check that it works.')
    assert.equal(savedKeyMessage('opencorporates', false), 'The limit was saved.')
  })
  it('says the state of a key, and never shows more than the last four characters', () => {
    assert.deepStrictEqual(keyState({ configured: false }), { tone: 'none', text: 'Not added' })
    assert.equal(keyState(saved).text, 'Saved, ends in 1234')
    assert.match(keyState({ ...saved, needs_reentry: true }).text, /can’t be read/)
    assert.equal(keyState(undefined).text, 'Not added')
  })
  it('always lists the three providers in order, even if the server leaves one out', () => {
    const rows = keyRows([{ ...saved, provider: 'companies_house' }])
    assert.deepStrictEqual(rows.map((r) => r.provider), KEY_PROVIDERS)
    assert.equal(rows[0].configured, false)
    assert.equal(keyRows(null).length, 3)
    assert.equal(anyKeySaved([saved]), true)
    assert.equal(anyKeySaved([{ ...saved, needs_reentry: true }]), false)
    assert.equal(anyKeySaved([]), false)
    assert.equal(anyKeySaved(undefined), false)
  })
  it('sends a new key trimmed, and the limit only when it changed', () => {
    assert.deepStrictEqual(keyBody('apollo', { key: '  abc123  ', limit: '1000' }, saved), { key: 'abc123' })
    assert.deepStrictEqual(keyBody('apollo', { key: 'abc123', limit: '2000' }, saved), { key: 'abc123', monthly_limit: 2000 })
  })
  it('sends a limit of 0, even when no limit was saved before', () => {
    assert.deepStrictEqual(keyBody('apollo', { key: '', limit: '0' }, { monthly_limit: 1000 }), { monthly_limit: 0 })
    assert.deepStrictEqual(keyBody('apollo', { key: '', limit: '0' }, { monthly_limit: null }), { monthly_limit: 0 })
    assert.equal(keyBody('apollo', { key: '', limit: '0' }, { monthly_limit: 0 }), null)
    assert.deepStrictEqual(keyForm({ monthly_limit: 0 }), { key: '', limit: '0' })
  })
  it('counts a key that can no longer be read as saved (configured false, needs_reentry true)', () => {
    const unreadable = { provider: 'apollo', configured: false, needs_reentry: true, last4: '1234', monthly_limit: 10 }
    assert.equal(keySaved(unreadable), true)
    assert.equal(keySaved({ configured: false, needs_reentry: false }), false)
    assert.equal(keySaved({ configured: true }), true)
    assert.match(keyState(unreadable).text, /can’t be read/)
    assert.equal(anyKeySaved([unreadable]), false)
  })
  it('leaves the key out of a limit-only save', () => {
    const body = keyBody('opencorporates', { key: '   ', limit: '800' }, { monthly_limit: 500 })
    assert.deepStrictEqual(body, { monthly_limit: 800 })
    assert.equal('key' in body, false)
  })
  it('sends nothing when nothing was typed or changed, and no limit for Companies House', () => {
    assert.equal(keyBody('apollo', { key: '', limit: '1000' }, saved), null)
    assert.equal(keyBody('companies_house', { key: '', limit: '5' }, {}), null)
    assert.deepStrictEqual(keyBody('companies_house', { key: 'k', limit: '5' }, {}), { key: 'k' })
  })
  it('starts the form empty: a saved key is never put back in the field', () => {
    assert.deepStrictEqual(keyForm(saved), { key: '', limit: '1000' })
    assert.deepStrictEqual(keyForm({ monthly_limit: null }), { key: '', limit: '' })
    assert.ok(!JSON.stringify(keyForm(saved)).includes('1234'))
  })
  it('catches a key with spaces inside, a key under 8 characters, and a bad limit', () => {
    assert.ok(keyProblems('apollo', { key: 'abc def' }).key)
    for (const short of ['a', '1234', '1234567', '  1234567  ']) {
      assert.match(keyProblems('apollo', { key: short }).key, /at least 8 characters/, short)
    }
    assert.deepStrictEqual(keyProblems('apollo', { key: ' abcdefgh ' }), {})
    assert.deepStrictEqual(keyProblems('apollo', { key: '' }), {})
    for (const bad of ['-5', '2.5', 'abc', '1e3']) assert.ok(keyProblems('apollo', { limit: bad }).limit, bad)
    assert.deepStrictEqual(keyProblems('apollo', { limit: '1000' }), {})
    assert.deepStrictEqual(keyProblems('apollo', { limit: '0' }), {}) // 0 means spend nothing
    assert.deepStrictEqual(keyProblems('companies_house', { limit: 'abc' }), {})
  })
  it('words every answer to "Check key", and an unknown answer sensibly', () => {
    for (const s of ['ok', 'refused', 'rate_limited', 'unavailable']) assert.ok(checkWords({ status: s }).text)
    assert.equal(checkWords({ status: 'ok' }).tone, 'success')
    assert.match(checkWords({ status: 'refused' }).text, /refused/)
    assert.match(checkWords({ status: 'rate_limited' }).text, /too many requests/)
    assert.match(checkWords({ status: 'unavailable' }).text, /can’t be reached/)
    assert.doesNotMatch(checkWords({ status: 'weird_new_thing' }).text, /weird_new_thing/)
    assert.ok(checkWords(undefined).text)
  })
  it('words a failed save without ever repeating the server’s text', () => {
    const leaky = { status: 422, message: 'bad key sk-SECRET-123', details: { detail: { message: 'sk-SECRET-123' } } }
    for (const e of [leaky, { status: 500, message: 'sk-SECRET-123' }, { status: 0, isNetworkError: true, message: 'sk-SECRET-123' }, { status: 403, message: 'sk-SECRET-123' }, { status: 404 }, { code: 'WHATEVER', message: 'sk-SECRET-123' }]) {
      assert.doesNotMatch(keyErrorMessage(e), /SECRET/)
      assert.ok(keyErrorMessage(e).length > 10)
    }
    assert.match(keyErrorMessage({ status: 503, code: 'ENCRYPTION_UNAVAILABLE' }), /isn’t ready to store keys.*encryption key/)
    assert.match(checkErrorMessage({ status: 409, code: 'KEY_CHECK_NOT_AVAILABLE' }), /no free check/i)
    assert.doesNotMatch(checkErrorMessage({ status: 409, code: 'KEY_CHECK_NOT_AVAILABLE' }), /Try again in a moment/)
    assert.match(checkErrorMessage({ status: 409, code: 'KEY_NOT_SAVED' }), /No usable key is saved/i)
    assert.doesNotMatch(checkErrorMessage({ status: 409, code: 'KEY_NOT_SAVED' }), /Try again in a moment/)
    assert.match(checkErrorMessage({ status: 500, message: 'sk-SECRET-123' }), /Try again in a moment/)
    assert.doesNotMatch(checkErrorMessage({ status: 500, message: 'sk-SECRET-123' }), /SECRET/)
    assert.equal(checkErrorMessage(null), null)
    assert.match(keyErrorMessage({ status: 409, code: 'KEY_CHECK_NOT_AVAILABLE' }), /no free check/i)
    assert.match(keyErrorMessage({ status: 409, code: 'KEY_NOT_SAVED' }), /No usable key is saved/i)
    assert.equal(keyErrorMessage(null), null)
  })
  it('points to Prospecting setup for managers, and to a person for everyone else', () => {
    assert.match(keyFixWords({ manage: true }), /Prospecting setup/)
    assert.match(keyFixWords({ manage: false }), /Ask someone who manages prospecting/)
  })
  it('no longer sends people to the server administrator for a missing key', () => {
    const caps = { write: true, writeLeads: true, manage: false }
    const reveal = prospectActions({ source: 'apollo', source_ref: 'x', status: 'shortlisted', email_revealed_at: null, country_rule: { rule: 'email_allowed' } }, caps, { apolloConfigured: false })
    for (const a of [reveal.revealEmail, canEnrichLead({ lead: {}, caps: { spend: true }, available: true, apolloConfigured: false, canEditDetails: true })]) {
      if (a.reason) assert.doesNotMatch(a.reason, /administrator|server/i)
    }
    assert.equal(canEnrichLead({ lead: {}, caps: { spend: true }, available: true, apolloConfigured: false, canEditDetails: true }).needsKey, true)
    for (const code of ['APOLLO_NOT_CONFIGURED', 'SOURCE_NOT_CONFIGURED']) {
      const words = prospectErrorMessage({ code, status: 409, details: { detail: { code, message: code, status: 409 } } })
      assert.match(words, /Prospecting setup/)
      assert.doesNotMatch(words, /administrator/)
    }
  })
})
