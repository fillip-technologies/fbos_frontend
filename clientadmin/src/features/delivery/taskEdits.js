// Words for the task's edit log (no React, tested in tests/task_edits.test.mjs): which detail changed and
// what it was and became. A value that was added or removed reads "empty".

const FIELD_LABELS = {
  title: 'Title',
  description: 'Description',
  priority: 'Priority',
  due_at: 'Due',
  estimate_minutes: 'Time estimate',
  progress_pct: 'Progress',
  'attributes.labels': 'Labels',
}
const PRIORITIES = { p1: 'Urgent', p2: 'High', p3: 'Normal', p4: 'Low' }

// "attributes.client_name" → "Client name"
export function editFieldLabel(field) {
  if (FIELD_LABELS[field]) return FIELD_LABELS[field]
  const key = String(field).replace(/^attributes\./, '').replace(/_/g, ' ').trim()
  return key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Detail'
}

// `formatDate` turns an ISO time into the page's date text.
export function editValueText(field, value, formatDate = (v) => v) {
  if (value === null || value === undefined || value === '') return 'empty'
  if (field === 'priority') return PRIORITIES[value] || String(value)
  if (field === 'due_at') return formatDate(value)
  if (field === 'estimate_minutes') return `${value} min`
  if (field === 'progress_pct') return `${value}%`
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'empty'
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  return String(value)
}
