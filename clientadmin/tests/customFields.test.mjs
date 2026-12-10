import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildCategoryValuesPatch,
  categoriesFromDefinitions,
  changedAttributes,
  checkCustomEntries,
  checkCustomFields,
  checkFields,
  fieldsFromDefinitions,
  formatFieldValue,
  groupFieldsByCategories,
  isShown,
  toAttributes,
  toFormValues,
} from '../src/shared/utils/customFields.js'
import {
  blankCategoryRow,
  categoryError,
  toCategoryPayload,
  toCategoryRow,
  toField,
  toRow,
} from '../src/features/custom-fields/utils.js'
import { SEO_AUDIT_STARTER_FIELDS, starterFieldsForType } from '../src/features/delivery/departmentSetup.js'

describe('customFields dynamic & repeatable entries helpers', () => {
  it('evaluates show_when against values, arrays, and outer context', () => {
    const scopeField = { key: 'target_url', show_when: { input: 'scope', values: ['landing_page'] } }
    const tagField = { key: 'tag_note', show_when: { input: 'tags', values: ['seo'] } }
    const prioField = { key: 'escalation', show_when: { input: 'priority', values: ['p1'] } }

    assert.equal(isShown(scopeField, { scope: 'full_site' }), false)
    assert.equal(isShown(scopeField, { scope: 'landing_page' }), true)
    assert.equal(isShown(tagField, { tags: ['content', 'seo'] }), true)
    assert.equal(isShown(prioField, {}, { priority: 'p1' }), true)
    assert.equal(isShown(prioField, {}, { priority: 'p3' }), false)
  })

  it('round-trips JSON Schema definitions containing repeatable entries and conditional sub-fields', () => {
    const definitions = [
      {
        vertical_id: null,
        version_no: 1,
        json_schema: {
          type: 'object',
          properties: {
            findings: {
              title: 'Findings',
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  problem_type: { title: 'Problem type', type: 'string', enum: ['Technical', 'On-page'] },
                  status_code: { title: 'HTTP status', type: 'integer' },
                },
                required: ['problem_type'],
              },
            },
          },
        },
        ui_schema: {
          'ui:order': ['findings'],
          findings: {
            'ui:order': ['problem_type', 'status_code'],
            'ui:allow_custom_fields': true,
            items: {
              status_code: {
                'ui:show_when': { input: 'problem_type', values: ['Technical'] },
              },
            },
          },
        },
      },
    ]

    const parsed = fieldsFromDefinitions(definitions)
    assert.equal(parsed.length, 1)
    assert.equal(parsed[0].type, 'entries')
    assert.equal(parsed[0].allow_custom_fields, true)
    assert.deepEqual(
      parsed[0].fields.map((f) => f.key),
      ['problem_type', 'status_code']
    )
    assert.deepEqual(parsed[0].fields[1].show_when, { input: 'problem_type', values: ['Technical'] })
  })

  it('validates conditional entries rows, converts attributes/form values, and summarizes arrays', () => {
    const fields = SEO_AUDIT_STARTER_FIELDS
    assert.equal(starterFieldsForType('seo_audit').length, 2)
    assert.equal(starterFieldsForType('other').length, 0)

    const values = {
      website_url: 'https://example.com',
      findings: [
        {
          problem_type: 'Technical',
          affected_url: 'https://example.com/404',
          severity: 'High',
          http_status: '404',
          custom_fields: [{ name: 'Server header', type: 'text', value: 'nginx' }],
        },
        {
          problem_type: 'On-page',
          affected_url: 'https://example.com/blog',
          severity: 'Medium',
          // missing `on_page_issue` which is required_on_submit ONLY when On-page
        },
      ],
    }

    // Create stage skips required_on_submit (`on_page_issue`).
    assert.deepEqual(checkFields(fields, values, 'create'), {})
    // Submit stage flags row 1's conditional `on_page_issue`.
    assert.deepEqual(checkFields(fields, values, 'submit'), {
      'findings.1.on_page_issue': 'On-page issue is required.',
    })

    const completeValues = {
      ...values,
      findings: [
        values.findings[0],
        { ...values.findings[1], on_page_issue: 'Duplicate title' },
      ],
    }
    const attrs = toAttributes(fields, completeValues)
    assert.equal(attrs.findings[0].http_status, 404)
    assert.equal(attrs.findings[0].custom_fields[0].name, 'Server header')
    assert.equal(formatFieldValue(fields[1], attrs.findings), '2 items')

    const formAgain = toFormValues(fields, attrs)
    assert.equal(formAgain.findings[0].http_status, '404')
    assert.deepEqual(changedAttributes(fields, formAgain, attrs), {})
  })

  it('validates runtime custom_fields and custom_entries', () => {
    assert.deepEqual(
      checkCustomFields([
        { name: 'Canonical URL', type: 'url', value: 'not-a-url' },
        { name: 'Note', type: 'text', value: 'ok' },
        { name: 'note', type: 'text', value: 'dup' },
      ]),
      {
        'custom_fields.0.value': 'Start the link with http:// or https://.',
        'custom_fields.2.name': '“note” is used more than once.',
      }
    )

    assert.deepEqual(
      checkCustomEntries([{ entry_type: '', title: '', custom_fields: [] }]),
      { 'custom_entries.0': 'Enter a type, title, or add a field.' }
    )
  })
})

describe('isShown number rules', () => {
  it('matches numbers by value, as delivery does', () => {
    const field = { key: 'note', show_when: { input: 'weight', values: ['1.0', '2.5'] } }
    assert.equal(isShown(field, { weight: 1 }), true)
    assert.equal(isShown(field, { weight: 2.5 }), true)
    assert.equal(isShown(field, { weight: 3 }), false)
  })
  it('keeps text values as text', () => {
    const field = { key: 'note', show_when: { input: 'weight', values: ['1'] } }
    assert.equal(isShown(field, { weight: '1.0' }), false)
    assert.equal(isShown(field, { weight: '1' }), true)
  })
})

describe('PD-3 form categories and project card helpers', () => {
  it('parses ui:categories, filters by project kind, falls back to More details, and counts filled fields', () => {
    const teamId = '11111111-1111-4111-8111-111111111111'
    const definitions = [
      {
        version_no: 2,
        json_schema: {
          type: 'object',
          properties: {
            ga4_id: { title: 'GA4 ID', type: 'string' },
            gsc_ok: { title: 'Search Console', type: 'boolean' },
            ad_account: { title: 'Ad account', type: 'string' },
            kickoff_note: { title: 'Kickoff note', type: 'string' },
          },
        },
        ui_schema: {
          'ui:order': ['ga4_id', 'gsc_ok', 'ad_account', 'kickoff_note'],
          'ui:categories': [
            { key: 'seo', label: 'SEO access', description: 'Analytics', show_for_kinds: ['seo_retainer'], team_unit_id: teamId },
            { key: 'ads', label: 'Ad accounts', show_for_kinds: ['ppc'] },
          ],
          ga4_id: { 'ui:category': 'seo' },
          gsc_ok: { 'ui:category': 'seo' },
          ad_account: { 'ui:category': 'ads' },
        },
      },
    ]

    const cats = categoriesFromDefinitions(definitions)
    assert.equal(cats.length, 2)
    assert.equal(cats[0].team_unit_id, teamId)

    const fields = fieldsFromDefinitions(definitions)
    assert.deepEqual(fields.map((f) => f.category), ['seo', 'seo', 'ads', null])

    const cards = groupFieldsByCategories({
      categories: cats,
      fields,
      kindCode: 'seo_retainer',
      attributes: { ga4_id: 'G-999' },
    })
    // 'ads' hidden because kindCode is 'seo_retainer'; leftover 'kickoff_note' lands in More details.
    assert.deepEqual(cards.map((c) => [c.key, c.filledCount, c.totalCount]), [
      ['seo', 1, 2],
      ['more_details', 0, 1],
    ])

    // Uncategorized form becomes one "More details" card.
    const uncatCards = groupFieldsByCategories({
      categories: [],
      fields: [{ key: 'legacy', label: 'Legacy', type: 'text' }],
      attributes: { legacy: 'yes' },
    })
    assert.deepEqual(uncatCards.map((c) => [c.key, c.label, c.filledCount, c.totalCount]), [
      ['more_details', 'More details', 1, 1],
    ])
  })

  it('builds partial category patches and round-trips category rows cleanly', () => {
    const catFields = [
      { key: 'ga4_id', label: 'GA4', type: 'text' },
      { key: 'port', label: 'Port', type: 'integer' },
      { key: 'cleared_note', label: 'Cleared', type: 'text' },
    ]
    const patch = buildCategoryValuesPatch(catFields, { ga4_id: 'G-1', port: '443', cleared_note: '' })
    assert.deepEqual(patch, { ga4_id: 'G-1', port: 443, cleared_note: null })

    const row = toCategoryRow({ key: 'seo', label: 'SEO access', show_for_kinds: ['seo'], team_unit_id: '' })
    assert.deepEqual(toCategoryPayload(row), {
      key: 'seo',
      label: 'SEO access',
      description: null,
      show_for_kinds: ['seo'],
      team_unit_id: null,
    })

    const bad = blankCategoryRow()
    assert.equal(categoryError(bad, [bad]), 'Enter a category label.')
    assert.equal(toField({ ...toRow({ key: 'ga4_id', label: 'GA4', type: 'text', category: 'seo' }) }).category, 'seo')
  })
})
