// Tests for "Enrich leads with Apollo": run logic (order, stop, rate limit wait, fatal errors,
// unknown charge never sent again, company switch), preview words, outcomes, visibility rules,
// safe links, and history/credit labels.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  SKIP_REASON_LABELS,
  bulkAssignDisabledReason,
  canAskEnrichMobile,
  canAssignLeadRow,
  canEnrichLead,
  canEnrichLeadRow,
  enrichLookupText,
  enrichOutcome,
  enrichmentPlaceLine,
  groupSkippedByReason,
  hasEnrichmentDetails,
  previewSummary,
  safeEnrichLink,
  skipReasonLabel,
} from '../src/features/prospects/enrich.js'
import {
  MAX_RATE_LIMIT_RETRIES,
  classifyEnrichError,
  rateLimitWaitSeconds,
  runBulkEnrich,
} from '../src/features/prospects/enrichRun.js'
import { creditQuestion, creditUseLabel } from '../src/features/prospects/rules.js'
import { LEAD_EVENT_LABELS, OPEN_LEAD_STATUSES } from '../src/features/sales/utils.js'

const apiErr = (code, status, meta) => ({
  code,
  status,
  message: code || `HTTP ${status}`,
  details: meta ? { detail: { code, status, meta } } : undefined,
})

const mkLeads = (n) => Array.from({ length: n }, (_, i) => ({ id: `l${i + 1}`, name: `Lead ${i + 1}` }))

describe('runBulkEnrich', () => {
  it('runs sequentially one lead at a time and collects mixed outcomes', async () => {
    const events = []
    let active = 0
    let maxActive = 0
    const results = {
      l1: { found: true, filled: ['company_name'], credits_spent: 1, not_stored: [], phone_status: null },
      l2: { found: false, filled: [], credits_spent: 0, not_stored: [], phone_status: null },
      l3: { found: true, filled: [], credits_spent: 1, not_stored: [{ field: 'email', reason: 'country_rule' }], phone_status: null },
      l4: { found: true, filled: [], credits_spent: 0, already_enriched: true, not_stored: [], phone_status: null },
      l5: { found: true, filled: ['contact_email'], credits_spent: 1, not_stored: [], phone_status: 'pending' },
    }
    const res = await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(5),
      mobile: true,
      enrich: async (orgId, leadId, body) => {
        assert.equal(orgId, 'org-a')
        assert.deepStrictEqual(body, { mobile: true })
        active += 1
        maxActive = Math.max(maxActive, active)
        events.push(`start:${leadId}`)
        await Promise.resolve()
        events.push(`end:${leadId}`)
        active -= 1
        return results[leadId]
      },
    })
    assert.equal(maxActive, 1)
    assert.deepStrictEqual(events, [
      'start:l1', 'end:l1',
      'start:l2', 'end:l2',
      'start:l3', 'end:l3',
      'start:l4', 'end:l4',
      'start:l5', 'end:l5',
    ])
    assert.equal(res.status, 'done')
    assert.equal(res.stopReason, null)
    assert.equal(res.attempted, 5)
    assert.equal(res.remaining, 0)
    assert.equal(res.creditsSpent, 3)
    assert.equal(res.pendingMobileCount, 1)
    assert.deepStrictEqual(res.found.map((x) => x.leadId), ['l1', 'l5'])
    assert.deepStrictEqual(res.notFound.map((x) => x.leadId), ['l2'])
    assert.deepStrictEqual(res.notStored.map((x) => x.leadId), ['l3'])
    assert.deepStrictEqual(res.alreadyEnriched.map((x) => x.leadId), ['l4'])
    assert.equal(res.failed.length, 0)
  })

  it('finishes the current lead when stopped and starts no more', async () => {
    let stopped = false
    const called = []
    const res = await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(4),
      isStopped: () => stopped,
      enrich: async (_orgId, leadId) => {
        called.push(leadId)
        if (leadId === 'l2') stopped = true
        return { found: true, filled: [], credits_spent: 1 }
      },
    })
    assert.deepStrictEqual(called, ['l1', 'l2'])
    assert.equal(res.status, 'stopped')
    assert.equal(res.stopReason, 'user')
    assert.equal(res.attempted, 2)
    assert.equal(res.remaining, 2)
    assert.equal(res.creditsSpent, 2)
  })

  it('waits retry_after_seconds on 429 and retries the same lead up to 3 times in a row', async () => {
    const waits = []
    const called = []
    let l1Calls = 0
    const res = await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(2),
      sleep: async (ms) => {
        waits.push(ms)
        return true
      },
      enrich: async (_orgId, leadId) => {
        called.push(leadId)
        if (leadId === 'l1') {
          l1Calls += 1
          if (l1Calls <= 3) throw apiErr('APOLLO_RATE_LIMITED', 429, { retry_after_seconds: l1Calls * 5 })
        }
        return { found: true, filled: [], credits_spent: 1 }
      },
    })
    assert.deepStrictEqual(waits, [5000, 10000, 15000])
    assert.deepStrictEqual(called, ['l1', 'l1', 'l1', 'l1', 'l2'])
    assert.equal(res.status, 'done')
    assert.equal(res.found.length, 2)
    assert.equal(res.failed.length, 0)
  })

  it('stops after 4 consecutive rate limits (more than 3 waits in a row)', async () => {
    const waits = []
    let calls = 0
    const res = await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(2),
      sleep: async (ms) => {
        waits.push(ms)
        return true
      },
      enrich: async () => {
        calls += 1
        throw apiErr('APOLLO_RATE_LIMITED', 429, { retry_after_seconds: 12 })
      },
    })
    assert.equal(MAX_RATE_LIMIT_RETRIES, 3)
    assert.equal(waits.length, 3)
    assert.equal(calls, 4)
    assert.equal(res.status, 'failed')
    assert.equal(res.stopReason, 'rate_limited')
    assert.equal(res.failed.length, 1)
    assert.equal(res.failed[0].unknownCharge, false)
    assert.equal(res.remaining, 1)
  })

  it('stops immediately on fatal errors without starting further leads', async () => {
    const cases = [
      [apiErr('CREDIT_LIMIT_REACHED', 409, { limit: 100, used: 100, needed: 1 }), 'credit_limit'],
      [apiErr('APOLLO_OUT_OF_CREDITS', 502), 'apollo_credits'],
      [apiErr('APOLLO_AUTH_FAILED', 502), 'auth_failed'],
      [apiErr('APOLLO_NOT_CONFIGURED', 503), 'not_configured'],
      [apiErr('FORBIDDEN', 403), 'forbidden'],
      [apiErr('PERMISSION_DENIED', 403), 'forbidden'],
      [apiErr(undefined, 403), 'forbidden'],
      [apiErr('UNAUTHORIZED', 401), 'signed_out'],
    ]
    for (const [err, expectedReason] of cases) {
      assert.equal(classifyEnrichError(err), expectedReason)
      const called = []
      const res = await runBulkEnrich({
        orgId: 'org-a',
        leads: mkLeads(3),
        enrich: async (_orgId, leadId) => {
          called.push(leadId)
          if (leadId === 'l2') throw err
          return { found: true, filled: [], credits_spent: 1 }
        },
      })
      assert.deepStrictEqual(called, ['l1', 'l2'], expectedReason)
      assert.equal(res.status, 'failed', expectedReason)
      assert.equal(res.stopReason, expectedReason, expectedReason)
      assert.equal(res.remaining, 1, expectedReason)
      assert.equal(res.failed.length, 1, expectedReason)
      assert.equal(res.found.length, 1, expectedReason)
    }
  })

  it('treats 403 NOT_LEAD_OWNER as a single failure and continues the run', async () => {
    const err = apiErr('NOT_LEAD_OWNER', 403)
    assert.equal(classifyEnrichError(err), null)
    const called = []
    const res = await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(3),
      enrich: async (_orgId, leadId) => {
        called.push(leadId)
        if (leadId === 'l2') throw err
        return { found: true, filled: [], credits_spent: 1 }
      },
    })
    assert.deepStrictEqual(called, ['l1', 'l2', 'l3'])
    assert.equal(res.status, 'done')
    assert.equal(res.stopReason, null)
    assert.equal(res.found.length, 2)
    assert.equal(res.failed.length, 1)
    assert.equal(res.failed[0].leadId, 'l2')
    assert.equal(res.failed[0].unknownCharge, false)
  })

  it('notes a non-fatal single failure, continues, and never resends an unknown-charge lead', async () => {
    const called = []
    const res = await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(4),
      skipIds: new Set(['l1']),
      enrich: async (_orgId, leadId) => {
        called.push(leadId)
        if (leadId === 'l2') throw apiErr('APOLLO_TIMEOUT', 504, { charge_unknown: true })
        if (leadId === 'l3') throw apiErr('COUNTRY_BLOCKED', 409, { country: 'DE', rule: 'blocked' })
        return { found: true, filled: ['contact_email'], credits_spent: 1 }
      },
    })
    assert.deepStrictEqual(called, ['l2', 'l3', 'l4'])
    assert.equal(res.status, 'done')
    assert.equal(res.found.length, 1)
    assert.equal(res.failed.length, 2)
    assert.equal(res.failed[0].leadId, 'l2')
    assert.equal(res.failed[0].unknownCharge, true)
    assert.equal(res.failed[1].leadId, 'l3')
    assert.equal(res.failed[1].unknownCharge, false)
    assert.ok(res.unknownChargeIds.has('l1'))
    assert.ok(res.unknownChargeIds.has('l2'))
    assert.ok(!res.unknownChargeIds.has('l3'))

    // Re-running with the returned unknownChargeIds skips l1 and l2.
    const called2 = []
    await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(4),
      skipIds: res.unknownChargeIds,
      enrich: async (_orgId, leadId) => {
        called2.push(leadId)
        return { found: true, filled: [], credits_spent: 0 }
      },
    })
    assert.deepStrictEqual(called2, ['l3', 'l4'])
  })

  it('stops on company switch and never sends a request for the other company', async () => {
    let activeOrg = 'org-a'
    const calls = []
    const res = await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(4),
      getOrgId: () => activeOrg,
      enrich: async (orgId, leadId) => {
        calls.push({ orgId, leadId })
        if (leadId === 'l2') activeOrg = 'org-b'
        return { found: true, filled: [], credits_spent: 1 }
      },
    })
    assert.deepStrictEqual(calls, [
      { orgId: 'org-a', leadId: 'l1' },
      { orgId: 'org-a', leadId: 'l2' },
    ])
    assert.equal(res.status, 'stopped')
    assert.equal(res.stopReason, 'org_changed')
    assert.equal(res.remaining, 2)
  })

  it('cancels a rate-limit wait immediately when stopped or company changes', async () => {
    let activeOrg = 'org-a'
    const controller = new AbortController()
    const called = []
    const res = await runBulkEnrich({
      orgId: 'org-a',
      leads: mkLeads(2),
      getOrgId: () => activeOrg,
      signal: controller.signal,
      sleep: async () => {
        activeOrg = 'org-b'
        controller.abort()
        return false
      },
      enrich: async (_orgId, leadId) => {
        called.push(leadId)
        throw apiErr('APOLLO_RATE_LIMITED', 429, { retry_after_seconds: 30 })
      },
    })
    assert.deepStrictEqual(called, ['l1'])
    assert.equal(res.status, 'stopped')
    assert.equal(res.stopReason, 'org_changed')
  })

  it('defaults rate-limit wait to 60 seconds when retry_after_seconds is missing', () => {
    assert.equal(rateLimitWaitSeconds(apiErr('APOLLO_RATE_LIMITED', 429, {})), 60)
    assert.equal(rateLimitWaitSeconds(apiErr('APOLLO_RATE_LIMITED', 429, { retry_after_seconds: 4.2 })), 5)
  })
})

describe('preview words', () => {
  it('names every Part E skip reason plainly and falls back for unknown reasons', () => {
    const expected = ['not_found', 'not_allowed', 'closed', 'already_enriched', 'needs_details', 'country_blocked', 'do_not_contact', 'in_progress']
    for (const reason of expected) {
      assert.ok(SKIP_REASON_LABELS[reason], reason)
      assert.notEqual(skipReasonLabel(reason), reason)
    }
    assert.equal(skipReasonLabel('country_blocked'), 'Its country is blocked in your country rules')
    assert.equal(skipReasonLabel('something_new'), 'Cannot be enriched')
  })

  it('groups skipped items by reason and reports counts', () => {
    const groups = groupSkippedByReason([
      { lead_id: 'a', reason: 'country_blocked' },
      { lead_id: 'b', reason: 'already_enriched' },
      { lead_id: 'c', reason: 'already_enriched' },
      { lead_id: 'd', reason: 'needs_details' },
    ])
    assert.deepStrictEqual(
      groups.map((g) => [g.reason, g.count]),
      [
        ['already_enriched', 2],
        ['needs_details', 1],
        ['country_blocked', 1],
      ],
    )
  })

  it('blocks when nothing is eligible or max_credits exceeds remaining', () => {
    const none = previewSummary({ eligible: [], skipped: [{ lead_id: 'a', reason: 'already_enriched' }], max_credits: 0, remaining: 100, limit: 1000 })
    assert.equal(none.canStart, false)
    assert.match(none.blockReason, /None of the selected leads/)

    const over = previewSummary({ eligible: ['a', 'b'], skipped: [], max_credits: 18, remaining: 10, limit: 1000 }, { mobile: true })
    assert.equal(over.canStart, false)
    assert.match(over.blockReason, /18 credits.*10 remaining/)
    assert.match(over.rateText, /9 credits/)

    const ok = previewSummary({ eligible: ['a', 'b'], skipped: [], max_credits: 2, remaining: 10, limit: 1000 }, { mobile: false })
    assert.equal(ok.canStart, true)
    assert.equal(ok.blockReason, null)
    assert.match(ok.rateText, /1 credit/)
  })
})

describe('enrichOutcome', () => {
  it('describes filled fields and credits used', () => {
    const o = enrichOutcome({ found: true, filled: ['contact_name', 'company_name'], credits_spent: 1, not_stored: [] })
    assert.equal(o.tone, 'success')
    assert.match(o.text, /Filled in: name, company\. 1 credit used\./)
  })

  it('describes not_stored reasons', () => {
    const o = enrichOutcome({
      found: true,
      filled: [],
      credits_spent: 1,
      not_stored: [
        { field: 'email', reason: 'country_rule' },
        { field: 'phone', reason: 'do_not_contact' },
      ],
    })
    assert.equal(o.tone, 'warning')
    assert.match(o.text, /Email was not saved because the country rule doesn’t allow it/)
    assert.match(o.text, /Mobile number was not saved because it is on the do-not-contact list/)
  })

  it('describes nothing found and already enriched', () => {
    const nf = enrichOutcome({ found: false, filled: [], credits_spent: 0, not_stored: [] })
    assert.equal(nf.tone, 'info')
    assert.match(nf.text, /found nothing matching.*Nothing was charged/)

    const ae = enrichOutcome({ found: true, filled: [], credits_spent: 0, already_enriched: true, not_stored: [] })
    assert.equal(ae.tone, 'info')
    assert.match(ae.text, /already enriched.*nothing was charged/)
  })

  it('handles pending, revealed, not_found, withheld and failed phone statuses', () => {
    const p = enrichOutcome({ found: true, filled: ['contact_email'], credits_spent: 0, phone_status: 'pending' })
    assert.match(p.text, /looking for the mobile number/)
    assert.match(p.text, /9 credits held/)

    const r = enrichOutcome({ found: true, filled: ['contact_phone'], credits_spent: 9, phone_status: 'revealed' })
    assert.equal(r.tone, 'success')
    assert.match(r.text, /Filled in: phone\. 9 credits used/)

    const nf = enrichOutcome({ found: true, filled: [], credits_spent: 1, phone_status: 'not_found' })
    assert.match(nf.text, /No mobile number was found\. 1 credit used/)

    const wh = enrichOutcome({ found: true, filled: [], credits_spent: 9, phone_status: 'withheld', not_stored: [] })
    assert.equal(wh.tone, 'warning')
    assert.match(wh.text, /Mobile number was not saved/)

    const fl = enrichOutcome({ found: true, filled: [], credits_spent: 0, phone_status: 'failed' })
    assert.equal(fl.tone, 'warning')
    assert.match(fl.text, /stay on hold until a manager/)
  })
})

describe('who sees Enrich, the mobile box, and list checkboxes', () => {
  const base = { lead: { status: 'new', contact_email: 'a@acme.com', contact_phone: null }, caps: { spend: true, mobile: true }, available: true, apolloConfigured: true, canEditDetails: true }

  it('shows Enrich even when the lead already has an email', () => {
    assert.deepStrictEqual(canEnrichLead(base), { show: true, ok: true, mode: 'enrich', reason: null })
  })

  it('switches already-enriched leads to Find mobile only when a mobile can still be requested, else hides it', () => {
    const enriched = { enriched_at: '2026-12-24T05:00:00', phone_status: null }
    assert.deepStrictEqual(canEnrichLead({ ...base, enrichment: enriched }), { show: true, ok: true, mode: 'mobile', reason: null })
    assert.equal(canEnrichLead({ ...base, enrichment: enriched, apolloConfigured: false }).mode, 'mobile')
    assert.equal(canEnrichLead({ ...base, enrichment: enriched, apolloConfigured: false }).needsKey, true)
    assert.equal(canEnrichLead({ ...base, enrichment: enriched, caps: { spend: true, mobile: false } }).show, false)
    assert.equal(canEnrichLead({ ...base, enrichment: enriched, lead: { status: 'new', contact_phone: '+919876543210' } }).show, false)
    assert.equal(canEnrichLead({ ...base, enrichment: { ...enriched, phone_status: 'pending' } }).show, false)
    assert.equal(canEnrichLead({ ...base, enrichment: { ...enriched, phone_status: 'revealed' } }).show, false)
    assert.equal(canEnrichLead({ ...base, enrichment: { ...enriched, phone_status: 'not_found' } }).show, false)
    // Even if Apollo isn't configured, an already-enriched lead with nothing left to ask hides the button.
    assert.equal(canEnrichLead({ ...base, enrichment: { ...enriched, phone_status: 'revealed' }, apolloConfigured: false }).show, false)
  })

  it('disables the button while enrichment is loading or failed to load so it never offers a wrong price', () => {
    const loading = canEnrichLead({ ...base, enrichmentLoading: true })
    assert.equal(loading.show, true)
    assert.equal(loading.ok, false)
    assert.match(loading.reason, /Checking/)
    const failed = canEnrichLead({ ...base, enrichmentError: new Error('500') })
    assert.equal(failed.show, true)
    assert.equal(failed.ok, false)
    assert.match(failed.reason, /Couldn’t check/)
  })

  it('hides Enrich when closed, not editable, prospecting closed, or missing spend permission', () => {
    for (const status of ['qualified', 'converted', 'disqualified']) {
      assert.equal(canEnrichLead({ ...base, lead: { status } }).show, false, status)
    }
    assert.equal(canEnrichLead({ ...base, available: false }).show, false)
    assert.equal(canEnrichLead({ ...base, caps: { spend: false } }).show, false)
    assert.equal(canEnrichLead({ ...base, canEditDetails: false }).show, false)
  })

  it('disables Enrich with needsKey when Apollo has no key', () => {
    const a = canEnrichLead({ ...base, apolloConfigured: false })
    assert.equal(a.show, true)
    assert.equal(a.ok, false)
    assert.equal(a.needsKey, true)
  })

  it('shows mobile box only with reveal_mobile, no phone, and unhandled phone_status', () => {
    assert.equal(canAskEnrichMobile({ lead: { contact_phone: null }, enrichment: null, caps: { mobile: true } }), true)
    assert.equal(canAskEnrichMobile({ lead: { contact_phone: null }, enrichment: { phone_status: null }, caps: { mobile: true } }), true)
    assert.equal(canAskEnrichMobile({ lead: { contact_phone: null }, enrichment: null, caps: { mobile: false } }), false)
    assert.equal(canAskEnrichMobile({ lead: { contact_phone: '+919876543210' }, enrichment: null, caps: { mobile: true } }), false)
    for (const phone_status of ['pending', 'revealed', 'not_found', 'failed', 'withheld']) {
      assert.equal(canAskEnrichMobile({ lead: { contact_phone: null }, enrichment: { phone_status }, caps: { mobile: true } }), false, phone_status)
    }
  })

  it('selects leads for assign and enrich correctly on the Leads list', () => {
    assert.equal(canAssignLeadRow({ status: 'new', owner: null }, { canAssign: true, openStatuses: OPEN_LEAD_STATUSES }), true)
    assert.equal(canAssignLeadRow({ status: 'new', owner: { id: 'u1' } }, { canAssign: true, openStatuses: OPEN_LEAD_STATUSES }), false)
    assert.equal(canEnrichLeadRow({ status: 'new', owner: { id: 'me' } }, { available: true, canSpend: true, canAssign: false, userId: 'me' }), true)
    assert.equal(canEnrichLeadRow({ status: 'new', owner: { id: 'other' } }, { available: true, canSpend: true, canAssign: false, userId: 'me' }), false)
    assert.equal(canEnrichLeadRow({ status: 'new', owner: { id: 'other' } }, { available: true, canSpend: true, canAssign: true, userId: 'me' }), true)
    assert.equal(canEnrichLeadRow({ status: 'qualified', owner: null }, { available: true, canSpend: true, canAssign: true, userId: 'me' }), false)
    assert.equal(canEnrichLeadRow({ status: 'new', owner: null }, { available: false, canSpend: true, canAssign: true, userId: 'me' }), false)
  })

  it('disables bulk Assign with a reason when selected leads already have owners or are closed', () => {
    assert.equal(bulkAssignDisabledReason([{ status: 'new', owner: null }]), null)
    assert.match(bulkAssignDisabledReason([{ status: 'new', owner: { id: 'u1' } }]), /already has an assigned salesperson/)
    assert.match(bulkAssignDisabledReason([{ status: 'new', owner: { id: 'u1' } }, { status: 'contacted', owner: { id: 'u2' } }]), /2 selected leads already have/)
    assert.match(bulkAssignDisabledReason([{ status: 'disqualified', owner: null }]), /closed/)
  })

  it('explains what will be looked up', () => {
    assert.match(enrichLookupText({ contact_email: 'a@acme.com', contact_name: 'Asha' }), /a@acme\.com/)
    assert.match(enrichLookupText({ contact_name: 'Asha', company_name: 'Acme' }), /Asha at Acme/)
  })
})

describe('From Apollo details, safe links, credits and history labels', () => {
  it('shows From Apollo only when there is stored data', () => {
    assert.equal(hasEnrichmentDetails(null), false)
    assert.equal(hasEnrichmentDetails({}), false)
    assert.equal(hasEnrichmentDetails({ email_status: null, phone_status: null }), false)
    assert.equal(hasEnrichmentDetails({ title: 'CTO' }), true)
    assert.equal(hasEnrichmentDetails({ employee_count: 0 }), true)
    assert.equal(hasEnrichmentDetails({ enriched_at: '2026-12-24T05:00:00' }), true)
    assert.equal(enrichmentPlaceLine({ city: 'Pune', region: 'Maharashtra', country: 'IN' }), 'Pune, Maharashtra, India')
  })

  it('allows only http and https links for website and LinkedIn', () => {
    assert.equal(safeEnrichLink('https://linkedin.com/in/asha'), 'https://linkedin.com/in/asha')
    assert.equal(safeEnrichLink('http://acme.com'), 'http://acme.com/')
    assert.equal(safeEnrichLink('acme.com'), 'https://acme.com/')
    for (const bad of ['javascript:alert(1)', 'data:text/html,<script>', 'vbscript:1', 'ftp://acme.com', 'mailto:a@b.com', '']) {
      assert.equal(safeEnrichLink(bad), null, bad)
    }
  })

  it('labels enrich credit questions, lead credit uses, and enriched history events', () => {
    assert.match(creditQuestion('enrich', { limit: 100, remaining: 50, held: 0 }).text, /1 credit if Apollo finds/)
    assert.match(creditQuestion('enrich_mobile', { limit: 100, remaining: 50, held: 0 }).text, /up to 9 credits in all/)
    assert.equal(creditQuestion('enrich_mobile', { limit: 100, remaining: 8, held: 0 }).canAfford, false)
    assert.equal(creditUseLabel({ lead_id: 'l1', kind: 'email' }), 'Lead enrichment')
    assert.equal(LEAD_EVENT_LABELS.enriched, 'Enriched with Apollo')
  })
})
