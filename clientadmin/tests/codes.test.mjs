import { describe, it } from 'node:test'
import assert from 'node:assert'

import { codeFromText, followName, nextSequenceCode, suggestCode, uniqueCode } from '../src/shared/utils/codes.js'

describe('codes from names', () => {
  it('makes a code in each style', () => {
    assert.equal(codeFromText(' Beta live! '), 'BETA-LIVE')
    assert.equal(codeFromText('Sick leave', { style: 'upperSnake' }), 'SICK_LEAVE')
    assert.equal(codeFromText('Real Estate', { style: 'lowerDash' }), 'real-estate')
    assert.equal(codeFromText('Office rent', { style: 'lowerSnake' }), 'office_rent')
    assert.equal(codeFromText(''), '')
  })

  it('cuts to the limit without a trailing separator', () => {
    assert.equal(codeFromText('Annual paid leave', { style: 'upperSnake', maxLength: 7 }), 'ANNUAL')
  })

  it('adds a number when the code is taken, ignoring case', () => {
    assert.equal(uniqueCode('SALES', ['sales', 'SALES-2']), 'SALES-3')
    assert.equal(uniqueCode('SALES', []), 'SALES')
    assert.equal(suggestCode('Sick leave', ['SICK_LEAVE'], { style: 'upperSnake' }), 'SICK_LEAVE_2')
  })

  it('keeps a numbered code within the limit', () => {
    assert.equal(uniqueCode('ABCDE', ['ABCDE'], { maxLength: 5 }), 'ABC-2')
  })

  it('numbers a series after the highest one', () => {
    assert.equal(nextSequenceCode('M', ['M1', 'm4', 'X9']), 'M5')
    assert.equal(nextSequenceCode('G', []), 'G1')
  })

  it('follows the name until the code is typed by hand', () => {
    const suggest = (name) => codeFromText(name)
    assert.equal(followName('', '', 'Sales', suggest), 'SALES')
    assert.equal(followName('SALES', 'Sales', 'Sales team', suggest), 'SALES-TEAM')
    assert.equal(followName('MY-CODE', 'Sales', 'Sales team', suggest), 'MY-CODE')
  })
})
