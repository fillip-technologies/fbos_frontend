// Pure skills catalogue, level labels, matrix and gap rules. Kept free of React, DOM and @/ imports
// so every rule runs straight under Node's test runner.

export const SKILL_LEVELS = [
  [1, 'Beginner'],
  [2, 'Basic'],
  [3, 'Competent'],
  [4, 'Advanced'],
  [5, 'Expert'],
]
export const SKILL_LEVEL_LABEL = Object.fromEntries(SKILL_LEVELS)

export function skillLevelLabel(level, { short = false } = {}) {
  const num = Number(level)
  const label = SKILL_LEVEL_LABEL[num]
  if (!label) return '—'
  return short ? `${num} · ${label}` : label
}

export function skillCategories(skills = []) {
  return [...new Set(skills.map((s) => String(s.category || '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  )
}

export function buildSkillPayload(form, { isEdit = false } = {}) {
  const code = String(form.code || '').trim()
  const name = String(form.name || '').trim()
  const category = String(form.category || '').trim()
  if (!isEdit && !code) return { body: null, problem: 'Enter a skill code.' }
  if (!name) return { body: null, problem: 'Enter a skill name.' }
  if (!category) return { body: null, problem: 'Enter a skill category.' }

  return {
    body: isEdit ? { name, category } : { code, name, category },
    problem: null,
  }
}

export function buildResourceSkillPayload(form) {
  const level = Number(form.level)
  if (!Number.isInteger(level) || level < 1 || level > 5) {
    return { body: null, problem: 'Pick a level between 1 and 5.' }
  }

  let years = null
  if (form.years_experience !== '' && form.years_experience !== null && form.years_experience !== undefined) {
    years = Number(form.years_experience)
    if (!Number.isFinite(years) || years < 0 || years > 99) {
      return { body: null, problem: 'Years of experience must be between 0 and 99.' }
    }
  }

  const validUntil = String(form.valid_until || '').trim() || null
  return {
    body: {
      level,
      years_experience: years,
      valid_until: validUntil,
    },
    problem: null,
  }
}

export function matchingCoursesForSkill(courses = [], skillCode) {
  if (!skillCode) return []
  return courses.filter(
    (c) => c.status !== 'retired' && Array.isArray(c.skill_codes) && c.skill_codes.includes(skillCode),
  )
}

export function jdSkillGapStatus(req, currentLevel) {
  if (!req || req.kind !== 'skill' || !req.skill_code) return null
  const min = req.min_level != null ? Number(req.min_level) : null
  const has = currentLevel != null ? Number(currentLevel) : null

  if (has === null) {
    return {
      isGap: true,
      label: min != null ? `Not recorded (needs ${min})` : 'Not recorded',
      shortLabel: 'Not recorded',
      needed: min,
      current: null,
    }
  }
  if (min !== null && has < min) {
    return {
      isGap: true,
      label: `Needs ${min}, has ${has}`,
      shortLabel: `Needs ${min}, has ${has}`,
      needed: min,
      current: has,
    }
  }
  return {
    isGap: false,
    label: min != null ? `Meets level ${min}` : 'Recorded',
    shortLabel: 'Met',
    needed: min,
    current: has,
  }
}

export function skillGapsForWorker({ requirements = [], resourceSkills = [], skillsByCode = {} }) {
  const heldMap = Object.fromEntries(resourceSkills.map((s) => [s.code, s]))
  // Two posts can ask for the same skill: keep the highest level asked for, once.
  const strictest = {}
  for (const req of requirements) {
    if (req.kind !== 'skill' || !req.skill_code) continue
    const kept = strictest[req.skill_code]
    if (!kept || Number(req.min_level ?? 0) > Number(kept.min_level ?? 0)) strictest[req.skill_code] = req
  }
  const gaps = []
  for (const req of Object.values(strictest)) {
    const held = heldMap[req.skill_code]
    const status = jdSkillGapStatus(req, held?.level ?? null)
    if (status?.isGap) {
      gaps.push({
        ...req,
        skill_name: skillsByCode[req.skill_code]?.name || req.skill_code,
        current_level: held?.level ?? null,
        gap_text: held?.level == null ? 'Not recorded' : status.label,
        status,
      })
    }
  }
  return gaps
}

// D-11: hints from completed courses that list skill_codes.
export function trainingSkillHints({ enrollments = [], skillsByCode = {}, resourceSkills = [] }) {
  const heldByCode = Object.fromEntries(resourceSkills.map((s) => [s.code, s]))
  const seen = new Set()
  const hints = []
  for (const enr of enrollments) {
    if (enr.status !== 'completed') continue
    for (const code of enr.skill_codes || []) {
      const key = `${enr.course_id || enr.course_code}:${code}`
      if (seen.has(key)) continue
      seen.add(key)
      hints.push({
        course_code: enr.course_code,
        course_title: enr.course_title,
        completed_at: enr.completed_at,
        skill_code: code,
        skill_name: skillsByCode[code]?.name || code,
        current_level: heldByCode[code]?.level ?? null,
      })
    }
  }
  return hints
}

export function buildSkillsMatrix({
  skills = [],
  resources = [],
  workers = [],
  requirements = [],
  category = '',
}) {
  const columns = [...skills]
    .filter((s) => !category || s.category === category)
    .sort((a, b) => a.name.localeCompare(b.name))

  const reqByUser = {}
  const workerByUser = {}
  for (const w of workers) {
    if (w.user_id) workerByUser[w.user_id] = w
  }
  for (const item of requirements) {
    if (!item.skill_code) continue
    const uid = item.user_id || item.worker_id
    if (!uid) continue
    if (!reqByUser[uid]) reqByUser[uid] = {}
    const existing = reqByUser[uid][item.skill_code]
    const nextMin = item.min_level ?? null
    if (!existing || ((nextMin ?? 0) > (existing.min_level ?? 0))) {
      reqByUser[uid][item.skill_code] = item
    }
  }

  const activeUserIds = new Set()
  const rows = [...resources]
    .sort((a, b) => (a.user?.name || '').localeCompare(b.user?.name || ''))
    .map((res) => {
      const userId = res.user?.id || null
      if (userId) activeUserIds.add(userId)
      const worker = userId ? workerByUser[userId] || null : null
      const heldByCode = Object.fromEntries((res.skills || []).map((s) => [s.code, s]))
      const userReqs = (userId && reqByUser[userId]) || (worker && reqByUser[worker.id]) || {}

      const cells = {}
      let gapCount = 0
      for (const col of columns) {
        const held = heldByCode[col.code]
        const req = userReqs[col.code]
        const gap = req ? jdSkillGapStatus({ ...req, kind: 'skill' }, held?.level ?? null) : null
        if (gap?.isGap) gapCount += 1
        cells[col.code] = {
          level: held?.level ?? null,
          years_experience: held?.years_experience ?? null,
          valid_until: held?.valid_until ?? null,
          req,
          gap,
        }
      }
      return {
        resource: res,
        worker,
        name: res.user?.name || res.resource_type,
        gapCount,
        cells,
      }
    })

  const unplannedWorkers = workers
    .filter((w) => !w.user_id || !activeUserIds.has(w.user_id))
    .sort((a, b) => (a.name || a.first_name || '').localeCompare(b.name || b.first_name || ''))

  return { columns, rows, unplannedWorkers }
}

// People's employment types, in capacity planning's words (it has no freelancer or contractor).
const CAPACITY_EMPLOYMENT = { full_time: 'full_time', part_time: 'part_time', contractor: 'contract', freelancer: 'contract', intern: 'intern' }
export function capacityEmploymentType(peopleType) {
  return CAPACITY_EMPLOYMENT[peopleType] || 'full_time'
}

const SKIP_REASONS = {
  not_an_active_employee: 'their login is not an active employee login',
  already_a_resource: 'they are already in capacity planning, under another unit',
}
// `POST /resources/batch` answers 201 even when it set nobody up: say which, and why.
export function capacitySetupOutcome(response) {
  if ((response?.created || []).length > 0) return { added: true, reason: null }
  const skipped = (response?.skipped || [])[0]
  return { added: false, reason: SKIP_REASONS[skipped?.reason] || 'capacity planning did not add them' }
}
