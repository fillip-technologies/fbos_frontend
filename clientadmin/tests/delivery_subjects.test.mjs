import { describe, it } from 'node:test'
import assert from 'node:assert'

import { SUBJECT_LABELS, SUBJECT_ROUTES, subjectLabel, subjectPath } from '../src/features/delivery/subjects.js'

describe('delivery task subject labels and routes', () => {
  it('maps revenue.client to Customer and /customers/:id', () => {
    const clientSubject = { type: 'revenue.client', id: 'cust-123' }
    assert.equal(SUBJECT_LABELS['revenue.client'], 'Customer')
    assert.equal(SUBJECT_ROUTES['revenue.client'], '/customers/')
    assert.equal(subjectLabel(clientSubject), 'Customer')
    assert.equal(subjectPath(clientSubject), '/customers/cust-123')
  })

  it('keeps existing sales and project subjects working', () => {
    assert.equal(subjectLabel({ type: 'revenue.lead', id: 'l1' }), 'Lead')
    assert.equal(subjectPath({ type: 'revenue.lead', id: 'l1' }), '/leads/l1')
    assert.equal(subjectLabel({ type: 'revenue.opportunity', id: 'o1' }), 'Opportunity')
    assert.equal(subjectPath({ type: 'revenue.opportunity', id: 'o1' }), '/opportunities/o1')
    assert.equal(subjectLabel({ type: 'revenue.contract', id: 'c1' }), 'Contract')
    assert.equal(subjectPath({ type: 'revenue.contract', id: 'c1' }), '/contracts/c1')
    assert.equal(subjectLabel({ type: 'work.work_unit', id: 'p1' }), 'Project')
    assert.equal(subjectPath({ type: 'work.work_unit', id: 'p1' }), '/projects/p1')
  })

  it('names a client subscription without linking it (it has no page of its own)', () => {
    assert.equal(subjectLabel({ type: 'revenue.client_service', id: 's1' }), 'Client subscription')
    assert.equal(subjectPath({ type: 'revenue.client_service', id: 's1' }), null)
  })
})
