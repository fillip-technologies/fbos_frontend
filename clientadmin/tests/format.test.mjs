import { describe, it } from 'node:test'
import assert from 'node:assert'

import { formatDate, formatDateTime } from '../src/shared/utils/format.js'

describe('formatDate', () => {
  it('shows a day and a timestamp on that day the same way', () => {
    assert.equal(formatDate(new Date(2027, 2, 31, 12).toISOString()), formatDate('2027-03-31'))
  })

  it('shows a dash for nothing', () => {
    assert.equal(formatDate(null), '—')
  })

  it('always reads DD-MM-YYYY, whatever the browser locale', () => {
    assert.equal(formatDate('2027-03-05'), '05-03-2027')
    assert.equal(formatDate(new Date(2027, 11, 31, 23, 30).toISOString()), '31-12-2027')
  })

  it('gives back text it cannot read as a date', () => {
    assert.equal(formatDate('soon'), 'soon')
  })
})

describe('formatDateTime', () => {
  it('starts with the DD-MM-YYYY day', () => {
    assert.match(formatDateTime(new Date(2027, 2, 5, 14, 7).toISOString()), /^05-03-2027 /)
  })
})
