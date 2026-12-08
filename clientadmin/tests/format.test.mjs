import { describe, it } from 'node:test'
import assert from 'node:assert'

import { formatDate } from '../src/shared/utils/format.js'

describe('formatDate', () => {
  it('shows a day and a timestamp on that day the same way', () => {
    assert.equal(formatDate(new Date(2027, 2, 31, 12).toISOString()), formatDate('2027-03-31'))
  })

  it('shows a dash for nothing', () => {
    assert.equal(formatDate(null), '—')
  })
})
