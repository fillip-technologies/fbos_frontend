import { CHOICE_TYPES, KEY_PATTERN } from '../../shared/utils/customFields.js'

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
  category: '',
  allowCustomFields: false,
  subRows: [],
})

export const splitOptions = (text) => [...new Set(text.split(',').map((o) => o.trim()).filter(Boolean))]

export const toRow = (field) => ({
  ...blankRow(),
  key: field.key,
  keyEdited: true,
  label: field.label,
  type: field.type,
  required: Boolean(field.required),
  options: (field.options || []).join(', '),
  help: field.help || '',
  ruleInput: field.show_when?.input || '',
  ruleValues: field.show_when?.values || [],
  category: field.category || '',
  allowCustomFields: Boolean(field.allow_custom_fields),
  subRows: field.type === 'entries' ? (field.fields || []).map(toRow) : [],
})

export const toField = (row, isSubField = false) => {
  const showWhen = row.ruleInput ? { input: row.ruleInput, values: row.ruleValues } : null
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
    category: row.category || null,
    fields: row.type === 'entries' ? (row.subRows || []).map((sr) => toField(sr, true)) : [],
    allow_custom_fields: row.type === 'entries' ? Boolean(row.allowCustomFields) : false,
  }
}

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

export function fieldCounts(definitions) {
  const keys = {}
  for (const definition of definitions) {
    keys[definition.object_type] ??= new Set()
    for (const key of Object.keys(definition.json_schema?.properties || {})) keys[definition.object_type].add(key)
  }
  return Object.fromEntries(Object.entries(keys).map(([type, set]) => [type, set.size]))
}

export const blankCategoryRow = () => ({
  catKey: nextRowKey++,
  key: '',
  keyEdited: false,
  label: '',
  description: '',
  showForKinds: [],
  teamUnitId: '',
})

export const toCategoryRow = (cat) => ({
  catKey: nextRowKey++,
  key: cat.key || '',
  keyEdited: true,
  label: cat.label || '',
  description: cat.description || '',
  showForKinds: Array.isArray(cat.show_for_kinds) ? cat.show_for_kinds : [],
  teamUnitId: cat.team_unit_id || '',
})

export const toCategoryPayload = (row) => ({
  key: row.key.trim(),
  label: row.label.trim(),
  description: row.description.trim() || null,
  show_for_kinds: row.showForKinds || [],
  team_unit_id: row.teamUnitId || null,
})

export function categoryError(row, rows) {
  if (!row.label.trim()) return 'Enter a category label.'
  if (!KEY_PATTERN.test(row.key)) return 'Key must start with a letter and use only a–z, 0–9 and _.'
  if (rows.filter((r) => r.key === row.key).length > 1) return 'Two categories use this key.'
  return null
}

export function collectCategoryErrors(rows) {
  const map = {}
  for (const row of rows) map[row.catKey] = categoryError(row, rows)
  return map
}
