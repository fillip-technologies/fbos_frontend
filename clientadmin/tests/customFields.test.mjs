import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  changedAttributes,
  checkCustomEntries,
  checkCustomFields,
  checkFields,
  fieldsFromDefinitions,
  formatFieldValue,
  isShown,
  toAttributes,
  toFormValues,
} from '../src/shared/utils/customFields.js'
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
