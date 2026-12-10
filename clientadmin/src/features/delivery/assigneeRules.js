// Helpers for role/place-based task assignment (S6-3 / S6-6).
// Kept pure so they can be unit-tested without a DOM.

export const ASSIGN_MODES = {
  person: 'person',
  role: 'role',
}

export const ROLE_KINDS = [
  { key: 'unit_head', label: 'Head of a team / unit' },
  { key: 'manager_of', label: 'Reporting manager' },
  { key: 'record_owner', label: 'Owner of linked project or record' },
  { key: 'position', label: 'Person holding a budgeted position' },
]

export function defaultAssigneeConfig({ personId = '', rule = null, owningUnitId = '' } = {}) {
  if (rule && typeof rule === 'object') {
    const roleType = rule.type || rule.kind || 'unit_head'
    return {
      mode: ASSIGN_MODES.role,
      personId: personId || '',
      roleType,
      unitId: rule.unit_id || owningUnitId || '',
      managerUser: rule.user || 'creator',
      positionId: rule.position_id || '',
    }
  }
  return {
    mode: ASSIGN_MODES.person,
    personId: personId || '',
    roleType: 'unit_head',
    unitId: owningUnitId || '',
    managerUser: 'creator',
    positionId: '',
  }
}

export function buildAssigneeRule(cfg, fallbackUnitId = '') {
  if (!cfg || cfg.mode !== ASSIGN_MODES.role) return null
  if (cfg.roleType === 'unit_head') {
    const unitId = cfg.unitId || fallbackUnitId
    return unitId ? { type: 'unit_head', unit_id: unitId } : null
  }
  if (cfg.roleType === 'manager_of') {
    return { type: 'manager_of', user: cfg.managerUser === 'assignee' ? 'assignee' : 'creator' }
  }
  if (cfg.roleType === 'record_owner') {
    return { type: 'record_owner' }
  }
  if (cfg.roleType === 'position') {
    return cfg.positionId ? { type: 'position', position_id: cfg.positionId } : null
  }
  return null
}

// Payload fields for POST /tasks, PATCH /tasks/{id}/assign, or recurring rules.
export function buildAssigneeFields(cfg, { fallbackUnitId = '', includeClearRule = false } = {}) {
  if (!cfg || cfg.mode !== ASSIGN_MODES.role) {
    return {
      assignee_user_id: cfg?.personId || null,
      ...(includeClearRule ? { assignee_rule: null } : {}),
    }
  }
  const rule = buildAssigneeRule(cfg, fallbackUnitId)
  if (!rule) {
    return {
      assignee_user_id: null,
      ...(includeClearRule ? { assignee_rule: null } : {}),
    }
  }
  const fields = { assignee_rule: rule }
  if (rule.type === 'manager_of' && rule.user === 'assignee' && cfg.personId) {
    fields.assignee_user_id = cfg.personId
  } else if (includeClearRule) {
    fields.assignee_user_id = null
  }
  return fields
}

export function isAssigneeConfigValid(cfg, fallbackUnitId = '') {
  if (!cfg || cfg.mode !== ASSIGN_MODES.role) return true
  return buildAssigneeRule(cfg, fallbackUnitId) !== null
}

export function describeAssigneeRule(rule, { unitName, positionName } = {}) {
  if (!rule || typeof rule !== 'object') return ''
  const kind = rule.type || rule.kind
  if (kind === 'unit_head') {
    const name = unitName ? unitName(rule.unit_id) : ''
    return name && name !== '—' ? `Head of ${name}` : 'Head of team'
  }
  if (kind === 'manager_of') {
    return rule.user === 'assignee' ? "Selected person's manager" : "Creator's reporting manager"
  }
  if (kind === 'record_owner') {
    return 'Owner of linked project or record'
  }
  if (kind === 'position') {
    const pos = positionName ? positionName(rule.position_id) : ''
    return pos ? `Position: ${pos}` : 'Budgeted position holder'
  }
  return ''
}
