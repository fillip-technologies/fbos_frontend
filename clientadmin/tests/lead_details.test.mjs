// Correcting a lead: only what changed is sent; the history names each change.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { detailChanges, leadDetailsBody, leadDetailsForm } from '../src/features/sales/leadDetails.js'

const lead = {
  contact_name: 'Asha Rao', contact_email: 'asha@x.in', contact_phone: null, company_name: 'Acme',
  vertical: { id: 'v1' }, source: 'website',
}

describe('leadDetailsBody', () => {
  it('sends nothing when nothing changed', () => {
    assert.deepStrictEqual(leadDetailsBody(lead, leadDetailsForm(lead)), {})
  })
  it('sends changed fields trimmed, and clears an emptied optional one', () => {
    const form = { ...leadDetailsForm(lead), contact_phone: ' 98765 43210 ', company_name: '', source: 'referral' }
    assert.deepStrictEqual(leadDetailsBody(lead, form), { contact_phone: '98765 43210', company_name: null, source: 'referral' })
  })
  it('never clears the name or the source', () => {
    const form = { ...leadDetailsForm(lead), contact_name: '  ', source: '' }
    assert.deepStrictEqual(leadDetailsBody(lead, form), {})
  })
  it('clears the business line', () => {
    assert.deepStrictEqual(leadDetailsBody(lead, { ...leadDetailsForm(lead), vertical_id: '' }), { vertical_id: null })
  })
})

describe('detailChanges', () => {
  it('lists the changes in the form’s order, named', () => {
    const changes = { source: { from: 'website', to: 'referral' }, contact_phone: { from: null, to: '987' } }
    const named = detailChanges(changes, (field, v) => (field === 'source' ? v.toUpperCase() : v))
    assert.deepStrictEqual(named, [
      { field: 'contact_phone', label: 'Phone', from: null, to: '987' },
      { field: 'source', label: 'Source', from: 'WEBSITE', to: 'REFERRAL' },
    ])
  })
  it('is empty for other events', () => {
    assert.deepStrictEqual(detailChanges(null), [])
  })
})
