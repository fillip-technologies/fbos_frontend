// Employee Self-Service rules (no React, tested in tests/self_service.test.mjs): check-in and
// check-out, leave application and reimbursement claim.

export const WORK_LOCATIONS = { office: 'Office', field: 'Field (customer site)', remote: 'Work from home' }

export const CLAIM_CATEGORIES = {
  travel: 'Travel',
  food: 'Food',
  broadband: 'Internet',
  medical: 'Medical',
  office_supplies: 'Office supplies',
  other: 'Other',
}

// People keeps times in UTC and answers without saying so; read them as UTC, not local time.
export const asUtc = (value) => (value && !/(Z|[+-]\d\d:?\d\d)$/.test(value) ? `${value}Z` : value)

// The date People files a check-in under: the UTC one.
export const attendanceDay = (now = new Date()) => now.toISOString().slice(0, 10)

// What the person can do now. A second check-in would overwrite the first, so it is never offered.
export function nextCheck(record) {
  if (record?.clock_out_time) return null
  return record?.clock_in_time ? 'out' : 'in'
}

// Calendar days from `start` to `end`, both included; 0 until the dates make sense.
export function daysBetween(start, end) {
  if (!start || !end || end < start) return 0
  return Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1
}
