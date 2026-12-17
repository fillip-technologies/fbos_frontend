import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  FREQUENCIES,
  IMPORT_COLUMNS,
  IMPORT_TEMPLATE_CSV,
  REQUIREMENT_KINDS,
  acceptanceText,
  comparisonEmpty,
  comparisonRows,
  draftChanged,
  emptyRequirement,
  emptyResponsibility,
  frequencyLabel,
  groupByArea,
  jobDescriptionStatus,
  jobDescriptionText,
  moveItem,
  requirementKindLabel,
  toDraftBody,
  toDraftForm,
  weightTotal,
  weightWarning,
  draftProblems,
  templateChanged,
  toTemplateBody,
  toTemplateForm,
} from '../src/features/people/jobDescriptions.js'

describe('frequency and requirement labels', () => {
  it('maps frequency codes and keeps unknown codes', () => {
    assert.equal(FREQUENCIES.length, 6)
    assert.equal(frequencyLabel('weekly'), 'Weekly')
    assert.equal(frequencyLabel('quarterly'), 'Every quarter')
    assert.equal(frequencyLabel('as_needed'), 'As needed')
    assert.equal(frequencyLabel(null), '')
    assert.equal(frequencyLabel(''), '')
    assert.equal(frequencyLabel('biweekly'), 'biweekly')
  })

  it('maps requirement kinds and defaults unknown to Other', () => {
    assert.equal(REQUIREMENT_KINDS.length, 6)
    assert.equal(requirementKindLabel('education'), 'Education')
    assert.equal(requirementKindLabel('certification'), 'Certification')
    assert.equal(requirementKindLabel('unknown_kind'), 'Other')
    assert.equal(requirementKindLabel(null), 'Other')
  })
})

describe('weightTotal and weightWarning', () => {
  it('sums numeric weights and ignores blanks or nulls', () => {
    assert.equal(weightTotal([]), null)
    assert.equal(weightTotal([{ weight_pct: '' }, { weight_pct: null }]), null)
    assert.equal(weightTotal([{ weight_pct: '40' }, { weight_pct: '' }, { weight_pct: 60 }]), 100)
    assert.equal(weightTotal([{ weight_pct: 33.33 }, { weight_pct: 33.33 }, { weight_pct: 33.34 }]), 100)
  })

  it('warns only when non-null and outside 100 +/- 0.01', () => {
    assert.equal(weightWarning(null), null)
    assert.equal(weightWarning(100), null)
    assert.equal(weightWarning(99.995), null)
    assert.equal(weightWarning(100.005), null)
    assert.equal(weightWarning(85), 'Weights add up to 85%, not 100%.')
    assert.equal(weightWarning(85.34), 'Weights add up to 85.3%, not 100%.')
  })
})

describe('groupByArea', () => {
  it('preserves first-seen area order and puts blanks under General', () => {
    const grouped = groupByArea([
      { area: 'Sales', text: 'Call leads' },
      { area: '', text: 'Attend standup' },
      { area: 'Sales', text: 'Send quotes' },
      { area: null, text: 'Update CRM' },
    ])
    assert.deepEqual(
      grouped.map((g) => ({ area: g.area, texts: g.items.map((i) => i.text) })),
      [
        { area: 'Sales', texts: ['Call leads', 'Send quotes'] },
        { area: 'General', texts: ['Attend standup', 'Update CRM'] },
      ],
    )
  })
})

describe('draft form conversions, dirty detection and moveItem', () => {
  it('round-trips a version through toDraftForm and toDraftBody', () => {
    const row = { id: 'r1', area: 'Sales', text: '  Call leads  ', frequency: 'daily', weight_pct: '40', measure: '', target: '' }
    const form = toDraftForm({
      purpose: '  Grow sales  ',
      responsibilities: [row, emptyResponsibility()],
      requirements: [{ kind: 'experience', text: 'B2B', years: '2', required: true }, emptyRequirement()],
      reports_to_job_profile_id: '',
      working_conditions: '',
    })
    const body = toDraftBody(form)
    assert.equal(body.purpose, 'Grow sales')
    assert.equal(body.reports_to_job_profile_id, null)
    assert.equal(body.working_conditions, null)
    assert.deepEqual(body.responsibilities, [
      { id: 'r1', area: 'Sales', text: 'Call leads', frequency: 'daily', weight_pct: 40, measure: null, target: null },
    ])
    assert.deepEqual(body.requirements, [{ kind: 'experience', text: 'B2B', years: 2, required: true }])
  })

  it('detects changes with draftChanged ignoring empty trailing rows', () => {
    const base = toDraftForm({ purpose: 'Why', responsibilities: [{ id: '1', text: 'Duty' }], requirements: [] })
    const withBlank = { ...base, responsibilities: [...base.responsibilities, emptyResponsibility()] }
    assert.equal(draftChanged(base, withBlank), false)
    const edited = { ...base, purpose: 'Changed' }
    assert.equal(draftChanged(base, edited), true)
  })

  it('moves items and keeps ends unchanged', () => {
    assert.deepEqual(moveItem(['a', 'b', 'c'], 0, -1), ['a', 'b', 'c'])
    assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 1), ['a', 'b', 'c'])
    assert.deepEqual(moveItem(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c'])
    assert.deepEqual(moveItem(['a', 'b', 'c'], 1, 1), ['a', 'c', 'b'])
  })
})

describe('comparisonRows and comparisonEmpty', () => {
  it('flattens added, removed and changed rows with field labels', () => {
    const cmp = {
      purpose_changed: false,
      working_conditions_changed: false,
      responsibilities: {
        added: [{ id: '3', text: 'New duty' }],
        removed: [{ id: '2', text: 'Old duty' }],
        changed: [
          {
            before: { id: '1', area: 'Sales', text: 'Call leads', frequency: 'daily', weight_pct: 40, measure: 'Calls', target: '90%' },
            after: { id: '1', area: 'Sales', text: 'Call leads', frequency: 'weekly', weight_pct: 60, measure: 'Calls', target: '90%' },
          },
        ],
      },
      requirements: {
        added: [{ kind: 'skill', text: 'Excel', years: null, required: true }],
        removed: [],
      },
    }
    assert.equal(comparisonEmpty(cmp), false)
    const rows = comparisonRows(cmp)
    assert.deepEqual(
      rows.map((r) => ({ kind: r.kind, section: r.section, text: r.text, changes: r.changes })),
      [
        { kind: 'added', section: 'Responsibility', text: 'New duty', changes: undefined },
        { kind: 'removed', section: 'Responsibility', text: 'Old duty', changes: undefined },
        { kind: 'changed', section: 'Responsibility', text: 'Call leads', changes: ['How often', 'Weight'] },
        { kind: 'added', section: 'Requirement', text: 'Excel', changes: undefined },
      ],
    )
  })

  it('recognizes empty comparisons', () => {
    assert.equal(
      comparisonEmpty({
        purpose_changed: false,
        working_conditions_changed: false,
        responsibilities: { added: [], removed: [], changed: [] },
        requirements: { added: [], removed: [] },
      }),
      true,
    )
    assert.equal(
      comparisonEmpty({
        purpose_changed: true,
        working_conditions_changed: false,
        responsibilities: { added: [], removed: [], changed: [] },
        requirements: { added: [], removed: [] },
      }),
      false,
    )
  })
})

describe('status, acceptance and plain text', () => {
  it('formats every jobDescriptionStatus branch', () => {
    assert.deepEqual(jobDescriptionStatus({ published_version: 3, draft_version: 4 }), { label: 'Published v3 · draft waiting', tone: 'green' })
    assert.deepEqual(jobDescriptionStatus({ published_version: 3 }), { label: 'Published v3', tone: 'green' })
    assert.deepEqual(jobDescriptionStatus({ draft_version: 1 }), { label: 'Draft', tone: 'amber' })
    assert.deepEqual(jobDescriptionStatus({}), { label: 'None', tone: 'muted' })
  })

  it('formats acceptanceText in all three states', () => {
    assert.equal(acceptanceText({ needs_acceptance: true }), 'Waiting for acceptance')
    assert.equal(acceptanceText({ accepted_version: 2, accepted_at: '2026-12-12T10:00:00Z', needs_acceptance: false }), 'Accepted v2 on 12 Dec 2026')
    assert.equal(acceptanceText({}), '')
  })

  it('builds plain text without markdown', () => {
    const text = jobDescriptionText(
      {
        purpose: 'Grow revenue.',
        responsibilities: [{ area: 'Reporting', text: 'Send pipeline report', frequency: 'weekly' }],
        requirements: [{ kind: 'experience', text: 'B2B sales', years: 2, required: true }],
        working_conditions: 'Field travel',
      },
      'Sales Executive',
    )
    assert.ok(text.includes('Grow revenue.'))
    assert.ok(text.includes('- Send pipeline report (Weekly)'))
    assert.ok(text.includes('- B2B sales (2 years, required)'))
    assert.ok(!text.includes('**'))
  })

  it('exports import columns and template CSV', () => {
    assert.equal(IMPORT_COLUMNS.length, 10)
    const lines = IMPORT_TEMPLATE_CSV.trim().split('\n')
    assert.equal(lines.length, 3)
    assert.equal(lines[0], IMPORT_COLUMNS.join(','))
    assert.ok(lines[1].includes(',daily,'))
    assert.ok(lines[2].includes(',weekly,'))
  })
})

describe('draftProblems', () => {
  it('names the row of a weight or years the backend would refuse, ignoring rows that are not sent', () => {
    const form = {
      responsibilities: [
        { text: 'Call leads', weight_pct: '60' },
        { text: 'Report', weight_pct: '150' },
        { text: '', weight_pct: '999' },
        { text: 'Plan', weight_pct: '' },
      ],
      requirements: [
        { text: 'B.Com', years: '2' },
        { text: 'Tally', years: '1.5' },
        { text: 'English', years: '61' },
      ],
    }
    assert.deepEqual(draftProblems(form), [
      'Responsibility 2: the weight must be between 0 and 100.',
      'Requirement 2: years must be a whole number from 0 to 60.',
      'Requirement 3: years must be a whole number from 0 to 60.',
    ])
  })

  it('finds nothing in a clean or empty form', () => {
    assert.deepEqual(draftProblems({ responsibilities: [{ text: 'A', weight_pct: '100' }], requirements: [] }), [])
    assert.deepEqual(draftProblems(null), [])
  })
})

describe('company templates', () => {
  it('round-trips a template without "Reports to" and trims its title', () => {
    const t = {
      title: 'Field Engineer', job_family: 'Service', job_level: null, purpose: 'Keeps things running.',
      responsibilities: [{ text: 'Visit sites', frequency: 'daily', weight_pct: 50 }], requirements: [], working_conditions: null,
    }
    const form = toTemplateForm(t)
    assert.equal(form.job_level, '')
    const body = toTemplateBody({ ...form, title: '  Field Engineer II ' })
    assert.equal(body.title, 'Field Engineer II')
    assert.equal(body.job_level, null)
    assert.equal('reports_to_job_profile_id' in body, false)
    assert.deepEqual(body.responsibilities[0], { area: null, text: 'Visit sites', frequency: 'daily', weight_pct: 50, measure: null, target: null })
    assert.equal(templateChanged(form, toTemplateForm(t)), false)
    assert.equal(templateChanged({ ...form, job_family: 'Field' }, form), true)
  })

  it('round-trips and validates skill_code and min_level on skill requirements', () => {
    const form = toDraftForm({
      requirements: [
        { kind: 'skill', text: 'Python backend', skill_code: 'PY', min_level: 3, required: true },
        { kind: 'education', text: 'B.Tech', required: true },
      ],
    })
    assert.deepEqual(toDraftBody(form).requirements, [
      { kind: 'skill', text: 'Python backend', years: null, required: true, skill_code: 'PY', min_level: 3 },
      { kind: 'education', text: 'B.Tech', years: null, required: true },
    ])
    assert.ok(draftProblems({ requirements: [{ kind: 'skill', text: 'Python', skill_code: '', min_level: '3' }] }).length === 1)
    assert.ok(draftProblems({ requirements: [{ kind: 'skill', text: 'Python', skill_code: 'PY', min_level: '6' }] }).length === 1)
  })
})
