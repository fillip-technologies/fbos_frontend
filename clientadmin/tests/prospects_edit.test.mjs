// Correcting a prospect: what is sent, and what happens to the person's typing when someone saved first
// (features/prospects/edit.js).
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { formProblems, mergeEdits, prospectBody, prospectForm } from '../src/features/prospects/edit.js'

const base = {
  id: 'p1', version: 3, company_name: 'Acme Ltd', country: 'IN', city: 'Pune', website: 'acme.in', employee_count: 20,
  contact_name: 'Asha Rao', contact_email: null, contact_phone: null, industry: 'Solar',
}

describe('prospectBody', () => {
  it('sends nothing when nothing changed', () => {
    assert.deepStrictEqual(prospectBody(base, prospectForm(base)), {})
  })
  it('sends changed fields trimmed, a cleared one as null, a number as a number, a country in capitals', () => {
    const form = { ...prospectForm(base), company_name: '  Acme Pvt Ltd ', city: '', employee_count: '45', country: 'gb', contact_phone: '+44 20 7946 0958' }
    assert.deepStrictEqual(prospectBody(base, form), {
      company_name: 'Acme Pvt Ltd', city: null, employee_count: 45, country: 'GB', contact_phone: '+44 20 7946 0958',
    })
  })
  it('sets an unknown country as cleared', () => {
    assert.deepStrictEqual(prospectBody(base, { ...prospectForm(base), country: '' }), { country: null })
  })
})

describe('formProblems', () => {
  it('catches a country that is not two letters and employees that are not a number', () => {
    assert.deepStrictEqual(formProblems({ country: 'India', employee_count: '12.5' }), {
      country: 'Use the two-letter country code, like IN or GB.', employee_count: 'Use a whole number.',
    })
    assert.deepStrictEqual(formProblems({ country: 'IN', employee_count: '20' }), {})
    assert.deepStrictEqual(formProblems({ country: '', employee_count: '' }), {})
  })
})

describe('mergeEdits (someone else saved first)', () => {
  it('keeps what the person typed and takes the latest for everything else', () => {
    const typed = { ...prospectForm(base), industry: 'Solar and wind', city: 'Mumbai' }
    const latest = { ...base, version: 4, website: 'acme.com', city: 'Pune' }
    const { form, overlaps } = mergeEdits(base, typed, latest)
    assert.equal(form.industry, 'Solar and wind')
    assert.equal(form.city, 'Mumbai')
    assert.equal(form.website, 'acme.com')
    assert.deepStrictEqual(overlaps, [])
  })
  it('names a field both changed, and keeps the person’s', () => {
    const typed = { ...prospectForm(base), city: 'Mumbai' }
    const latest = { ...base, version: 4, city: 'Nagpur' }
    const { form, overlaps } = mergeEdits(base, typed, latest)
    assert.equal(form.city, 'Mumbai')
    assert.deepStrictEqual(overlaps, ['City'])
  })
  it('does not call it an overlap when both made the same change', () => {
    const { overlaps } = mergeEdits(base, { ...prospectForm(base), city: 'Mumbai' }, { ...base, version: 4, city: 'Mumbai' })
    assert.deepStrictEqual(overlaps, [])
  })
  it('leaves the next save diffing against the latest record, not the old one', () => {
    const typed = { ...prospectForm(base), industry: 'Wind' }
    const latest = { ...base, version: 4, website: 'acme.com' }
    const { form } = mergeEdits(base, typed, latest)
    assert.deepStrictEqual(prospectBody(latest, form), { industry: 'Wind' })
  })
})
