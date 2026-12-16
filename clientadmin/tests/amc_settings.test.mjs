import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  moveListItem,
  normalizeSettingsPayload,
  offeringAmcSummary,
  suggestSettingKey,
  validateSettingsList,
} from '../src/features/amc/utils.js'

describe('AMC settings helpers', () => {
  it('suggests unique snake_case keys from labels', () => {
    assert.equal(suggestSettingKey('Preventive visit', []), 'preventive_visit')
    assert.equal(suggestSettingKey('Preventive visit', ['preventive_visit']), 'preventive_visit_2')
    assert.equal(suggestSettingKey('24x7 Care!', []), '24x7_care')
    assert.equal(suggestSettingKey('---', []), '')
  })

  it('reorders items cleanly and re-indexes sort', () => {
    const items = [
      { key: 'a', label: 'A', sort: 0 },
      { key: 'b', label: 'B', sort: 1 },
      { key: 'c', label: 'C', sort: 2 },
    ]
    assert.deepEqual(
      moveListItem(items, 0, 1).map((x) => [x.key, x.sort]),
      [['b', 0], ['a', 1], ['c', 2]],
    )
    assert.equal(moveListItem(items, 0, -1), items)
    assert.equal(moveListItem(items, 2, 1), items)
  })

  it('validates keys, duplicates, labels, and entitlement metadata', () => {
    assert.equal(validateSettingsList('coverage-types', []).length, 1)
    assert.deepEqual(
      validateSettingsList('coverage-types', [{ key: 'comp', label: 'Comprehensive', active: true }]),
      [],
    )
    const bad = validateSettingsList('entitlement-kinds', [
      { key: 'BadKey', label: 'X', unit: 'visit', counted_by: 'manual', active: true },
      { key: 'dup', label: 'One', unit: 'visit', counted_by: 'manual', active: true },
      { key: 'dup', label: 'Two', unit: 'bogus', counted_by: 'manual', active: true },
    ])
    assert.equal(bad.length, 3)
  })

  it('strips unit and counted_by on non-entitlement lists when normalizing payload', () => {
    assert.deepEqual(
      normalizeSettingsPayload('exclusions', [{ key: 'parts', label: ' Parts ', unit: 'visit', counted_by: 'manual', active: 1 }]),
      [{ key: 'parts', label: 'Parts', unit: null, counted_by: null, active: true, sort: 0 }],
    )
  })

  it('formats offering AMC option summary text', () => {
    assert.equal(offeringAmcSummary({ amc_requirement: 'none', amc_options: [] }), '')
    assert.equal(
      offeringAmcSummary({
        amc_requirement: 'optional',
        amc_options: [
          { name: 'Gold', is_default: true },
          { name: 'Silver', is_default: false },
        ],
      }),
      'AMC: Gold (default), Silver · optional',
    )
  })
})
