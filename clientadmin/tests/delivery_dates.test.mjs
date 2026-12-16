import { describe, it } from 'node:test'
import assert from 'node:assert'

import { asUtc } from '../src/features/delivery/utils.js'

describe('asUtc', () => {
  it('reads a date-time without a zone as UTC', () => {
    assert.strictEqual(asUtc('2026-12-15T12:35:12'), '2026-12-15T12:35:12Z')
    assert.strictEqual(asUtc('2026-12-15T12:35:12.480084'), '2026-12-15T12:35:12.480084Z')
    assert.strictEqual(new Date(asUtc('2026-12-15T12:35:12')).toISOString(), '2026-12-15T12:35:12.000Z')
  })
  it('leaves a time that names its zone alone', () => {
    assert.strictEqual(asUtc('2026-12-15T12:35:37Z'), '2026-12-15T12:35:37Z')
    assert.strictEqual(asUtc('2026-12-15T05:26:10.480084+00:00'), '2026-12-15T05:26:10.480084+00:00')
    assert.strictEqual(asUtc('2026-12-15T18:05:00+0530'), '2026-12-15T18:05:00+0530')
  })
  it('leaves plain days and empty values alone', () => {
    assert.strictEqual(asUtc('2026-12-15'), '2026-12-15')
    assert.strictEqual(asUtc(null), null)
    assert.strictEqual(asUtc(''), '')
  })
})
