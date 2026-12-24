// Who may see and do what on Prospects, and which buttons the status, the country rule and the
// do-not-contact list switch off (features/prospects/rules.js, access.js).
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { navItemOpen, prospectCaps } from '../src/features/prospects/access.js'
import { bulkSelectable, canFindContact, prospectActions, ruleAllows } from '../src/features/prospects/rules.js'
import { leadSourceLabel, LEAD_SOURCE_LABELS, LEAD_SOURCES } from '../src/features/sales/utils.js'

const person = (...permissions) => ({ id: 'u1', user_type: 'employee', permissions })
const admin = { id: 'a1', user_type: 'client_admin', permissions: [] }
const READ = 'revenue.prospect.read'
const WRITE = 'revenue.prospect.write'
const LEADS = 'revenue.lead.write'
const ASSIGN = 'revenue.lead.assign'
const SPEND = 'revenue.prospect.spend_credits'
const MOBILE = 'revenue.prospect.reveal_mobile'

const prospect = (over = {}) => ({
  id: 'p1', kind: 'person', source: 'apollo', status: 'new', owner_user_id: null, country: 'IN',
  country_rule: { country: 'IN', rule: 'email_allowed', origin: 'default' }, do_not_contact: false,
  contact_email: null, contact_phone: null, email_revealed_at: null, phone_status: null, ...over,
})

describe('prospectCaps', () => {
  it('reads each permission on its own', () => {
    const caps = prospectCaps(person(READ, SPEND))
    assert.deepStrictEqual(
      [caps.read, caps.write, caps.spend, caps.mobile, caps.manage, caps.assign],
      [true, false, true, false, false, false],
    )
    assert.equal(caps.userId, 'u1')
  })
  it('gives a client administrator everything', () => {
    const caps = prospectCaps(admin)
    assert.ok(caps.read && caps.write && caps.spend && caps.mobile && caps.manage)
  })
  it('gives nobody anything while signed out', () => {
    assert.equal(prospectCaps(null).read, false)
  })
})

describe('navItemOpen', () => {
  const page = { to: '/prospects', access: { permissions: [READ] }, needs: 'prospecting' }
  it('hides the page until prospecting is known to be open, even for someone who may read prospects', () => {
    assert.equal(navItemOpen(page, person(READ)), false)
    assert.equal(navItemOpen(page, person(READ), { prospecting: false }), false)
    assert.equal(navItemOpen(page, person(READ), { prospecting: true }), true)
  })
  it('still needs the permission when prospecting is open', () => {
    assert.equal(navItemOpen(page, person(WRITE), { prospecting: true }), false)
  })
  it('leaves every other page alone', () => {
    const leads = { to: '/leads', access: { permissions: ['revenue.lead.read'] } }
    assert.equal(navItemOpen(leads, person('revenue.lead.read')), true)
    assert.equal(navItemOpen(leads, person()), false)
  })
})

describe('ruleAllows', () => {
  it('lets email_allowed do everything, call_only the phone and the lead, blocked nothing', () => {
    assert.deepStrictEqual(['email', 'phone', 'lead'].map((c) => ruleAllows('email_allowed', c)), [true, true, true])
    assert.deepStrictEqual(['email', 'phone', 'lead'].map((c) => ruleAllows('call_only', c)), [false, true, true])
    assert.deepStrictEqual(['email', 'phone', 'lead'].map((c) => ruleAllows('blocked', c)), [false, false, false])
    assert.equal(ruleAllows(undefined, 'lead'), false)
  })
})

describe('prospectActions', () => {
  const caps = prospectCaps(person(READ, WRITE, LEADS, SPEND, MOBILE))

  it('allows a free prospect everything its country allows', () => {
    const a = prospectActions(prospect(), caps)
    for (const key of ['edit', 'shortlist', 'reject', 'take', 'addAsLead', 'revealEmail', 'revealMobile']) assert.ok(a[key].ok, key)
    assert.equal(a.free.show, false)
  })

  it('shows nothing the person has no permission for', () => {
    const a = prospectActions(prospect(), prospectCaps(person(READ)))
    for (const key of ['edit', 'shortlist', 'reject', 'take', 'addAsLead', 'revealEmail', 'revealMobile']) assert.equal(a[key].show, false, key)
  })

  it('hides the mobile for someone who may reveal emails only', () => {
    const a = prospectActions(prospect(), prospectCaps(person(READ, WRITE, SPEND)))
    assert.equal(a.revealEmail.show, true)
    assert.equal(a.revealMobile.show, false)
  })

  it('switches off adding as a lead and every reveal in a blocked country, with the reason', () => {
    const blocked = prospect({ country: 'DE', country_rule: { country: 'DE', rule: 'blocked', origin: 'default' } })
    const a = prospectActions(blocked, caps)
    for (const key of ['addAsLead', 'revealEmail', 'revealMobile']) {
      assert.equal(a[key].show, true, key)
      assert.equal(a[key].ok, false, key)
      assert.match(a[key].reason, /Germany is blocked/, key)
    }
  })

  it('says an unknown country needs setting first', () => {
    const unknown = prospect({ country: null, country_rule: { country: null, rule: 'blocked', origin: 'default' } })
    assert.match(prospectActions(unknown, caps).revealEmail.reason, /country is unknown/)
  })

  it('allows the mobile and the lead, not the email, where the rule is calls only', () => {
    const a = prospectActions(prospect({ country_rule: { country: 'AE', rule: 'call_only', origin: 'reviewed' }, country: 'AE' }), caps)
    assert.equal(a.revealEmail.ok, false)
    assert.match(a.revealEmail.reason, /calls only/)
    assert.equal(a.revealMobile.ok, true)
    assert.equal(a.addAsLead.ok, true)
  })

  it('switches off reveals and the lead for a do-not-contact prospect', () => {
    const a = prospectActions(prospect({ do_not_contact: true }), caps)
    for (const key of ['addAsLead', 'revealEmail', 'revealMobile']) assert.match(a[key].reason, /do-not-contact/, key)
  })

  it('switches off reveals and the lead for a rejected prospect, and offers shortlisting again', () => {
    const a = prospectActions(prospect({ status: 'rejected' }), caps)
    assert.equal(a.revealEmail.ok, false)
    assert.equal(a.addAsLead.ok, false)
    assert.equal(a.shortlist.ok, true)
    assert.equal(a.reject.show, false)
  })

  it('freezes a prospect that is already a lead', () => {
    const a = prospectActions(prospect({ status: 'added_as_lead', lead_id: 'l1' }), caps)
    for (const key of ['edit', 'shortlist', 'reject', 'addAsLead']) assert.equal(a[key].ok, false, key)
    assert.match(a.addAsLead.reason, /already a lead/)
    assert.equal(a.take.show, false)
  })

  it('stops a prospect somebody else handles, unless the person is a sales manager', () => {
    const theirs = prospect({ owner_user_id: 'u2' })
    const a = prospectActions(theirs, caps)
    assert.equal(a.edit.ok, false)
    assert.match(a.edit.reason, /Someone else handles/)
    assert.equal(a.take.show, false)
    assert.equal(a.free.show, false)
    const manager = prospectActions(theirs, prospectCaps(person(READ, WRITE, LEADS, ASSIGN)))
    assert.ok(manager.edit.ok && manager.free.show && manager.give.show)
  })

  it('lets the person who handles it let it go, but only managers give it away', () => {
    const mine = prospectActions(prospect({ owner_user_id: 'u1' }), caps)
    assert.equal(mine.free.show, true)
    assert.equal(mine.give.show, false)
  })

  it('hides reveals for what Apollo did not find, and ones already revealed', () => {
    assert.equal(prospectActions(prospect({ source: 'opencorporates', kind: 'company' }), caps).revealEmail.show, false)
    assert.equal(prospectActions(prospect({ email_revealed_at: '2026-12-23T10:00:00' }), caps).revealEmail.show, false)
    for (const phone_status of ['pending', 'revealed', 'not_found', 'failed', 'withheld']) {
      assert.equal(prospectActions(prospect({ phone_status }), caps).revealMobile.show, false, phone_status)
    }
    assert.equal(prospectActions(prospect({ contact_phone: '+919876543210' }), caps).revealMobile.show, false)
  })

  it('switches reveals off while Apollo has no key', () => {
    const a = prospectActions(prospect(), caps, { apolloConfigured: false })
    assert.equal(a.revealEmail.ok, false)
    assert.match(a.revealEmail.reason, /isn’t set up/)
  })
})

describe('bulkSelectable', () => {
  const caps = prospectCaps(person(READ, WRITE))
  it('ticks only what the person may change', () => {
    assert.equal(bulkSelectable(prospect(), caps), true)
    assert.equal(bulkSelectable(prospect({ owner_user_id: 'u2' }), caps), false)
    assert.equal(bulkSelectable(prospect({ status: 'added_as_lead' }), caps), false)
    assert.equal(bulkSelectable(prospect(), prospectCaps(person(READ))), false)
  })
})

describe('canFindContact', () => {
  const caps = prospectCaps(person(SPEND, LEADS))
  const base = { lead: { contact_email: null }, caps, available: true, apolloConfigured: true, canEditDetails: true }
  it('shows the button on an editable lead with no email when prospecting is open', () => {
    assert.deepStrictEqual(canFindContact(base), { show: true, ok: true, reason: null })
  })
  it('hides it unless every condition holds', () => {
    assert.equal(canFindContact({ ...base, available: false }).show, false)
    assert.equal(canFindContact({ ...base, caps: prospectCaps(person(LEADS)) }).show, false)
    assert.equal(canFindContact({ ...base, canEditDetails: false }).show, false)
    assert.equal(canFindContact({ ...base, lead: { contact_email: 'a@b.co' } }).show, false)
  })
  it('shows it switched off, with the reason, while Apollo has no key', () => {
    const a = canFindContact({ ...base, apolloConfigured: false })
    assert.equal(a.show, true)
    assert.equal(a.ok, false)
    assert.ok(a.reason)
  })
})

describe('lead source labels', () => {
  it('names every prospecting source, and leaves the ones typed in by hand as they were', () => {
    for (const code of ['apollo', 'opencorporates', 'companies_house', 'colorado', 'domain_feed', 'manual']) {
      assert.ok(LEAD_SOURCE_LABELS[code], code)
      assert.notEqual(leadSourceLabel(code), code)
    }
    assert.deepStrictEqual(Object.keys(LEAD_SOURCES), ['website', 'referral', 'campaign', 'walk_in', 'partner', 'other'])
    assert.equal(leadSourceLabel('website'), 'Website')
    assert.equal(leadSourceLabel('somewhere_new'), 'somewhere_new')
    assert.equal(leadSourceLabel(null), '—')
  })
})
