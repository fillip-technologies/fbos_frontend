import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  CAMPAIGN_CHECKLIST_OPTIONS,
  buildCampaignPayload,
  campaignNeedsApproval,
  chartSeriesFromDaily,
  formatRoas,
  sortDailyAsc,
} from '../src/features/marketing/campaigns.js'

describe('campaign helpers', () => {
  it('sends who pays the ad platform: the customer by default, always us for our own campaigns', () => {
    assert.equal(buildCampaignPayload({ name: 'x', client_id: 'c1' }).spend_paid_by, 'client')
    assert.equal(buildCampaignPayload({ name: 'x', client_id: 'c1', spend_paid_by: 'agency' }).spend_paid_by, 'agency')
    assert.equal(buildCampaignPayload({ name: 'x', for_whom: 'company', spend_paid_by: 'client' }).spend_paid_by, 'agency')
  })

  it('checks budget against admin limit and already-approved cap', () => {
    assert.equal(campaignNeedsApproval(50000, null), false)
    assert.equal(campaignNeedsApproval(20000, 25000), false)
    assert.equal(campaignNeedsApproval(25000, 25000), false)
    assert.equal(campaignNeedsApproval(26000, 25000), true)
    assert.equal(campaignNeedsApproval(30000, 25000, 35000), false)
    assert.equal(campaignNeedsApproval(40000, 25000, 35000), true)
  })

  it('builds clean create/update payloads and implies customer when client_id picked', () => {
    const body = buildCampaignPayload({
      name: '  Google Search Diwali ',
      platform: 'google',
      objective: 'leads',
      for_whom: 'company',
      client_id: 'client-123',
      budget_type: 'monthly',
      budget_amount: '50000',
      currency: 'inr',
      utm_campaign: ' diwali_26 ',
      checklist: ['daily_spend_check'],
    })
    assert.equal(body.name, 'Google Search Diwali')
    assert.equal(body.for_whom, 'customer')
    assert.equal(body.client_id, 'client-123')
    assert.equal(body.budget_amount, 50000)
    assert.equal(body.currency, 'INR')
    assert.equal(body.utm_campaign, 'diwali_26')
    assert.deepEqual(body.checklist, ['daily_spend_check'])
  })

  it('sorts daily results and computes normalized chart series & ROAS label', () => {
    const sorted = sortDailyAsc([
      { metric_date: '2026-12-03', spend: 1200, leads_reported: 6 },
      { metric_date: '2026-12-01', spend: 600, leads_reported: 3 },
    ])
    assert.deepEqual(sorted.map((r) => r.metric_date), ['2026-12-01', '2026-12-03'])
    const chart = chartSeriesFromDaily(sorted)
    assert.equal(chart.maxSpend, 1200)
    assert.equal(chart.maxLeads, 6)
    assert.equal(chart.points[0].spendRatio, 0.5)
    assert.equal(chart.points[1].leadsRatio, 1)
    assert.equal(formatRoas(3.456), '3.46x')
    assert.equal(formatRoas(null), '—')
    assert.equal(CAMPAIGN_CHECKLIST_OPTIONS.length, 4)
  })
})
