import assert from 'node:assert/strict'
import test from 'node:test'
import { hasSegmentFilter, marketOf, matchesSegment, sectorOf } from '../src/features/customers/segments.js'

const bihar = { client_type: 'company', state_code: '10', billing_address: { country: 'IN' } }
const gov = { client_type: 'government', state_code: '9', billing_address: null }
const abroad = { client_type: 'company', state_code: null, billing_address: { country: 'ae' } }

test('sector and market follow the customer record', () => {
  assert.equal(sectorOf(bihar), 'private')
  assert.equal(sectorOf(gov), 'government')
  assert.equal(marketOf(bihar), 'india')
  assert.equal(marketOf(gov), 'india') // no country: home country
  assert.equal(marketOf(abroad), 'international')
})

test('a state code matches with or without the leading zero', () => {
  assert.equal(matchesSegment(bihar, { state: '10' }), true)
  assert.equal(matchesSegment(gov, { state: '09' }), true)
  assert.equal(matchesSegment(bihar, { state: '09' }), false)
})

test('filters combine, and empty filters match everyone', () => {
  assert.equal(matchesSegment(abroad, { sector: 'private', market: 'international' }), true)
  assert.equal(matchesSegment(gov, { sector: 'private' }), false)
  assert.equal(matchesSegment(bihar, {}), true)
  assert.equal(hasSegmentFilter({ state: '', sector: '', market: '' }), false)
  assert.equal(hasSegmentFilter({ market: 'india' }), true)
})
