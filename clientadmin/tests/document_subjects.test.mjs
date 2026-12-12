import { describe, it } from 'node:test'
import assert from 'node:assert'

import { subjectLink } from '../src/features/documents/subjects.js'

describe('where a file is attached', () => {
  it('names the record and links to it', () => {
    assert.deepEqual(subjectLink({ type: 'revenue.contract', id: 'c1', label: 'CON-1' }), { text: 'Contract: CON-1', to: '/contracts/c1' })
    assert.deepEqual(subjectLink({ type: 'management.meeting', id: 'm1', label: 'MTG-1' }), { text: 'Meeting: MTG-1', to: '/meetings/m1' })
  })

  it('gives no link where there is no page', () => {
    assert.equal(subjectLink({ type: 'revenue.proposal', id: 'p1' }).to, null)
    assert.deepEqual(subjectLink({ type: 'something.new', id: 'x' }), { text: 'Record', to: null })
  })
})
