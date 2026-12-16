import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  emptyPlanForm,
  planFormProblems,
  planToForm,
  planToPayload,
} from '../src/features/amc/plans.js'

describe('AMC plan form helpers', () => {
  it('validates term divisibility, percentages, and SLA response <= resolution', () => {
    const form = emptyPlanForm('INR', 'comprehensive')
    form.code = 'GOLD'
    form.name = 'Gold Care'
    form.billed_as_offering_id = 'off-1'
    form.terms.term_months = 10
    form.terms.billing_period = 'year'
    assert.ok(planFormProblems(form, { isNew: true }).some((m) => m.includes('multiple of the billing period')))

    form.terms.term_months = 12
    form.terms.service_levels = [{ priority: 'critical', response_hours: 8, resolution_hours: 4, on_site: true }]
    assert.ok(planFormProblems(form, { isNew: true }).some((m) => m.includes('resolution hours')))

    form.terms.service_levels[0].resolution_hours = 12
    assert.deepEqual(planFormProblems(form, { isNew: true }), [])
  })

  it('round-trips a plan response into form state and back to create/update payloads', () => {
    const samplePlan = {
      id: 'p1',
      code: 'GOLD-CARE',
      name: 'Gold Care',
      status: 'active',
      billed_as: { id: 'off-1', code: 'AMC-SVC', name: 'AMC Service' },
      current_version: 2,
      version: 2,
      terms: {
        coverage_type: 'comprehensive',
        term_months: 12,
        start_rule: { type: 'after_months', months: 3 },
        billing_period: 'quarter',
        bill_timing: 'advance',
        covers: 'devices',
        pricing: { type: 'per_item', amount: { amount: 1500, currency: 'INR' } },
        service_hours: '24x7',
        service_levels: [{ priority: 'high', response_hours: 2, resolution_hours: 8, on_site: true }],
        entitlements: [
          { kind: 'breakdown_call', quantity: 6, per: 'term', overage_price: { amount: 500, currency: 'INR' } },
          { kind: 'remote_support_hour', quantity: null, per: 'period', overage_price: null },
        ],
        exclusions: ['consumables'],
        extra_exclusions: ['Custom battery pack'],
        renewal: { reminder_days: 45, uplift_percent: 10, make_quotation: true },
        notes: 'Standard SLA applies.',
      },
    }

    const form = planToForm(samplePlan)
    const updateBody = planToPayload(form, { region: 'South' }, { isNew: false })
    assert.equal('code' in updateBody, false)
    assert.equal(updateBody.billed_as_offering_id, 'off-1')
    assert.deepEqual(updateBody.terms.start_rule, { type: 'after_months', months: 3 })
    assert.equal(updateBody.terms.entitlements[0].overage_price.amount, 500)
    assert.equal(updateBody.terms.entitlements[1].quantity, null)
    assert.equal(updateBody.terms.entitlements[1].overage_price, null)
    assert.deepEqual(updateBody.attributes, { region: 'South' })

    const createBody = planToPayload(form, {}, { isNew: true })
    assert.equal(createBody.code, 'GOLD-CARE')
  })
})

describe('AMC billing item helpers', () => {
  it('builds an AMC offering body: product line AMC, one-time, price from the plan', async () => {
    const { billingItemBody, emptyBillingItem } = await import('../src/features/amc/plans.js')
    const item = { ...emptyBillingItem('inr'), code: ' AMC ', vertical_id: 'v1', sac_code: ' 998713 ' }
    assert.deepEqual(billingItemBody(item), {
      code: 'AMC',
      name: 'Annual Maintenance Contract',
      vertical_id: 'v1',
      product_line: 'amc',
      unit: 'unit',
      billing_model: 'one_time',
      fulfilment: 'none',
      list_price: { amount: 0, currency: 'INR' },
      sac_code: '998713',
    })
    assert.equal('tax_category_code' in billingItemBody(item), false)
  })

  it('asks for name, code and business line', async () => {
    const { billingItemProblems, emptyBillingItem } = await import('../src/features/amc/plans.js')
    assert.equal(billingItemProblems({ ...emptyBillingItem(), code: '' }).length, 2)
    assert.deepEqual(billingItemProblems({ ...emptyBillingItem(), code: 'AMC', vertical_id: 'v1' }), [])
  })

  it('uses the only billing item when none is chosen, never overrides a choice', async () => {
    const { defaultBillingItemId } = await import('../src/features/amc/plans.js')
    assert.equal(defaultBillingItemId([{ id: 'a' }], ''), 'a')
    assert.equal(defaultBillingItemId([{ id: 'a' }, { id: 'b' }], ''), '')
    assert.equal(defaultBillingItemId([{ id: 'a' }], 'b'), 'b')
    assert.equal(defaultBillingItemId([], ''), '')
  })
})
