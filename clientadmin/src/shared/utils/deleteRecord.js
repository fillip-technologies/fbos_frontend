// Pure rules for permanent admin deletion confirmation (unit-tested without React).

export const NAME_CONFIRM_TYPES = new Set(['work_unit', 'client'])

export function requiresNameConfirmation(subjectType) {
  return NAME_CONFIRM_TYPES.has(subjectType)
}

export function canSubmitDelete({ loading, loadError, impact, typedName, busy }) {
  if (loading || loadError || busy || !impact || !impact.can_delete) return false
  if (!requiresNameConfirmation(impact.subject_type)) return true
  return (typedName || '').trim() === (impact.name || '').trim()
}
