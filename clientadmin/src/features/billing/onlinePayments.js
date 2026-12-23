// Pure rules of the online payments settings (no React, tested in tests/online_payments.test.mjs).

export const DEFAULT_REMINDER_DAYS = [-3, 0, 3, 7, 14]
// The server drops a reminder missed by more than this many days.
export const REMINDER_CATCH_UP_DAYS = 7

export const EVENT_STATUS_LABELS = { pending: 'Waiting', processed: 'Recorded', ignored: 'Ignored', failed: 'Failed' }

export const razorpayForm = (saved) => ({
  enabled: Boolean(saved?.enabled),
  key_id: saved?.key_id || '',
  key_secret: '',
  webhook_secret: '',
})

// Only what changed. A blank secret keeps the saved one, so it is never sent.
export function razorpayChanges(form, saved) {
  const changes = {}
  if (form.enabled !== Boolean(saved?.enabled)) changes.enabled = form.enabled
  if (form.key_id.trim() !== (saved?.key_id || '')) changes.key_id = form.key_id.trim()
  for (const key of ['key_secret', 'webhook_secret']) {
    if (form[key].trim()) changes[key] = form[key].trim()
  }
  return changes
}

// What is still missing before online payments can be switched on.
export function razorpayMissing(form, saved) {
  if (!form.enabled) return []
  const missing = []
  if (!form.key_id.trim()) missing.push('the key ID')
  if (!form.key_secret.trim() && !saved?.has_key_secret) missing.push('the key secret')
  if (!form.webhook_secret.trim() && !saved?.has_webhook_secret) missing.push('the webhook secret')
  return missing
}

// "-3, 0, 3" → { days: [-3, 0, 3] } or { error }. The server's limits: 1–10 days from -30 to 90.
export function parseReminderDays(text) {
  const parts = String(text).split(/[\s,;]+/).filter(Boolean)
  if (parts.length === 0) return { error: 'Enter at least one day.' }
  if (!parts.every((part) => /^-?\d+$/.test(part))) return { error: 'Use whole numbers separated by commas.' }
  const days = [...new Set(parts.map(Number))].sort((a, b) => a - b)
  if (days.length > 10) return { error: 'Use at most 10 days.' }
  if (days[0] < -30 || days.at(-1) > 90) return { error: 'Each day must be between -30 and 90.' }
  return { days }
}

const plural = (n) => `${n} day${n === 1 ? '' : 's'}`

export function describeReminderDays(days) {
  return days
    .map((day) => (day < 0 ? `${plural(-day)} before the due date` : day === 0 ? 'on the due date' : `${plural(day)} after it`))
    .join(', ')
}

// An invoice more overdue than this is never reminded.
export const reminderCutoffDays = (days) => Math.max(...days) + REMINDER_CATCH_UP_DAYS

// Issued tax invoices, debit and credit notes are the documents emailed to the customer.
export const isEmailable = (inv) =>
  ['tax_invoice', 'debit_note', 'credit_note'].includes(inv.doc_type) && !['draft', 'pending_approval', 'cancelled'].includes(inv.status)
