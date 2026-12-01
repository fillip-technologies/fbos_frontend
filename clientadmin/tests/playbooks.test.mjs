// Checklist titles: the month placeholders are filled as delivery fills them for monthly tasks.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { fillTitle } from '../src/features/delivery/playbooks.js'

describe('fillTitle', () => {
  const day = new Date(2026, 11, 1)
  it('fills the month, its name, the year and the date', () => {
    assert.equal(fillTitle('SMM · {month_name} {year}', day), 'SMM · December 2026')
    assert.equal(fillTitle('Report {year}-{month}', day), 'Report 2026-12')
    assert.equal(fillTitle('On {date}', day), 'On 2026-12-01')
  })
  it('leaves a title without placeholders as it is', () => {
    assert.equal(fillTitle('SMM', day), 'SMM')
  })
})
