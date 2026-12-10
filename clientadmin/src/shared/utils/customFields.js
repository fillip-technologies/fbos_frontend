// Custom fields: the extra fields a company adds to a form (one kind of record: leads,
// projects, tasks…). Identity keeps them; features/verticals edits a form's fields as one
// list, and record forms show them. This is the shared part: the field types, reading what
// Identity stores, repeatable entries, runtime custom fields, and "show only when" rules.

export const SCALAR_FIELD_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'long_text', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'integer', label: 'Whole number' },
  { value: 'boolean', label: 'Yes / no' },
  { value: 'date', label: 'Date' },
  { value: 'datetime', label: 'Date and time' },
  { value: 'choice', label: 'Choice list' },
  { value: 'multi_choice', label: 'Several choices' },
  { value: 'url', label: 'Web link' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
]

export const FIELD_TYPES = [
  ...SCALAR_FIELD_TYPES,
  { value: 'entries', label: 'Multiple entries (rows)' },
]

export const CHOICE_TYPES = ['choice', 'multi_choice']
export const CUSTOM_FIELD_TYPES = SCALAR_FIELD_TYPES.filter((t) => !CHOICE_TYPES.includes(t.value))
export const fieldTypeLabel = (type) => FIELD_TYPES.find((t) => t.value === type)?.label || type

export const KEY_PATTERN = /^[a-z][a-z0-9_]*$/

// "Contract tier" -> "contract_tier"
export const keyFromLabel = (label) =>
  label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 64)

// Whether a field shows for the values on screen: a field with a rule shows only while the
// input it watches (or optional outer task context) holds one of the rule's values.
export function isShown(field, values, context = null) {
  const rule = field?.show_when
  if (!rule) return true
  const hasOwn = values && Object.prototype.hasOwnProperty.call(values, rule.input)
  const current = hasOwn ? values[rule.input] : context?.[rule.input]
  if (current === undefined || current === null || current === '') return false
  if (Array.isArray(current)) return current.some((item) => matchesRuleValue(item, rule.values))
  return matchesRuleValue(current, rule.values)
}

// Numbers compare by value (1 matches a rule value of "1.0"), as delivery does; the rest as text.
function matchesRuleValue(value, wanted) {
  if (typeof value === 'number') return wanted.some((w) => String(w).trim() !== '' && Number(w) === value)
  return wanted.includes(String(value))
}

export function isSubFieldShown(subField, row, subKeys, taskValues = null, context = null) {
  const rule = subField?.show_when
  if (!rule) return true
  // Sibling rules only look inside the current row; outer rules look at task fields + context.
  if (subKeys?.has(rule.input)) return isShown(subField, row, null)
  return isShown(subField, taskValues || {}, context)
}

// ---------- Reading what Identity stores ----------
// A form's fields are stored as published lists (JSON Schema): one for every vertical and one
// per vertical a field is limited to. Identity answers the lists that apply to a record; they
// read back as one list of { key, label, type, required, options, help, show_when, fields, allow_custom_fields },
// in the form's order. Identity's GET /field-definitions/forms/{form} reads them the same way.

export function fieldsFromDefinitions(definitions = []) {
  // The list for every vertical first, then the newest; a key met again is a repeat.
  const ordered = [...definitions].sort(
    (a, b) => Number(Boolean(a.vertical_id)) - Number(Boolean(b.vertical_id)) || b.version_no - a.version_no
  )
  const fields = new Map()
  for (const definition of ordered) {
    for (const field of fieldsOf(definition)) {
      if (!fields.has(field.key)) fields.set(field.key, field)
    }
  }
  // A save gives every list the whole form's order.
  const order = ordered[0]?.ui_schema?.['ui:order'] || []
  const position = (key) => (order.includes(key) ? order.indexOf(key) : order.length)
  return [...fields.values()].sort((a, b) => position(a.key) - position(b.key))
}

function fieldsOf(definition) {
  const schema = definition.json_schema || {}
  const properties = schema.properties || {}
  const required = new Set(schema.required || [])
  const ui = definition.ui_schema || {}
  const listed = (ui['ui:order'] || []).filter((key) => key in properties)
  const keys = [...listed, ...Object.keys(properties).filter((key) => !listed.includes(key))]
  return keys.map((key) => fieldFrom(key, properties[key] || {}, ui[key] || {}, required.has(key)))
}

function entrySubFieldsFrom(prop, uiOptions) {
  const items = prop.items || {}
  const subProps = items.properties || {}
  const subRequired = new Set(items.required || [])
  const itemsUi = uiOptions.items || {}
  const rawOrder = uiOptions['ui:order'] || []
  const listed = rawOrder.filter((k) => k in subProps)
  const keys = [...listed, ...Object.keys(subProps).filter((k) => !listed.includes(k))]
  return keys.map((k) => fieldFrom(k, subProps[k] || {}, itemsUi[k] || {}, subRequired.has(k), true))
}

function fieldFrom(key, prop, uiOptions, required, isSubField = false) {
  const type = typeOf(prop, uiOptions, isSubField)
  const rule = uiOptions['ui:show_when']
  const field = {
    key,
    label: prop.title || key,
    type,
    required,
    options: optionsOf(prop, type),
    help: prop.description || '',
    show_when: rule?.input && rule.values?.length ? { input: rule.input, values: rule.values.map(String) } : null,
  }
  if (!isSubField) {
    field.category = uiOptions['ui:category'] || null
    field.fields = type === 'entries' ? entrySubFieldsFrom(prop, uiOptions) : []
    field.allow_custom_fields = type === 'entries' ? Boolean(uiOptions['ui:allow_custom_fields']) : false
  }
  return field
}

const TYPES_BY_FORMAT = { date: 'date', 'date-time': 'datetime', uri: 'url', email: 'email', phone: 'phone' }

function typeOf(prop, uiOptions, isSubField = false) {
  if (prop.type === 'array') {
    if (!isSubField && (prop.items?.type === 'object' || prop.items?.properties)) return 'entries'
    return Array.isArray(prop.items?.enum) ? 'multi_choice' : 'text'
  }
  if (Array.isArray(prop.enum)) return 'choice'
  if (['number', 'integer', 'boolean'].includes(prop.type)) return prop.type
  if (uiOptions['ui:widget'] === 'textarea') return 'long_text'
  return TYPES_BY_FORMAT[prop.format] || 'text'
}

function optionsOf(prop, type) {
  if (type === 'choice') return prop.enum.map(String)
  if (type === 'multi_choice') return prop.items.enum.map(String)
  return []
}

// ---------- Values ----------
// Form state holds strings, booleans and arrays; a record stores them in its `attributes`.

export const isEmpty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)

function scalarToAttribute(type, value) {
  if (isEmpty(value)) return undefined
  if (type === 'number' || type === 'integer') return Number(value)
  if (type === 'datetime') return new Date(value).toISOString()
  return value
}

function scalarToFormValue(type, value) {
  if (isEmpty(value)) return type === 'boolean' ? false : ''
  if (type === 'datetime') {
    const d = new Date(value)
    return Number.isNaN(d.getTime()) ? String(value) : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  }
  if (type === 'number' || type === 'integer') return String(value)
  return value
}

// A stored value as words.
export function formatFieldValue(field, value) {
  if (isEmpty(value)) return '—'
  if (field?.type === 'boolean') return value ? 'Yes' : 'No'
  if (field?.type === 'multi_choice' && Array.isArray(value)) return value.join(', ')
  if (field?.type === 'entries' && Array.isArray(value)) return `${value.length} ${value.length === 1 ? 'item' : 'items'}`
  if (field?.type === 'datetime') return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  if (field?.type === 'date') return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })
  if (Array.isArray(value)) {
    if (value.every((v) => v && typeof v === 'object')) return `${value.length} ${value.length === 1 ? 'item' : 'items'}`
    return value.join(', ')
  }
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

export function customFieldsToForm(items = []) {
  if (!Array.isArray(items)) return []
  return items.map((item) => ({
    name: item?.name || '',
    type: item?.type || 'text',
    value: scalarToFormValue(item?.type || 'text', item?.value),
  }))
}

export function customFieldsToAttributes(items = []) {
  if (!Array.isArray(items)) return []
  const out = []
  for (const item of items) {
    const name = String(item?.name || '').trim()
    if (!name && isEmpty(item?.value)) continue
    const type = item?.type || 'text'
    const coerced = scalarToAttribute(type, item?.value)
    out.push({ name, type, value: coerced === undefined ? null : coerced })
  }
  return out
}

export function customEntriesToForm(items = []) {
  if (!Array.isArray(items)) return []
  return items.map((item) => ({
    entry_type: item?.entry_type || '',
    title: item?.title || '',
    custom_fields: customFieldsToForm(item?.custom_fields),
  }))
}

export function customEntriesToAttributes(items = []) {
  if (!Array.isArray(items)) return []
  const out = []
  for (const item of items) {
    const entry_type = String(item?.entry_type || '').trim()
    const title = String(item?.title || '').trim()
    const custom_fields = customFieldsToAttributes(item?.custom_fields)
    if (!entry_type && !title && !custom_fields.length) continue
    out.push({
      ...(entry_type ? { entry_type } : {}),
      ...(title ? { title } : {}),
      custom_fields,
    })
  }
  return out
}

// Form state (strings, booleans, arrays) -> the attribute values to send. Numbers become numbers.
export function toAttributes(fields, values, context = null) {
  const out = {}
  for (const field of fields) {
    if (!isShown(field, values, context)) continue
    const value = values[field.key]
    if (isEmpty(value)) continue
    if (field.type === 'entries' && Array.isArray(value)) {
      const subFields = field.fields || []
      const subKeys = new Set(subFields.map((sf) => sf.key))
      const rows = []
      for (const rawRow of value) {
        if (!rawRow || typeof rawRow !== 'object') continue
        const row = {}
        for (const sf of subFields) {
          if (!isSubFieldShown(sf, rawRow, subKeys, values, context)) continue
          const converted = scalarToAttribute(sf.type, rawRow[sf.key])
          if (converted !== undefined) row[sf.key] = converted
        }
        // Keep any passthrough keys (for instance columns removed later from the type).
        for (const [k, v] of Object.entries(rawRow)) {
          if (k === 'custom_fields' || subKeys.has(k) || isEmpty(v)) continue
          row[k] = v
        }
        if (field.allow_custom_fields && Array.isArray(rawRow.custom_fields)) {
          const cf = customFieldsToAttributes(rawRow.custom_fields)
          if (cf.length) row.custom_fields = cf
        }
        if (Object.keys(row).length > 0) rows.push(row)
      }
      if (rows.length) out[field.key] = rows
    } else {
      const coerced = scalarToAttribute(field.type, value)
      if (coerced !== undefined) out[field.key] = coerced
    }
  }
  return out
}

// Stored attributes -> form state (datetime-local wants local "YYYY-MM-DDTHH:mm").
export function toFormValues(fields, attributes = {}) {
  const values = {}
  for (const field of fields) {
    const value = attributes?.[field.key]
    if (isEmpty(value)) continue
    if (field.type === 'entries' && Array.isArray(value)) {
      const subFields = field.fields || []
      const subKeys = new Set(subFields.map((sf) => sf.key))
      values[field.key] = value.map((row) => {
        const nextRow = toFormValues(subFields, row || {})
        for (const [k, v] of Object.entries(row || {})) {
          if (k === 'custom_fields' || subKeys.has(k)) continue
          nextRow[k] = v
        }
        if (field.allow_custom_fields || Array.isArray(row?.custom_fields)) {
          nextRow.custom_fields = customFieldsToForm(row?.custom_fields)
        }
        return nextRow
      })
    } else if (field.type === 'datetime') {
      values[field.key] = scalarToFormValue('datetime', value)
    } else if (field.type === 'number' || field.type === 'integer') {
      values[field.key] = String(value)
    } else {
      values[field.key] = value
    }
  }
  return values
}

const URL_RE = /^https?:\/\/\S+$/i
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const PHONE_RE = /^\+?[0-9 ()./-]{5,30}$/

function scalarProblem(type, value) {
  if (type === 'url' && !URL_RE.test(value)) return 'Start the link with http:// or https://.'
  if (type === 'email' && !EMAIL_RE.test(value)) return 'Enter an email address.'
  if (type === 'phone' && !PHONE_RE.test(value)) return 'Enter a phone number.'
  if (type === 'integer' && !Number.isInteger(Number(value))) return 'Enter a whole number.'
  if (type === 'number' && Number.isNaN(Number(value))) return 'Enter a number.'
  return null
}

function checkScalarField(field, value, stage) {
  const needed = stage === 'submit' ? field.required || field.required_on_submit : field.required
  if (isEmpty(value)) {
    if (needed && field.type !== 'boolean') return `${field.label} is required.`
    if (needed && field.type === 'boolean' && stage === 'submit' && field.required_on_submit) return `Confirm “${field.label}”.`
    return null
  }
  return scalarProblem(field.type, value)
}

export function checkCustomFields(items = [], prefix = 'custom_fields') {
  const problems = {}
  const seen = new Set()
  if (!Array.isArray(items)) return problems
  items.forEach((item, idx) => {
    const base = `${prefix}.${idx}`
    const name = String(item?.name || '').trim()
    const type = item?.type || 'text'
    if (!name) {
      problems[`${base}.name`] = 'Enter a field name.'
      return
    }
    const lower = name.toLowerCase()
    if (seen.has(lower)) {
      problems[`${base}.name`] = `“${name}” is used more than once.`
    } else {
      seen.add(lower)
    }
    if (!isEmpty(item?.value)) {
      const err = scalarProblem(type, item.value)
      if (err) problems[`${base}.value`] = err
    }
  })
  return problems
}

export function checkCustomEntries(items = [], prefix = 'custom_entries') {
  const problems = {}
  if (!Array.isArray(items)) return problems
  items.forEach((item, idx) => {
    const base = `${prefix}.${idx}`
    const cfErrors = checkCustomFields(item?.custom_fields || [], `${base}.custom_fields`)
    Object.assign(problems, cfErrors)
    const hasMeta = Boolean(String(item?.entry_type || '').trim() || String(item?.title || '').trim())
    const hasFields = Array.isArray(item?.custom_fields) && item.custom_fields.length > 0
    if (!hasMeta && !hasFields) {
      problems[base] = 'Enter a type, title, or add a field.'
    }
  })
  return problems
}

// Problems the backend would also refuse, caught before sending: { key: issue }. `stage`
// 'create' checks the fields required to save; 'submit' also a task's fields needed to submit it.
export function checkFields(fields, values, stage = 'create', context = null) {
  const problems = {}
  for (const field of fields) {
    if (!isShown(field, values, context)) continue
    if (field.type === 'entries') {
      const rows = Array.isArray(values[field.key]) ? values[field.key] : []
      const needed = stage === 'submit' ? field.required || field.required_on_submit : field.required
      if (!rows.length) {
        if (needed) problems[field.key] = `${field.label} is required.`
        continue
      }
      const subFields = field.fields || []
      const subKeys = new Set(subFields.map((sf) => sf.key))
      rows.forEach((row, idx) => {
        for (const sf of subFields) {
          if (!isSubFieldShown(sf, row, subKeys, values, context)) continue
          const err = checkScalarField(sf, row?.[sf.key], stage)
          if (err) problems[`${field.key}.${idx}.${sf.key}`] = err
        }
        if (field.allow_custom_fields && Array.isArray(row?.custom_fields)) {
          Object.assign(problems, checkCustomFields(row.custom_fields, `${field.key}.${idx}.custom_fields`))
        }
      })
      continue
    }
    const err = checkScalarField(field, values[field.key], stage)
    if (err) problems[field.key] = err
  }
  return problems
}

// What an edit sends to a record that merges the attributes it gets into the ones it keeps
// (leads, projects, tasks): the values that changed, with null for one that was emptied.
export function changedAttributes(fields, values, stored = {}, context = null) {
  const next = toAttributes(fields, values, context)
  const changes = {}
  for (const field of fields) {
    const before = stored?.[field.key]
    const after = next[field.key]
    if (after === undefined) {
      if (!isEmpty(before)) changes[field.key] = null
    } else if (JSON.stringify(after) !== JSON.stringify(before)) {
      changes[field.key] = after
    }
  }
  return changes
}

// What a save sends to a record that replaces all its attributes each time (client services):
// the stored ones, with the form's fields taken from `values` (an emptied one is left out).
export function replacedAttributes(fields, values, stored = {}, context = null) {
  const shown = new Set(fields.map((field) => field.key))
  const kept = Object.fromEntries(Object.entries(stored || {}).filter(([key]) => !shown.has(key)))
  return { ...kept, ...toAttributes(fields, values, context) }
}

// ---------- Form categories (PD-1 / PD-3) ----------

export const DEFAULT_CATEGORY_KEY = 'more_details'
export const DEFAULT_CATEGORY_LABEL = 'More details'

export function categoriesFromDefinitions(definitions = []) {
  const ordered = [...definitions].sort(
    (a, b) => Number(Boolean(a.vertical_id)) - Number(Boolean(b.vertical_id)) || b.version_no - a.version_no
  )
  const categories = []
  const seen = new Set()
  for (const definition of ordered) {
    const raw = definition?.ui_schema?.['ui:categories']
    if (!Array.isArray(raw)) continue
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const key = String(item.key || '').trim()
      const label = String(item.label || '').trim()
      if (!key || !label || seen.has(key)) continue
      seen.add(key)
      categories.push({
        key,
        label,
        description: item.description ? String(item.description).trim() : null,
        show_for_kinds: Array.isArray(item.show_for_kinds) ? item.show_for_kinds.filter(Boolean).map(String) : [],
        team_unit_id: item.team_unit_id || null,
      })
    }
  }
  return categories
}

export function groupFieldsByCategories({
  categories = [],
  fields = [],
  kindCode = null,
  attributes = {},
} = {}) {
  const countCard = (cat, catFields) => {
    const filledCount = catFields.filter((f) => !isEmpty(attributes?.[f.key])).length
    return {
      ...cat,
      fields: catFields,
      filledCount,
      totalCount: catFields.length,
    }
  }

  if (!categories || categories.length === 0) {
    if (!fields.length) return []
    return [
      countCard(
        { key: DEFAULT_CATEGORY_KEY, label: DEFAULT_CATEGORY_LABEL, description: null, show_for_kinds: [], team_unit_id: null },
        fields
      ),
    ]
  }

  const declaredKeys = new Set(categories.map((c) => c.key))
  const visibleCats = categories.filter((c) => {
    const kinds = Array.isArray(c.show_for_kinds) ? c.show_for_kinds : []
    return !kinds.length || !kindCode || kinds.includes(kindCode)
  })

  const cards = visibleCats
    .map((cat) => countCard(cat, fields.filter((f) => f.category === cat.key)))
    .filter((card) => card.totalCount > 0)

  const uncategorized = fields.filter((f) => !f.category || !declaredKeys.has(f.category))
  if (uncategorized.length > 0 && !declaredKeys.has(DEFAULT_CATEGORY_KEY)) {
    cards.push(
      countCard(
        { key: DEFAULT_CATEGORY_KEY, label: DEFAULT_CATEGORY_LABEL, description: null, show_for_kinds: [], team_unit_id: null },
        uncategorized
      )
    )
  }
  return cards
}

export function buildCategoryValuesPatch(categoryFields, formValues, context = null) {
  const next = toAttributes(categoryFields, formValues, context)
  const out = {}
  for (const field of categoryFields) {
    out[field.key] = Object.prototype.hasOwnProperty.call(next, field.key) ? next[field.key] : null
  }
  return out
}
