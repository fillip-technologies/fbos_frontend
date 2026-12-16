import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  amcPlanIdSet,
  frequencyDaysForAmc,
  hasSiteMaintenancePlan,
  moveListItem,
  normalizeSettingsPayload,
  offeringAmcSummary,
  pickVisitEntitlementKind,
  quotationAmcHint,
  preventiveVisitsPerTerm,
  suggestSettingKey,
  uncountedCompletedVisits,
  validateSettingsList,
} from '../src/features/amc/utils.js'

describe('AMC settings helpers', () => {
  it('suggests unique snake_case keys from labels', () => {
    assert.equal(suggestSettingKey('Preventive visit', []), 'preventive_visit')
    assert.equal(suggestSettingKey('Preventive visit', ['preventive_visit']), 'preventive_visit_2')
    assert.equal(suggestSettingKey('24x7 Care!', []), '24x7_care')
    assert.equal(suggestSettingKey('---', []), '')
  })

  it('reorders items cleanly and re-indexes sort', () => {
    const items = [
      { key: 'a', label: 'A', sort: 0 },
      { key: 'b', label: 'B', sort: 1 },
      { key: 'c', label: 'C', sort: 2 },
    ]
    assert.deepEqual(
      moveListItem(items, 0, 1).map((x) => [x.key, x.sort]),
      [['b', 0], ['a', 1], ['c', 2]],
    )
    assert.equal(moveListItem(items, 0, -1), items)
    assert.equal(moveListItem(items, 2, 1), items)
  })

  it('validates keys, duplicates, labels, and entitlement metadata', () => {
    assert.equal(validateSettingsList('coverage-types', []).length, 1)
    assert.deepEqual(
      validateSettingsList('coverage-types', [{ key: 'comp', label: 'Comprehensive', active: true }]),
      [],
    )
    const bad = validateSettingsList('entitlement-kinds', [
      { key: 'BadKey', label: 'X', unit: 'visit', counted_by: 'manual', active: true },
      { key: 'dup', label: 'One', unit: 'visit', counted_by: 'manual', active: true },
      { key: 'dup', label: 'Two', unit: 'bogus', counted_by: 'manual', active: true },
    ])
    assert.equal(bad.length, 3)
  })

  it('strips unit and counted_by on non-entitlement lists when normalizing payload', () => {
    assert.deepEqual(
      normalizeSettingsPayload('exclusions', [{ key: 'parts', label: ' Parts ', unit: 'visit', counted_by: 'manual', active: 1 }]),
      [{ key: 'parts', label: 'Parts', unit: null, counted_by: null, active: true, sort: 0 }],
    )
  })

  it('formats offering AMC option summary text', () => {
    assert.equal(offeringAmcSummary({ amc_requirement: 'none', amc_options: [] }), '')
    assert.equal(
      offeringAmcSummary({
        amc_requirement: 'optional',
        amc_options: [
          { name: 'Gold', is_default: true },
          { name: 'Silver', is_default: false },
        ],
      }),
      'AMC: Gold (default), Silver · optional',
    )
  })

  it('computes maintenance frequency days and uncounted completed visits', () => {
    const terms = {
      term_months: 12,
      billing_period: 'quarter',
      entitlements: [{ kind: 'preventive_visit', quantity: 1, per: 'period' }],
    }
    assert.equal(preventiveVisitsPerTerm(terms), 4)
    assert.equal(frequencyDaysForAmc('2026-01-01', '2026-12-31', terms), 91)
    assert.equal(pickVisitEntitlementKind(terms, [{ key: 'preventive_visit', counted_by: 'visits' }]), 'preventive_visit')

    const planIds = new Set(['mp-1'])
    const visits = [
      { id: 'v1', status: 'completed', visit_type: 'preventive', maintenance_plan: { id: 'mp-1' } },
      { id: 'v2', status: 'completed', visit_type: 'preventive', maintenance_plan: { id: 'mp-1' } },
      { id: 'v3', status: 'completed', visit_type: 'preventive', maintenance_plan: { id: 'mp-other' } },
    ]
    const entries = [{ id: 'e1', source: 'visit', source_id: 'v1' }]
    assert.deepEqual(uncountedCompletedVisits(visits, planIds, entries).map((v) => v.id), ['v2'])
  })

  it('uses counted_by visits from settings for renamed visit kinds', () => {
    const kinds = [
      { key: 'emergency_visit', counted_by: 'tickets' },
      { key: 'routine_inspection', counted_by: 'visits' },
    ]
    const renamedTerms = {
      term_months: 12,
      billing_period: 'year',
      entitlements: [
        { kind: 'emergency_visit', quantity: 5, per: 'term' },
        { kind: 'routine_inspection', quantity: 2, per: 'term' },
      ],
    }
    assert.equal(preventiveVisitsPerTerm(renamedTerms, kinds), 2)
    assert.equal(frequencyDaysForAmc('2026-01-01', '2026-12-31', renamedTerms, kinds), 182)
    assert.equal(pickVisitEntitlementKind(renamedTerms, kinds), 'routine_inspection')

    const ticketsOnly = {
      term_months: 12,
      billing_period: 'year',
      entitlements: [{ kind: 'emergency_visit', quantity: 5, per: 'term' }],
    }
    assert.equal(preventiveVisitsPerTerm(ticketsOnly, kinds), 0)
  })

  it('checks existing AMC maintenance plans per site_id', () => {
    const plans = [
      { id: 'mp-1', contract_id: 'contract-1', site_id: 'site-1' },
      { id: 'mp-2', contract_id: 'contract-other', site_id: 'site-2' },
    ]
    assert.equal(hasSiteMaintenancePlan(plans, 'contract-1', 'site-1'), true)
    assert.equal(hasSiteMaintenancePlan(plans, 'contract-1', 'site-2'), false)
    assert.equal(hasSiteMaintenancePlan(plans, 'contract-1', null), false)
  })

  it('finds uncounted completed visits of the AMC plans only, past the first page', () => {
    const plans = [
      { id: 'mp-1', contract_id: 'contract-1', site_id: 'site-1' },
      { id: 'mp-2', contract_id: 'contract-other', site_id: 'site-2' },
    ]
    const planIds = amcPlanIdSet(plans, 'contract-1')
    assert.deepEqual([...planIds], ['mp-1'])
    assert.equal(amcPlanIdSet(plans, 'missing').size, 0)

    // 150 older visits of another plan, then the AMC's newest visit: all pages are searched.
    const visits = [
      ...Array.from({ length: 150 }, (_, i) => ({ id: `old-${i}`, status: 'completed', visit_type: 'preventive', maintenance_plan: { id: 'mp-2' } })),
      { id: 'v-new', status: 'completed', visit_type: 'preventive', maintenance_plan: { id: 'mp-1' } },
    ]
    assert.deepEqual(uncountedCompletedVisits(visits, planIds, []).map((v) => v.id), ['v-new'])
  })

  it('describes an offering\'s AMC options on a quotation line', () => {
    assert.equal(quotationAmcHint(null), '')
    assert.equal(quotationAmcHint({ amc_requirement: 'none', amc_options: [] }), '')
    assert.equal(quotationAmcHint({ amc_requirement: 'optional', amc_options: [] }), '')

    const hint = quotationAmcHint({
      amc_requirement: 'optional',
      amc_options: [
        { name: 'Silver', is_default: false, term_months: 12, pricing: { type: 'percent_of_line', percent: 8 } },
        { name: 'Gold', is_default: true, term_months: 12, pricing: { type: 'per_item', amount: { amount: '500.00', currency: 'INR' } } },
      ],
    })
    assert.match(hint, /^AMC optional: Gold \(.*500.* per item \/ 12 months\), Silver \(8% of the line \/ 12 months\)\. Chosen at onboarding/)
    assert.match(quotationAmcHint({ amc_requirement: 'required', amc_options: [{ name: 'Basic', term_months: 3, pricing: { type: 'flat', amount: { amount: 100, currency: 'INR' } } }] }), /^AMC required: Basic \(.*100.* \/ 3 months\)/)
  })
})
