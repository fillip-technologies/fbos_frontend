import { describe, it } from 'node:test'
import assert from 'node:assert'
import { readFileSync } from 'node:fs'

import {
  allowedChannelsFor, draftOf, filterModules, offSwitches, preferencesFrom, renderPreview, sameDraft, summaryOf, reachOf, joinWords, toggled, unknownVariables,
  usableChannels, withValidFallback, recipientOptions, reachesNobody, hasMessage,
} from '../src/features/notifications/settingsUtils.js'

const setting = { enabled: true, staff_channels: ['in_app', 'email'], customer_channels: [], fallback_channel: 'in_app', recipients: ['assignee'], locked: false }

describe('notification settings drafts', () => {
  it('copies the setting so editing the draft leaves the server value alone', () => {
    const draft = draftOf(setting)
    draft.staff_channels.push('sms')
    assert.deepEqual(setting.staff_channels, ['in_app', 'email'])
  })

  it('compares channel lists without regard to order', () => {
    assert.equal(sameDraft(draftOf(setting), { ...draftOf(setting), staff_channels: ['email', 'in_app'] }), true)
    assert.equal(sameDraft(draftOf(setting), { ...draftOf(setting), recipients: [] }), false)
  })

  it('drops a fallback whose channel was switched off', () => {
    const next = withValidFallback({ ...draftOf(setting), staff_channels: ['email'] })
    assert.equal(next.fallback_channel, null)
    assert.equal(withValidFallback(draftOf(setting)).fallback_channel, 'in_app')
  })

  it('toggles a value in a list', () => {
    assert.deepEqual(toggled(['a'], 'b', true), ['a', 'b'])
    assert.deepEqual(toggled(['a', 'b'], 'a', false), ['b'])
    assert.deepEqual(toggled(['a'], 'a', true), ['a'])
  })

  it('reads as a sentence', () => {
    assert.equal(summaryOf({ ...setting, enabled: false }), 'Off')
    assert.equal(summaryOf({ ...setting, staff_channels: [] }), 'On, but nobody gets it. Choose a channel.')
    assert.equal(reachOf({ ...setting, staff_channels: [], customer_channels: [] }).warn, true)
    assert.equal(
      summaryOf({ ...setting, recipients: ['admins', 'affected_user'], staff_channels: ['in_app', 'email'], customer_channels: [] }),
      'Admins and the person it is about get it in the app and by email.',
    )
    assert.equal(
      summaryOf({ ...setting, recipients: ['assignee'], staff_channels: ['in_app'], customer_channels: ['whatsapp'] }),
      'The assignee gets it in the app. The customer gets it on WhatsApp.',
    )
    assert.equal(summaryOf({ ...setting, recipients: [], staff_channels: ['sms'], customer_channels: [] }),
      'The people the notice names get it by SMS.')
    assert.equal(joinWords(['a', 'b', 'c']), 'a, b and c')
  })
})

describe('channels and events', () => {
  const channels = [
    { channel_type: 'in_app', status: 'active' },
    { channel_type: 'sms', status: 'not_set_up' },
    { channel_type: 'email', status: 'disabled' },
  ]
  it('offers connected channels and keeps one that is in use', () => {
    assert.deepEqual(usableChannels(channels).map((c) => c.channel_type), ['in_app'])
    assert.deepEqual(usableChannels(channels, ['email']).map((c) => c.channel_type), ['in_app', 'email'])
  })

  it('restricts choices to allowed_channels when the event specifies them', () => {
    const active = [
      { channel_type: 'in_app', status: 'active' },
      { channel_type: 'email', status: 'active' },
      { channel_type: 'whatsapp', status: 'active' },
    ]
    assert.deepEqual(allowedChannelsFor(active, ['in_app']).map((c) => c.channel_type), ['in_app'])
    assert.deepEqual(allowedChannelsFor(active, ['in_app'], ['email']).map((c) => c.channel_type), ['in_app'])
    assert.deepEqual(allowedChannelsFor(active, null).map((c) => c.channel_type), ['in_app', 'email', 'whatsapp'])
  })

  it('searches label, description and code by every word', () => {
    const modules = [{ module: 'delivery', label: 'Work', events: [
      { code: 'delivery.task.assigned.v1', label: 'A task is assigned', description: 'Tell the assignee' },
      { code: 'finance.expense.approved.v1', label: 'Expense approved', description: 'Tell the requester' },
    ] }]
    assert.equal(filterModules(modules, 'task assignee')[0].events.length, 1)
    assert.equal(filterModules(modules, 'nothing here').length, 0)
    assert.equal(filterModules(modules, '  ')[0].events.length, 2)
  })

  it('offers exactly the recipients the server lists', () => {
    assert.deepEqual(recipientOptions({ available_recipients: ['approvers', 'admins'] }), ['approvers', 'admins'])
    assert.deepEqual(recipientOptions({}), [])
  })
})

describe('an event that reaches nobody', () => {
  const base = { enabled: true, staff_channels: ['in_app'], customer_channels: [], recipients: ['assignee'], fallback_channel: null, locked: false }
  it('is fine with a channel and a person', () => assert.equal(reachesNobody(base), false))
  it('is nobody with no channel at all', () => assert.equal(reachesNobody({ ...base, staff_channels: [] }), true))
  it('is nobody with no one named and no customer channel', () => {
    assert.equal(reachesNobody({ ...base, recipients: [] }), true)
    assert.equal(reachesNobody({ ...base, recipients: ['customer'] }), true)
  })
  it('is fine with no one named when a customer channel is on', () => {
    assert.equal(reachesNobody({ ...base, recipients: [], customer_channels: ['email'] }), false)
  })
  it('is never asked when the event is off', () => assert.equal(reachesNobody({ ...base, enabled: false, staff_channels: [] }), false))
})

describe('customer messages', () => {
  const templates = [{ event_type: 'revenue.proposal.sent.v1', channel_type: 'whatsapp' }]
  it('knows whether the company has written a message for an event and channel', () => {
    assert.equal(hasMessage(templates, 'revenue.proposal.sent.v1', 'whatsapp'), true)
    assert.equal(hasMessage(templates, 'revenue.proposal.sent.v1', 'sms'), false)
    assert.equal(hasMessage(templates, 'revenue.quotation.sent.v1', 'whatsapp'), false)
    assert.equal(hasMessage(undefined, 'x', 'sms'), false)
  })
})

describe('message templates', () => {
  it('fills known variables and flags unknown ones', () => {
    assert.equal(renderPreview('{{task_code}} is due', ['task_code']), 'TSK-104 is due')
    assert.equal(renderPreview('{{nope}}', ['task_code']), '{{nope}}')
    assert.deepEqual(unknownVariables('{{task_code}} {{nope}} {{nope}}', ['task_code']), ['nope'])
  })
})

describe('my notifications', () => {
  it('stores only the switches that are off', () => {
    const rows = preferencesFrom({ 'tasks:email': true, 'tasks:sms': false })
    assert.deepEqual(rows, [{ event_category: 'tasks', channel_type: 'email', enabled: false }])
    assert.deepEqual(offSwitches(rows), { 'tasks:email': true })
  })

  it('keeps no switch for a locked kind', () => {
    assert.deepEqual(preferencesFrom({ 'approvals:email': true, 'tasks:email': true }, ['approvals']).map((r) => r.event_category), ['tasks'])
  })
})

describe('wiring', () => {
  const app = readFileSync(new URL('../src/app/App.jsx', import.meta.url), 'utf8')
  it('guards /settings/notifications with ACCESS.manageNotifications', () => {
    assert.match(app, /<Route path="\/settings\/notifications" element=\{<RequireAccess rule=\{ACCESS\.manageNotifications\}><NotificationSettings \/><\/RequireAccess>\} \/>/)
  })
})

describe('channel setup words', () => {
  it('reads a country code as typed', async () => {
    const { countryCodeOf, providerLabel, credentialLabel } = await import('../src/features/notifications/settingsUtils.js')
    assert.equal(countryCodeOf('+91'), '91')
    assert.equal(countryCodeOf(' 971 '), '971')
    assert.equal(countryCodeOf('0'), null)
    assert.equal(countryCodeOf('1234'), null)
    assert.equal(countryCodeOf('ab'), null)
    assert.equal(providerLabel('waalfa'), 'Waalfa')
    assert.equal(credentialLabel('api_token'), 'API token')
  })
})

describe('provider templates', () => {
  it('names the template ID per provider and knows Twilio takes none', async () => {
    const u = await import('../src/features/notifications/settingsUtils.js')
    assert.equal(u.templateIdHelp('msg91').label, 'MSG91 flow ID')
    assert.equal(u.templateIdHelp('fast2sms').label, 'Fast2SMS message ID')
    assert.equal(u.templateIdHelp('twilio'), null)
    assert.equal(u.templateIdHelp('someone_new').label, 'Template ID')
    assert.equal(u.usesProviderTemplate('sms'), true)
    assert.equal(u.usesProviderTemplate('email'), false)
    assert.deepEqual(u.cleanValues([' {{task_code}} ', '', '  ']), ['{{task_code}}'])
    assert.equal(u.providerLabel('fast2sms'), 'Fast2SMS')
    assert.equal(u.credentialLabel('account_sid'), 'Account SID')
  })
})
