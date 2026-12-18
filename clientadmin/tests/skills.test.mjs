import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildResourceSkillPayload,
  buildSkillPayload,
  buildSkillsMatrix,
  capacityEmploymentType,
  capacitySetupOutcome,
  jdSkillGapStatus,
  matchingCoursesForSkill,
  SKILL_LEVEL_LABEL,
  skillCategories,
  skillGapsForWorker,
  skillLevelLabel,
  trainingSkillHints,
} from '../src/features/management/skills.js'

test('skill levels map 1..5 consistently', () => {
  assert.deepEqual(SKILL_LEVEL_LABEL, {
    1: 'Beginner',
    2: 'Basic',
    3: 'Competent',
    4: 'Advanced',
    5: 'Expert',
  })
  assert.equal(skillLevelLabel(3), 'Competent')
  assert.equal(skillLevelLabel(4, { short: true }), '4 · Advanced')
  assert.equal(skillLevelLabel(null), '—')
})

test('skill and resource-skill payload validators normalize and guard inputs', () => {
  assert.ok(buildSkillPayload({ code: '', name: 'Python', category: 'Tech' }).problem)
  assert.ok(buildSkillPayload({ code: 'PY', name: '', category: 'Tech' }).problem)
  assert.deepEqual(buildSkillPayload({ code: ' PY ', name: ' Python ', category: ' Eng ' }).body, {
    code: 'PY',
    name: 'Python',
    category: 'Eng',
  })
  assert.deepEqual(
    buildSkillPayload({ code: 'PY', name: 'Python 3', category: 'Eng' }, { isEdit: true }).body,
    { name: 'Python 3', category: 'Eng' },
  )

  assert.ok(buildResourceSkillPayload({ level: 0 }).problem)
  assert.ok(buildResourceSkillPayload({ level: 6 }).problem)
  assert.ok(buildResourceSkillPayload({ level: 3, years_experience: -1 }).problem)
  assert.deepEqual(
    buildResourceSkillPayload({ level: '4', years_experience: '2.5', valid_until: '2028-01-01' }).body,
    { level: 4, years_experience: 2.5, valid_until: '2028-01-01' },
  )
})

test('skillGapsForWorker and jdSkillGapStatus detect missing and under-level skills', () => {
  assert.equal(jdSkillGapStatus({ kind: 'skill', skill_code: 'PY', min_level: 3 }, 2).label, 'Needs 3, has 2')
  assert.equal(jdSkillGapStatus({ kind: 'skill', skill_code: 'PY', min_level: 3 }, null).label, 'Not recorded (needs 3)')
  assert.equal(jdSkillGapStatus({ kind: 'skill', skill_code: 'PY', min_level: 3 }, 3).isGap, false)
  assert.equal(jdSkillGapStatus({ kind: 'skill', skill_code: 'PY', min_level: null }, null).isGap, true)

  const gaps = skillGapsForWorker({
    requirements: [
      { kind: 'skill', skill_code: 'PY', min_level: 3, text: 'Python backend', required: true },
      { kind: 'skill', skill_code: 'SEC', min_level: 2, text: 'Security', required: true },
      { kind: 'skill', skill_code: 'SQL', min_level: 2, text: 'SQL', required: false },
      { kind: 'education', text: 'B.Tech' },
    ],
    resourceSkills: [
      { code: 'PY', level: 2 },
      { code: 'SQL', level: 4 },
    ],
    skillsByCode: { PY: { name: 'Python' }, SEC: { name: 'Security' } },
  })
  assert.equal(gaps.length, 2)
  assert.equal(gaps[0].gap_text, 'Needs 3, has 2')
  assert.equal(gaps[1].gap_text, 'Not recorded')
})

test('trainingSkillHints returns completed courses covering skills and matchingCoursesForSkill filters active courses', () => {
  const hints = trainingSkillHints({
    enrollments: [
      { status: 'completed', course_id: 'c1', course_code: 'PY-1', course_title: 'Python 101', skill_codes: ['PY', 'TEST'] },
      { status: 'enrolled', course_id: 'c2', course_code: 'SEC-1', course_title: 'Sec', skill_codes: ['SEC'] },
    ],
    skillsByCode: { PY: { name: 'Python' } },
    resourceSkills: [{ code: 'PY', level: 2 }],
  })
  assert.deepEqual(hints.map((h) => [h.skill_code, h.skill_name, h.current_level]), [
    ['PY', 'Python', 2],
    ['TEST', 'TEST', null],
  ])

  const matches = matchingCoursesForSkill(
    [
      { id: '1', status: 'active', skill_codes: ['PY'] },
      { id: '2', status: 'retired', skill_codes: ['PY'] },
    ],
    'PY',
  )
  assert.deepEqual(matches.map((m) => m.id), ['1'])
})

test('buildSkillsMatrix filters by category, aligns gaps and isolates unplanned workers', () => {
  const skills = [
    { id: 's1', code: 'PY', name: 'Python', category: 'Engineering' },
    { id: 's2', code: 'NEG', name: 'Negotiation', category: 'Sales' },
  ]
  assert.deepEqual(skillCategories(skills), ['Engineering', 'Sales'])

  const { columns, rows, unplannedWorkers } = buildSkillsMatrix({
    skills,
    category: 'Engineering',
    resources: [
      { id: 'r1', user: { id: 'u1', name: 'Asha' }, skills: [{ code: 'PY', level: 2 }] },
    ],
    workers: [
      { id: 'w1', user_id: 'u1', name: 'Asha' },
      { id: 'w2', user_id: 'u2', name: 'Bala' },
      { id: 'w3', user_id: null, name: 'No Login' },
    ],
    requirements: [
      { worker_id: 'w1', user_id: 'u1', skill_code: 'PY', min_level: 3, text: 'Python', required: true },
    ],
  })

  assert.deepEqual(columns.map((c) => c.code), ['PY'])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].gapCount, 1)
  assert.equal(rows[0].cells.PY.gap.label, 'Needs 3, has 2')
  assert.deepEqual(unplannedWorkers.map((w) => w.id), ['w2', 'w3'])
})


test('People employment types map to capacity planning ones', () => {
  assert.equal(capacityEmploymentType('part_time'), 'part_time')
  assert.equal(capacityEmploymentType('contractor'), 'contract')
  assert.equal(capacityEmploymentType('freelancer'), 'contract')
  assert.equal(capacityEmploymentType('intern'), 'intern')
  assert.equal(capacityEmploymentType(undefined), 'full_time')
})

test('setting someone up says when capacity planning skipped them', () => {
  assert.deepEqual(capacitySetupOutcome({ created: [{ id: 'r1' }], skipped: [] }), { added: true, reason: null })
  const skipped = capacitySetupOutcome({ created: [], skipped: [{ user_id: 'u1', reason: 'already_a_resource' }] })
  assert.equal(skipped.added, false)
  assert.match(skipped.reason, /another unit/)
})

test('a skill asked for by two posts is one gap, at the higher level', () => {
  const gaps = skillGapsForWorker({
    requirements: [
      { kind: 'skill', skill_code: 'PY', min_level: 2, text: 'Python' },
      { kind: 'skill', skill_code: 'PY', min_level: 4, text: 'Python backend' },
    ],
    resourceSkills: [{ code: 'PY', level: 3 }],
  })
  assert.equal(gaps.length, 1)
  assert.equal(gaps[0].min_level, 4)
})
