// Notification settings: the pure parts (no React), tested in tests/notification_settings.test.mjs.

export const CHANNEL_LABELS = {
  in_app: 'In the app',
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  webhook: 'Webhook',
}

export const channelLabel = (type) => CHANNEL_LABELS[type] || type.replace(/_/g, ' ')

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
export function summaryOf(setting, channelNames = channelLabel) {
  if (!setting.enabled) return 'Off'
  const staff = setting.staff_channels.map(channelNames)
  const customer = setting.customer_channels.map(channelNames)
  const parts = []
  if (staff.length) parts.push(`Staff: ${staff.join(', ')}`)
  if (customer.length) parts.push(`Customer: ${customer.join(', ')}`)
  return parts.length ? parts.join(' · ') : 'On, no channel chosen'
}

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
