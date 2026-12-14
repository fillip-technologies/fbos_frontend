import { describe, it } from 'node:test'
import assert from 'node:assert'

import { LETTERHEAD_MAX_BYTES, LETTERHEAD_PARTS, letterheadFileError } from '../src/features/tax/letterhead.js'

describe('letterheadFileError', () => {
  it('takes a PNG or JPEG up to 2 MB', () => {
    assert.strictEqual(letterheadFileError({ type: 'image/png', size: 1000 }), null)
    assert.strictEqual(letterheadFileError({ type: 'image/jpeg', size: LETTERHEAD_MAX_BYTES }), null)
  })

  it('refuses other types, empty and large files', () => {
    assert.match(letterheadFileError({ type: 'image/svg+xml', size: 10 }), /PNG or JPEG/)
    assert.match(letterheadFileError({ type: 'application/pdf', size: 10 }), /PNG or JPEG/)
    assert.match(letterheadFileError({ type: 'image/png', size: 0 }), /empty/)
    assert.match(letterheadFileError({ type: 'image/png', size: LETTERHEAD_MAX_BYTES + 1 }), /over 2 MB/)
    assert.match(letterheadFileError(null), /Choose/)
  })
})

describe('LETTERHEAD_PARTS', () => {
  it('names the two places the API knows, with the flag that says each is set', () => {
    assert.deepStrictEqual(LETTERHEAD_PARTS.map((p) => [p.part, p.has]), [['header', 'has_header'], ['footer', 'has_footer']])
  })
})
