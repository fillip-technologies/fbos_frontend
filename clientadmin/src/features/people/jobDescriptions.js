// Pure helpers for job descriptions (no React, browser or @/ imports so node --test can load them directly).

export const FREQUENCIES = [
  ['daily', 'Daily'],
  ['weekly', 'Weekly'],
  ['monthly', 'Monthly'],
  ['quarterly', 'Every quarter'],
  ['yearly', 'Yearly'],
  ['as_needed', 'As needed'],
]

const FREQUENCY_LABELS = Object.fromEntries(FREQUENCIES)

export function frequencyLabel(code) {
  if (!code) return ''
  return FREQUENCY_LABELS[code] || String(code)
}

export const REQUIREMENT_KINDS = [
  ['education', 'Education'],
  ['experience', 'Experience'],
  ['skill', 'Skill'],
  ['certification', 'Certification'],
  ['language', 'Language'],
  ['other', 'Other'],
]

const REQUIREMENT_KIND_LABELS = Object.fromEntries(REQUIREMENT_KINDS)

export function requirementKindLabel(code) {
  return REQUIREMENT_KIND_LABELS[code] || 'Other'
}

export function weightTotal(responsibilities) {
  let sum = 0
  let hasWeight = false
  for (const row of responsibilities || []) {
    const raw = row?.weight_pct
    if (raw === null || raw === undefined || String(raw).trim() === '') continue
    const num = Number(raw)
    if (!Number.isFinite(num)) continue
    sum += num
    hasWeight = true
  }
  return hasWeight ? Math.round(sum * 100) / 100 : null
}

export function weightWarning(total) {
  if (total === null || total === undefined) return null
  const num = Number(total)
  if (!Number.isFinite(num) || Math.abs(num - 100) <= 0.01) return null
  const rounded = Math.round(num * 10) / 10
  return `Weights add up to ${rounded}%, not 100%.`
}

export function groupByArea(responsibilities) {
  const groups = new Map()
  for (const item of responsibilities || []) {
    const area = String(item?.area ?? '').trim() || 'General'
    if (!groups.has(area)) groups.set(area, [])
    groups.get(area).push(item)
  }
  return [...groups.entries()].map(([area, items]) => ({ area, items }))
}

export function emptyResponsibility() {
  return { area: '', text: '', frequency: '', weight_pct: '', measure: '', target: '' }
}

export function emptyRequirement() {
  return { kind: 'skill', text: '', years: '', required: true, skill_code: '', min_level: '' }
}

export function toDraftForm(jd) {
  return {
    purpose: jd?.purpose ?? '',
    responsibilities: (jd?.responsibilities || []).map((r) => ({
      ...(r.id ? { id: r.id } : {}),
      area: r.area ?? '',
      text: r.text ?? '',
      frequency: r.frequency ?? '',
      weight_pct: r.weight_pct == null ? '' : String(r.weight_pct),
      measure: r.measure ?? '',
      target: r.target ?? '',
    })),
    requirements: (jd?.requirements || []).map((q) => ({
      kind: q.kind || 'other',
      text: q.text ?? '',
      years: q.years == null ? '' : String(q.years),
      required: q.required !== false,
      skill_code: q.skill_code ?? '',
      min_level: q.min_level == null ? '' : String(q.min_level),
    })),
    reports_to_job_profile_id: jd?.reports_to_job_profile_id ?? '',
    working_conditions: jd?.working_conditions ?? '',
  }
}

const strOrNull = (v) => {
  const s = String(v ?? '').trim()
  return s || null
}

const numOrNull = (v) => {
  const s = String(v ?? '').trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function toDraftBody(form) {
  const responsibilities = []
  for (const r of form?.responsibilities || []) {
    const text = String(r?.text ?? '').trim()
    if (!text) continue
    responsibilities.push({
      ...(r.id ? { id: r.id } : {}),
      area: strOrNull(r.area),
      text,
      frequency: strOrNull(r.frequency),
      weight_pct: numOrNull(r.weight_pct),
      measure: strOrNull(r.measure),
      target: strOrNull(r.target),
    })
  }
  const requirements = []
  for (const q of form?.requirements || []) {
    const text = String(q?.text ?? '').trim()
    if (!text) continue
    const kind = q.kind || 'other'
    const skillCode = kind === 'skill' ? strOrNull(q.skill_code) : null
    const minLevel = skillCode ? numOrNull(q.min_level) : null
    requirements.push({
      kind,
      text,
      years: numOrNull(q.years),
      required: q.required !== false,
      ...(skillCode ? { skill_code: skillCode, ...(minLevel != null ? { min_level: minLevel } : {}) } : {}),
    })
  }
  return {
    purpose: strOrNull(form?.purpose),
    responsibilities,
    requirements,
    reports_to_job_profile_id: strOrNull(form?.reports_to_job_profile_id),
    working_conditions: strOrNull(form?.working_conditions),
  }
}

// What the backend would refuse in a row, said before saving and naming the row as the editor numbers it.
// (People names only the last part of a field in its errors, "weight_pct", so it cannot say which row.)
export function draftProblems(form) {
  const problems = []
  ;(form?.responsibilities || []).forEach((r, i) => {
    if (!String(r?.text ?? '').trim()) return
    const raw = String(r?.weight_pct ?? '').trim()
    if (!raw) return
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0 || n > 100) problems.push(`Responsibility ${i + 1}: the weight must be between 0 and 100.`)
  })
  ;(form?.requirements || []).forEach((q, i) => {
    if (!String(q?.text ?? '').trim()) return
    const raw = String(q?.years ?? '').trim()
    if (raw) {
      const n = Number(raw)
      if (!Number.isInteger(n) || n < 0 || n > 60) problems.push(`Requirement ${i + 1}: years must be a whole number from 0 to 60.`)
    }
    const minRaw = String(q?.min_level ?? '').trim()
    if (minRaw) {
      if (q.kind !== 'skill' || !strOrNull(q.skill_code)) {
        problems.push(`Requirement ${i + 1}: choose a skill before setting a minimum level.`)
      } else {
        const lvl = Number(minRaw)
        if (!Number.isInteger(lvl) || lvl < 1 || lvl > 5) {
          problems.push(`Requirement ${i + 1}: minimum skill level must be between 1 and 5.`)
        }
      }
    }
  })
  return problems
}

// A company template in the editor: the job description fields plus its own title, family and level.
export function toTemplateForm(template) {
  return {
    ...toDraftForm(template),
    title: template?.title ?? '',
    job_family: template?.job_family ?? '',
    job_level: template?.job_level ?? '',
  }
}

// The template's PATCH/POST body: what a draft body has, minus "Reports to" (a template has no designation).
export function toTemplateBody(form) {
  const { reports_to_job_profile_id: _unused, ...body } = toDraftBody(form)
  return {
    ...body,
    title: String(form?.title ?? '').trim(),
    job_family: strOrNull(form?.job_family),
    job_level: strOrNull(form?.job_level),
  }
}

export function templateChanged(a, b) {
  return JSON.stringify(toTemplateBody(a)) !== JSON.stringify(toTemplateBody(b))
}

export function draftChanged(a, b) {
  return JSON.stringify(toDraftBody(a)) !== JSON.stringify(toDraftBody(b))
}

export function moveItem(list, index, delta) {
  const items = Array.isArray(list) ? list : []
  const nextIndex = index + delta
  if (index < 0 || index >= items.length || nextIndex < 0 || nextIndex >= items.length || delta === 0) {
    return [...items]
  }
  const copy = [...items]
  const [moved] = copy.splice(index, 1)
  copy.splice(nextIndex, 0, moved)
  return copy
}

export function jobDescriptionText(jd, title) {
  const parts = []
  if (strOrNull(title)) parts.push(title.trim())
  if (strOrNull(jd?.purpose)) parts.push(jd.purpose.trim())

  const responsibilities = jd?.responsibilities || []
  if (responsibilities.length > 0) {
    const groups = groupByArea(responsibilities)
    const showAreas = groups.length > 1 || (groups[0] && groups[0].area !== 'General')
    const lines = ['Responsibilities:']
    for (const group of groups) {
      if (showAreas) lines.push(group.area)
      for (const r of group.items) {
        const freq = frequencyLabel(r.frequency)
        lines.push(`- ${r.text}${freq ? ` (${freq})` : ''}`)
      }
    }
    parts.push(lines.join('\n'))
  }

  const requirements = jd?.requirements || []
  if (requirements.length > 0) {
    const lines = ['Requirements:']
    for (const q of requirements) {
      const meta = []
      if (q.years !== null && q.years !== undefined && String(q.years).trim() !== '') {
        const y = Number(q.years)
        meta.push(`${y} ${y === 1 ? 'year' : 'years'}`)
      }
      if (q.skill_code) {
        meta.push(q.min_level ? `skill ${q.skill_code} at level ${q.min_level} or higher` : `skill ${q.skill_code}`)
      }
      meta.push(q.required === false ? 'nice to have' : 'required')
      lines.push(`- ${q.text} (${meta.join(', ')})`)
    }
    parts.push(lines.join('\n'))
  }

  if (strOrNull(jd?.working_conditions)) {
    parts.push(`Working conditions:\n${jd.working_conditions.trim()}`)
  }
  return parts.join('\n\n')
}

const COMPARE_FIELDS = [
  ['text', 'Wording'],
  ['area', 'Area'],
  ['frequency', 'How often'],
  ['weight_pct', 'Weight'],
  ['measure', 'Measure'],
  ['target', 'Target'],
]

const normField = (v) => (v === undefined || v === null || v === '' ? null : v)

export function comparisonRows(cmp) {
  if (!cmp) return []
  const rows = []
  for (const r of cmp.responsibilities?.added || []) {
    rows.push({ kind: 'added', section: 'Responsibility', text: r.text, after: r })
  }
  for (const r of cmp.responsibilities?.removed || []) {
    rows.push({ kind: 'removed', section: 'Responsibility', text: r.text, before: r })
  }
  for (const pair of cmp.responsibilities?.changed || []) {
    const { before, after } = pair
    const changes = COMPARE_FIELDS
      .filter(([field]) => normField(before?.[field]) !== normField(after?.[field]))
      .map(([, label]) => label)
    rows.push({
      kind: 'changed',
      section: 'Responsibility',
      text: after?.text || before?.text || '',
      before,
      after,
      changes,
    })
  }
  for (const q of cmp.requirements?.added || []) {
    rows.push({ kind: 'added', section: 'Requirement', text: q.text, after: q })
  }
  for (const q of cmp.requirements?.removed || []) {
    rows.push({ kind: 'removed', section: 'Requirement', text: q.text, before: q })
  }
  return rows
}

export function comparisonEmpty(cmp) {
  if (!cmp) return true
  return !cmp.purpose_changed && !cmp.working_conditions_changed && comparisonRows(cmp).length === 0
}

export function jobDescriptionStatus(profile) {
  const pub = profile?.published_version
  const draft = profile?.draft_version
  if (pub != null && draft != null) return { label: `Published v${pub} · draft waiting`, tone: 'green' }
  if (pub != null) return { label: `Published v${pub}`, tone: 'green' }
  if (draft != null) return { label: 'Draft', tone: 'amber' }
  return { label: 'None', tone: 'muted' }
}

export function acceptanceText(post) {
  if (!post) return ''
  if (post.needs_acceptance) return 'Waiting for acceptance'
  if (post.accepted_version != null) {
    if (!post.accepted_at) return `Accepted v${post.accepted_version}`
    const d = new Date(post.accepted_at)
    if (Number.isNaN(d.getTime())) return `Accepted v${post.accepted_version}`
    const formatted = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    return `Accepted v${post.accepted_version} on ${formatted}`
  }
  return ''
}

export const IMPORT_COLUMNS = [
  'designation_code',
  'designation',
  'job_family',
  'level',
  'area',
  'responsibility',
  'frequency',
  'weight_pct',
  'measure',
  'target',
]

export const IMPORT_TEMPLATE_CSV = [
  IMPORT_COLUMNS.join(','),
  'SALES_EXEC,Sales Executive,Sales,L2,Leads,Call every new lead within one working day,daily,60,Leads called in 1 day,90%',
  'SALES_EXEC,Sales Executive,Sales,L2,Reporting,Send the weekly pipeline report,weekly,40,Weekly report sent on time,Every Friday',
].join('\n')
