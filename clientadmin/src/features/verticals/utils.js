import { CHOICE_TYPES, KEY_PATTERN } from '@/shared/utils/customFields.js'
import { VERTICAL_INPUT } from '@/features/verticals/forms.js'

// The field editor's rows. A row keeps a choice list's options as one comma-separated
// string, and its rule as the input it watches ('' = always shown) plus the values ticked.

let nextRowKey = 1
export const blankRow = () => ({
  rowKey: nextRowKey++,
  label: '',
  key: '',
  keyEdited: false,
  type: 'text',
  options: '',
  required: false,
  help: '',
  ruleInput: '',
  ruleValues: [],
  allowCustomFields: false,
  subRows: [],
})

export const splitOptions = (text) => [...new Set(text.split(',').map((o) => o.trim()).filter(Boolean))]

// A field (or sub-field inside an entries field) as Identity answers it -> an editor row.
export const toRow = (field) => {
  const byVertical = Array.isArray(field.vertical_ids) && field.vertical_ids.length > 0
  return {
    ...blankRow(),
    key: field.key,
    keyEdited: true,
    label: field.label,
    type: field.type,
    required: Boolean(field.required),
    options: (field.options || []).join(', '),
    help: field.help || '',
    ruleInput: byVertical ? VERTICAL_INPUT : field.show_when?.input || '',
    ruleValues: byVertical ? field.vertical_ids : field.show_when?.values || [],
    allowCustomFields: Boolean(field.allow_custom_fields),
    subRows: field.type === 'entries' ? (field.fields || []).map(toRow) : [],
  }
}

// An editor row -> the field (or entry sub-field) to save.
export const toField = (row, isSubField = false) => {
  const byVertical = !isSubField && row.ruleInput === VERTICAL_INPUT
  const showWhen = row.ruleInput && !byVertical ? { input: row.ruleInput, values: row.ruleValues } : null
  const base = {
    key: row.key,
    label: row.label.trim(),
    type: row.type,
    required: Boolean(row.required),
    options: CHOICE_TYPES.includes(row.type) ? splitOptions(row.options) : [],
    help: row.help.trim() || null,
    show_when: showWhen,
  }
  if (isSubField) return base
  return {
    ...base,
    vertical_ids: byVertical ? row.ruleValues : [],
    fields: row.type === 'entries' ? (row.subRows || []).map((sr) => toField(sr, true)) : [],
    allow_custom_fields: row.type === 'entries' ? Boolean(row.allowCustomFields) : false,
  }
}

// What's wrong with one row given sibling rows, or null. Identity checks the same, plus the
// keys a form's records already use for something else.
export function rowError(row, rows, isSubField = false) {
  if (!row.label.trim()) return 'Enter a label.'
  if (!KEY_PATTERN.test(row.key)) return 'The key must start with a letter and use only a–z, 0–9 and _.'
  if (isSubField && row.key === 'custom_fields') return '“custom_fields” is reserved for row custom fields.'
  if (rows.filter((r) => r.key === row.key).length > 1) return 'Two fields use this key.'
  if (CHOICE_TYPES.includes(row.type) && splitOptions(row.options).length < 2) return 'A choice list needs at least two options.'
  if (row.type === 'entries' && !(row.subRows || []).length) return 'Add at least one column field inside this entry.'
  if (row.ruleInput && !row.ruleValues.length) return 'Tick at least one value under "Show", or show the field always.'
  if (row.ruleInput && row.ruleInput === row.key) return 'A field cannot depend on itself.'
  return null
}

// Errors across top-level rows and any nested `entries` sub-rows, keyed by `rowKey`.
export function collectRowErrors(rows) {
  const map = {}
  for (const row of rows) {
    map[row.rowKey] = rowError(row, rows, false)
    if (row.type === 'entries') {
      for (const sub of row.subRows || []) {
        map[sub.rowKey] = rowError(sub, row.subRows || [], true)
      }
    }
  }
  return map
}

// Choice and boolean rows can drive "Show only when…" rules for sibling fields.
export function watchableRowOptions(rows, excludeKey = null) {
  const inputs = []
  const options = {}
  for (const row of rows) {
    if (!row.key || row.key === excludeKey) continue
    if (row.type === 'boolean') {
      inputs.push({ key: row.key, label: row.label.trim() || row.key })
      options[row.key] = [
        { value: 'true', label: 'Yes' },
        { value: 'false', label: 'No' },
      ]
    } else if (row.type === 'choice') {
      const choices = splitOptions(row.options)
      if (choices.length) {
        inputs.push({ key: row.key, label: row.label.trim() || row.key })
        options[row.key] = choices.map((c) => ({ value: c, label: c }))
      }
    }
  }
  return { inputs, options }
}

// Distinct field keys per form among the live lists: { [object_type]: count }.
export function fieldCounts(definitions) {
  const keys = {}
  for (const definition of definitions) {
    keys[definition.object_type] ??= new Set()
    for (const key of Object.keys(definition.json_schema?.properties || {})) keys[definition.object_type].add(key)
  }
  return Object.fromEntries(Object.entries(keys).map(([type, set]) => [type, set.size]))
}
