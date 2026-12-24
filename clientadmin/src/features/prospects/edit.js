// Correcting a prospect's details: the form from a prospect, the PATCH body with only what changed, and what to
// do when someone else saved first. Pure functions, tested in tests/prospects_edit.test.mjs.

export const EDIT_LABELS = {
  company_name: 'Company',
  country: 'Country',
  region: 'State or region',
  city: 'City',
  address: 'Address',
  postal_code: 'Postal code',
  website: 'Website',
  industry: 'Industry',
  employee_count: 'Employees',
  contact_name: 'Contact name',
  contact_title: 'Job title',
  contact_email: 'Email',
  contact_phone: 'Phone',
}

const KEYS = Object.keys(EDIT_LABELS)
const text = (v) => (v == null ? '' : String(v))

export function prospectForm(p) {
  const form = {}
  for (const key of KEYS) form[key] = text(p[key])
  return form
}

// Only the fields that changed, trimmed; an emptied one is sent as null (cleared). The country is two capital letters.
export function prospectBody(base, form) {
  const was = prospectForm(base)
  const body = {}
  for (const key of KEYS) {
    const value = text(form[key]).trim()
    if (value === was[key]) continue
    if (!value) body[key] = null
    else if (key === 'employee_count') body[key] = Number.parseInt(value, 10)
    else if (key === 'country') body[key] = value.toUpperCase()
    else body[key] = value
  }
  return body
}

// What is wrong with the form before it is sent: { field: words }.
export function formProblems(form) {
  const problems = {}
  const country = text(form.country).trim()
  if (country && !/^[A-Za-z]{2}$/.test(country)) problems.country = 'Use the two-letter country code, like IN or GB.'
  const employees = text(form.employee_count).trim()
  if (employees && !/^\d{1,9}$/.test(employees)) problems.employee_count = 'Use a whole number.'
  return problems
}

// Someone saved first. `form` is what the person typed on top of `oldBase`; `latest` is the record now. Keeps
// every field the person changed, takes the latest for the rest, and names the fields both changed (theirs win).
export function mergeEdits(oldBase, form, latest) {
  const before = prospectForm(oldBase)
  const now = prospectForm(latest)
  const merged = {}
  const overlaps = []
  for (const key of KEYS) {
    const mine = text(form[key])
    const changedByMe = mine.trim() !== before[key]
    if (changedByMe) {
      merged[key] = mine
      if (now[key] !== before[key] && now[key] !== mine.trim()) overlaps.push(EDIT_LABELS[key])
    } else {
      merged[key] = now[key]
    }
  }
  return { form: merged, overlaps }
}
