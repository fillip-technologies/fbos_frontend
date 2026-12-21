// Bank and gateway statement presets (P3-c).
// Presets are added ONLY from anonymised sample files supplied by the company (never guessed).
// Each entry shape:
// {
//   id: 'example',
//   label: 'Example Bank',
//   dateFormat: 'DD/MM/YYYY',
//   aliases: { date: ['txn date'], description: ['narration'], ... },
//   requiredHeaders: ['date', 'description'],
// }
import { columnKey } from '../../shared/utils/csvImport.js'

export const STATEMENT_PRESETS = []

export function matchStatementPreset(headers, presets = STATEMENT_PRESETS) {
  if (!Array.isArray(headers) || headers.length === 0 || !Array.isArray(presets) || presets.length === 0) {
    return null
  }
  const normalized = headers.map((h) => columnKey(h))
  for (const preset of presets) {
    const mapping = {}
    const taken = new Set()
    for (const [field, aliasList] of Object.entries(preset.aliases || {})) {
      const aliasKeys = new Set((aliasList || []).map((a) => columnKey(a)))
      const index = normalized.findIndex((h, idx) => h && aliasKeys.has(h) && mapping[idx] == null)
      if (index !== -1 && !taken.has(field)) {
        mapping[index] = field
        taken.add(field)
      }
    }
    const required = preset.requiredHeaders || ['date', 'description']
    if (required.every((field) => taken.has(field))) {
      return {
        preset,
        mapping,
        dateFormat: preset.dateFormat || null,
      }
    }
  }
  return null
}
