import { describe, it } from 'node:test'
import assert from 'node:assert'

import { lastClosedPeriod, openPeriod, periodLine, ruleProgress } from '../src/features/delivery/periods.js'

const december = {
  id: 'd', status: 'open', label: 'December 2026',
  tasks: { total: 10, done: 8, cancelled: 0, open: 2, missed: 0, carried_over: 2 },
}
const november = {
  id: 'n', status: 'closed', label: 'November 2026',
  tasks: { total: 13, done: 9, cancelled: 1, open: 0, missed: 3, carried_over: 0 },
}

describe('months of ongoing work', () => {
  it('finds the open month and the last one that is over', () => {
    assert.equal(openPeriod([december, november]).id, 'd')
    assert.equal(lastClosedPeriod([december, november]).id, 'n')
    assert.equal(openPeriod([november]), null)
    assert.equal(openPeriod(), null)
  })

  it('says how a month went, leaving cancelled tasks out', () => {
    assert.equal(periodLine(december), '8 of 10 done · 2 carried over')
    assert.equal(periodLine(november), '9 of 12 done · 3 missed')
    assert.equal(periodLine({ status: 'open', tasks: {} }), '0 of 0 done')
  })

  it('counts a rule against what it is expected to make', () => {
    assert.equal(ruleProgress({ done: 9, made: 10, expected: 12 }), '9 of 12 done')
    assert.equal(ruleProgress({ done: 1, made: 2, expected: 1 }), '1 of 2 done')
  })
})
