// Pure rules for Policies & SOPs (zero imports so Node's test runner runs them directly).

export const MAX_POLICY_STEPS = 50
export const MAX_POLICY_LINKS = 20
export const PENDING_DISPLAY_LIMIT = 200

const isAdmin = (user) => user?.user_type === 'client_admin'
const hasPerm = (user, code) => isAdmin(user) || (user?.permissions ?? []).includes(code)

export function canManagePolicies(user) {
  return Boolean(user) && hasPerm(user, 'insight.policy.manage')
}

export function canAcknowledgePolicies(user) {
  return Boolean(user) && hasPerm(user, 'insight.policy.acknowledge')
}

export function isPolicyOwner(policy, user) {
  return Boolean(policy?.owner_user_id && user?.id && policy.owner_user_id === user.id)
}

export function canSeePolicyHistory(policy, user) {
  return canManagePolicies(user) || isPolicyOwner(policy, user)
}

export function latestPolicyVersion(policy) {
  const versions = policy?.versions ?? []
  if (versions.length === 0) return null
  return [...versions].sort((a, b) => (b.version_no ?? 0) - (a.version_no ?? 0))[0]
}

export function hasDraftVersion(policy) {
  if (!policy) return false
  const latest = latestPolicyVersion(policy)
  if (latest) return latest.status === 'draft'
  return policy.status === 'draft'
}

export function canEditPolicyMetadata(policy, user) {
  return Boolean(policy) && policy.status !== 'retired' && canManagePolicies(user)
}

export function canEditPolicyText(policy, user) {
  return canEditPolicyMetadata(policy, user) && hasDraftVersion(policy)
}

export function canPublishPolicy(policy, user) {
  return canEditPolicyMetadata(policy, user) && hasDraftVersion(policy)
}

export function isReviewOverdue(policy, todayIsoStr) {
  if (!policy?.review_by || policy.status === 'retired' || !todayIsoStr) return false
  return String(policy.review_by).slice(0, 10) < String(todayIsoStr).slice(0, 10)
}

export function previousDayIso(todayIsoStr) {
  const [y, m, d] = String(todayIsoStr || '').slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return ''
  const dt = new Date(Date.UTC(y, m - 1, d - 1))
  return dt.toISOString().slice(0, 10)
}

function renumberSteps(steps) {
  return steps.map((step, idx) => ({ ...step, no: idx + 1 }))
}

export function addStep(steps = []) {
  if (steps.length >= MAX_POLICY_STEPS) return steps
  return renumberSteps([...steps, { no: steps.length + 1, title: '', detail: '', role: '' }])
}

export function removeStep(steps = [], index) {
  if (index < 0 || index >= steps.length) return steps
  return renumberSteps(steps.filter((_, idx) => idx !== index))
}

export function moveStep(steps = [], index, direction) {
  const target = index + direction
  if (index < 0 || index >= steps.length || target < 0 || target >= steps.length) {
    return steps
  }
  const copy = [...steps]
  const [item] = copy.splice(index, 1)
  copy.splice(target, 0, item)
  return renumberSteps(copy)
}

export function validateAndNormalizeSteps(steps = []) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return { steps: null, problem: null }
  }
  if (steps.length > MAX_POLICY_STEPS) {
    return { steps: null, problem: `At most ${MAX_POLICY_STEPS} steps are allowed.` }
  }
  const normalized = []
  for (let i = 0; i < steps.length; i += 1) {
    const raw = steps[i] || {}
    const title = String(raw.title ?? '').trim()
    if (!title) {
      return { steps: null, problem: `Step ${i + 1} needs a title.` }
    }
    const detail = String(raw.detail ?? '').trim()
    const role = String(raw.role ?? '').trim()
    normalized.push({
      no: i + 1,
      title,
      detail: detail || null,
      role: role || null,
    })
  }
  return { steps: normalized, problem: null }
}

export function isCallerInAudience(policy, user, { inForMe = null, unitById = {} } = {}) {
  const audience = policy?.audience_unit_ids ?? []
  if (audience.length === 0) return true
  if (inForMe !== null) return Boolean(inForMe)
  const homeUnitId = user?.home_unit?.id
  if (!homeUnitId) return false
  if (audience.includes(homeUnitId)) return true
  const path = unitById[homeUnitId]?.path
  if (!path) return false
  return audience.some((unitId) => path.includes(`/${unitId}/`))
}

export function canAcknowledgePolicy(policy, user, options = {}) {
  if (!canAcknowledgePolicies(user)) return false
  if (!policy || policy.status !== 'active' || policy.acknowledged_by_me) return false
  return isCallerInAudience(policy, user, options)
}

export function splitAcknowledgementStatus(statusData, pendingLimit = PENDING_DISPLAY_LIMIT) {
  const acknowledged = statusData?.acknowledged ?? []
  const pending = statusData?.pending ?? []
  const pendingShown = pending.slice(0, pendingLimit)
  return {
    versionNo: statusData?.version_no ?? 1,
    audienceSize: statusData?.audience_size ?? 0,
    complete: statusData?.complete !== false,
    acknowledged,
    acknowledgedCount: acknowledged.length,
    pendingAllCount: pending.length,
    pendingShown,
    pendingTruncated: pending.length > pendingLimit,
  }
}

export function sortedTreeUnits(units = []) {
  const ids = new Set(units.map((u) => u.id))
  const children = new Map()
  for (const u of units) {
    const key = u.parent_id && ids.has(u.parent_id) ? u.parent_id : null
    if (!children.has(key)) children.set(key, [])
    children.get(key).push(u)
  }
  const out = []
  const walk = (parentId, depth) => {
    const kids = (children.get(parentId) || []).sort((a, b) => String(a.name).localeCompare(String(b.name)))
    for (const u of kids) {
      out.push({ ...u, depth })
      walk(u.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

export function buildPolicyUpdateBody(form, { editText }) {
  const body = {
    title: String(form.title ?? '').trim(),
    owner_user_id: form.owner_user_id || undefined,
    owner_unit_id: form.owner_unit_id || null,
    audience_unit_ids: form.audience_unit_ids ?? [],
    acknowledgement_required: Boolean(form.acknowledgement_required),
  }
  if (!editText) return { body, problem: null }

  const { steps, problem } = validateAndNormalizeSteps(form.steps)
  if (problem) return { body: null, problem }

  return {
    body: {
      ...body,
      kind: form.kind,
      category: String(form.category ?? '').trim() || null,
      summary: String(form.summary ?? '').trim() || null,
      content: String(form.content ?? '').trim() || null,
      steps: steps ?? [],
      effective_from: form.effective_from || null,
      review_by: form.review_by || null,
    },
    problem: null,
  }
}

export function policiesLinkedToTarget(policies = [], targetType, targetId) {
  if (!targetId) return []
  return policies.filter(
    (p) =>
      p.status === 'active' &&
      (p.links ?? []).some((link) => link.target_type === targetType && link.target_id === targetId),
  )
}

export function mergeLinkedPolicies(listA = [], listB = []) {
  const seen = new Set()
  const out = []
  for (const item of [...listA, ...listB]) {
    if (!item?.id || seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}
