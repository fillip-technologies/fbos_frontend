// Notification settings: the pure parts (no React), tested in tests/notification_settings.test.mjs.

export const CHANNEL_LABELS = {
  in_app: 'In the app',
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  webhook: 'Webhook',
}

// Provider codes and credential names as people read them.
export const PROVIDER_LABELS = { fake: 'Test only (sends nothing)', waalfa: 'Waalfa', msg91: 'MSG91', fast2sms: 'Fast2SMS', twilio: 'Twilio' }
export const providerLabel = (code) => PROVIDER_LABELS[code] || code.replace(/_/g, ' ')
export const CREDENTIAL_LABELS = {
  api_token: 'API token', phone_number_id: 'WhatsApp phone number ID',
  authkey: 'Auth key', api_key: 'API key', account_sid: 'Account SID', auth_token: 'Auth token',
}

// ---- Templates registered with the provider (Indian SMS under DLT, WhatsApp) ----

// Channels whose messages go through a template the provider holds.
export const TEMPLATE_CHANNELS = ['sms', 'whatsapp']
export const usesProviderTemplate = (channelType) => TEMPLATE_CHANNELS.includes(channelType)

// The channel's default message: used by every event that has none of its own.
export const DEFAULT_TEMPLATE_EVENT = {
  code: 'default',
  label: 'Every event',
  variables: ['title', 'body', 'customer_name'],
}

// What the template ID is called at each provider, and where to find it. null: the provider takes none.
const TEMPLATE_ID_HELP = {
  msg91: { label: 'MSG91 flow ID', help: 'The flow’s ID in MSG91, with your DLT template mapped to it. Name its variables VAR1, VAR2… in the order below.' },
  fast2sms: { label: 'Fast2SMS message ID', help: 'The message ID Fast2SMS’s DLT Manager shows for the approved template.' },
  twilio: null,
  waalfa: { label: 'WhatsApp template name', help: 'A template Meta has approved. Its variables {{1}}, {{2}}… take the values below, in order.' },
  fake: { label: 'Template ID', help: 'The test provider sends nothing, so any ID works.' },
}
export function templateIdHelp(provider) {
  if (provider in TEMPLATE_ID_HELP) return TEMPLATE_ID_HELP[provider]
  return { label: 'Template ID', help: 'The ID your provider gave the registered template.' }
}

// Values as typed: trimmed, empty rows dropped.
export const cleanValues = (values) => (values || []).map((v) => v.trim()).filter(Boolean)
export const credentialLabel = (name) => CREDENTIAL_LABELS[name] || name.replace(/_/g, ' ')

// A country code as typed ("+91", " 971 "): its digits, or null when it isn't one (1 to 3 digits, no leading 0).
export function countryCodeOf(text) {
  const code = String(text ?? '').trim().replace(/^\+/, '')
  return /^[1-9][0-9]{0,2}$/.test(code) ? code : null
}

export const channelLabel = (type) => CHANNEL_LABELS[type] || type.replace(/_/g, ' ')

// Where a notice stands in the delivery log, as the server names it.
export const DELIVERY_STATUSES = ['pending', 'sending', 'sent', 'delivered', 'failed', 'skipped']

export const RECIPIENT_LABELS = {
  assignee: 'The assignee',
  reviewer: 'The reviewer',
  requester: 'Whoever asked',
  watchers: 'Watchers',
  unit_head: "The team's head",
  owner: 'The owner',
  approvers: 'The approvers',
  affected_user: 'The person it is about',
  manager: 'Their manager',
  admins: 'Admins',
  customer: 'The customer',
}

export const recipientLabel = (code) => RECIPIENT_LABELS[code] || code.replace(/_/g, ' ')

// Who an event can be sent to: the roles its producer really sends, plus admins (the server's list).
export function recipientOptions(event) {
  return event.available_recipients ?? []
}

// Whether the company has written the message for an event on a channel.
export function hasMessage(templates, eventCode, channelType) {
  return (templates ?? []).some((t) => t.event_type === eventCode && t.channel_type === channelType)
}

// A draft that is switched on but would reach nobody: no channel at all, or nobody named and no customer channel.
export function reachesNobody(draft) {
  if (!draft.enabled) return false
  const noChannel = draft.staff_channels.length === 0 && draft.customer_channels.length === 0
  const people = draft.recipients.filter((code) => code !== 'customer')
  return noChannel || (people.length === 0 && draft.customer_channels.length === 0)
}

// What the table edits for one event, from the setting the server sent.
export function draftOf(setting) {
  return {
    enabled: setting.enabled,
    staff_channels: [...setting.staff_channels],
    customer_channels: [...setting.customer_channels],
    fallback_channel: setting.fallback_channel || null,
    recipients: [...setting.recipients],
    locked: setting.locked,
  }
}

const sameSet = (a, b) => a.length === b.length && [...a].sort().every((v, i) => v === [...b].sort()[i])

export function sameDraft(a, b) {
  return (
    a.enabled === b.enabled &&
    a.locked === b.locked &&
    (a.fallback_channel || null) === (b.fallback_channel || null) &&
    sameSet(a.staff_channels, b.staff_channels) &&
    sameSet(a.customer_channels, b.customer_channels) &&
    sameSet(a.recipients, b.recipients)
  )
}

// One change to a draft: switch a value in a list on or off.
export function toggled(list, value, on) {
  const without = list.filter((v) => v !== value)
  return on ? [...without, value] : without
}

// The fallback has to be a channel that is still switched on for staff.
export function withValidFallback(draft) {
  if (draft.fallback_channel && !draft.staff_channels.includes(draft.fallback_channel)) {
    return { ...draft, fallback_channel: null }
  }
  return draft
}

// Channels an admin can tick: connected and active ones. A channel in use stays visible even if it was disabled since.
export function usableChannels(channels, inUse = []) {
  return channels.filter((c) => c.status === 'active' || inUse.includes(c.channel_type))
}

// Filters usable channels to an event's `allowed_channels` when the catalog restricts them.
export function allowedChannelsFor(channels, allowedChannels, inUse = []) {
  const usable = usableChannels(channels, inUse)
  if (!Array.isArray(allowedChannels)) return usable
  const allowed = new Set(allowedChannels)
  return usable.filter((c) => allowed.has(c.channel_type))
}

// Events whose label, description or code contain every word typed.
export function matchesSearch(event, query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = `${event.label} ${event.description} ${event.code}`.toLowerCase()
  return words.every((w) => haystack.includes(w))
}

// The modules with only the events that match, none left out when the search is empty.
export function filterModules(modules, query) {
  return modules
    .map((m) => ({ ...m, events: m.events.filter((e) => matchesSearch(e, query)) }))
    .filter((m) => m.events.length > 0)
}

// A sentence for the row's summary, so a row can be read without its boxes.
// How a channel reads inside a sentence: "in the app", "by email".
const CHANNEL_PHRASES = { in_app: 'in the app', email: 'by email', sms: 'by SMS', whatsapp: 'on WhatsApp', webhook: 'by webhook' }
const channelPhrase = (type) => CHANNEL_PHRASES[type] || `by ${channelLabel(type)}`
// Recipients that are several people, so the sentence says "get" rather than "gets".
const PLURAL_RECIPIENTS = new Set(['watchers', 'approvers', 'admins'])

// "a", "a and b", "a, b and c".
export function joinWords(words) {
  if (words.length <= 1) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

// Who gets an event and how, in one plain sentence. `warn`: it is on but reaches nobody.
export function reachOf(setting) {
  if (!setting.enabled) return { text: 'Off', warn: false }
  const parts = []
  if (setting.staff_channels.length) {
    const who = setting.recipients.filter((code) => code !== 'customer')
    const names = who.map((code, i) => (i === 0 ? recipientLabel(code) : recipientLabel(code).replace(/^The /, 'the ')))
    const plural = who.length !== 1 || PLURAL_RECIPIENTS.has(who[0])
    const subject = who.length ? joinWords(names) : 'The people the notice names'
    parts.push(`${subject} ${who.length && !plural ? 'gets' : 'get'} it ${joinWords(setting.staff_channels.map(channelPhrase))}.`)
  }
  if (setting.customer_channels.length) {
    parts.push(`The customer gets it ${joinWords(setting.customer_channels.map(channelPhrase))}.`)
  }
  if (!parts.length) return { text: 'On, but nobody gets it. Choose a channel.', warn: true }
  return { text: parts.join(' '), warn: false }
}

export const summaryOf = (setting) => reachOf(setting).text

// ---- Message templates ----

// Sample values for the preview, by the variable names the catalog offers.
const SAMPLE_VALUES = {
  task_code: 'TSK-104',
  task_title: 'Update the pricing page',
  actor_name: 'Asha Rao',
  due_date: '2026-12-31',
  task_link: '/tasks/104',
  customer_name: 'Northwind Traders',
  worker_name: 'Ravi Kumar',
  amount: '12,600.00 INR',
  link: '/open',
}

// `{{name}}` replaced by the sample value, or by the name in brackets when there is none.
export function renderPreview(text, variables = []) {
  return (text || '').replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi, (_, name) => {
    if (SAMPLE_VALUES[name]) return SAMPLE_VALUES[name]
    return variables.includes(name) ? `[${name.replace(/_/g, ' ')}]` : `{{${name}}}`
  })
}

// Variables used in the text that the event does not offer: they would show as they are.
export function unknownVariables(text, variables) {
  const used = [...(text || '').matchAll(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi)].map((m) => m[1])
  return [...new Set(used.filter((name) => !variables.includes(name)))]
}

// ---- My notifications (the person's own switches) ----

// Rows the server holds -> { 'tasks:email': true } for the switches turned off.
export function offSwitches(preferences) {
  const off = {}
  for (const p of preferences) if (!p.enabled) off[`${p.event_category}:${p.channel_type}`] = true
  return off
}

// The switches turned off -> the rows to save (only the "off" ones are stored; no row means on).
// A locked kind keeps no rows: the company ignores them, and they would only hide the notice if it is unlocked later.
export function preferencesFrom(off, lockedCategories = []) {
  return Object.keys(off)
    .filter((key) => off[key] && !lockedCategories.includes(key.split(':')[0]))
    .map((key) => {
      const [event_category, channel_type] = key.split(':')
      return { event_category, channel_type, enabled: false }
    })
}
