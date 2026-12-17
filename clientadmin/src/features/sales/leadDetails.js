// Correcting a lead's details (B5): the form from a lead, the PATCH /leads/{id} body with only what
// changed, and the history's "from → to" lines. Pure functions, tested in tests/lead_details.test.mjs.

// Kept as they were once the lead is qualified or converted (LEAD_DETAILS_FROZEN).
export const LEAD_DETAILS_FROZEN = ['qualified', 'converted']

export const LEAD_DETAIL_LABELS = {
  contact_name: 'Name',
  contact_email: 'Email',
  contact_phone: 'Phone',
  company_name: 'Company',
  vertical_id: 'Business line',
  market_segment_id: 'Market segment',
  source: 'Source',
}

const text = (v) => (v == null ? '' : String(v))

export function leadDetailsForm(lead) {
  return {
    contact_name: text(lead.contact_name),
    contact_email: text(lead.contact_email),
    contact_phone: text(lead.contact_phone),
    company_name: text(lead.company_name),
    vertical_id: text(lead.vertical?.id ?? lead.vertical_id),
    market_segment_id: text(lead.market_segment_id),
    source: text(lead.source),
  }
}

// Only the fields that changed, trimmed; an emptied optional field is sent as null (cleared).
// Name and source are never cleared.
export function leadDetailsBody(lead, form) {
  const base = leadDetailsForm(lead)
  const body = {}
  for (const key of Object.keys(LEAD_DETAIL_LABELS)) {
    const value = text(form[key]).trim()
    if (value === base[key]) continue
    if (!value && (key === 'contact_name' || key === 'source')) continue
    body[key] = value || null
  }
  return body
}

// A details_changed event's lines: [{ field, label, from, to }], in the form's order. `name`
// turns a stored value into words (a business line id, a source code).
export function detailChanges(changes, name = (field, value) => value) {
  if (!changes) return []
  return Object.keys(LEAD_DETAIL_LABELS)
    .filter((field) => field in changes)
    .map((field) => ({
      field,
      label: LEAD_DETAIL_LABELS[field],
      from: changes[field]?.from == null ? null : name(field, changes[field].from),
      to: changes[field]?.to == null ? null : name(field, changes[field].to),
    }))
}
