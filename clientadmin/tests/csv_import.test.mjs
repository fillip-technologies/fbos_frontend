import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  KEEP,
  SKIP,
  columnKey,
  guessMapping,
  mappingProblems,
  problemsCsv,
  readCsv,
} from '../src/shared/utils/csvImport.js'

const CLIENT_COLS = [
  { key: 'external_ref', label: 'External reference', required: 'no' },
  { key: 'code', label: 'Customer code', required: 'no' },
  { key: 'name', label: 'Customer name', required: 'yes' },
  { key: 'gstin', label: 'GSTIN', required: 'no' },
]

describe('shared csvImport helpers', () => {
  it('defaults unknown headers to SKIP when allowExtra is false', () => {
    const headers = ['Customer Name', 'Legacy Column', 'External Ref']
    assert.deepStrictEqual(guessMapping(headers, CLIENT_COLS, { allowExtra: false }), {
      0: 'name',
      1: SKIP,
      2: 'external_ref',
    })
    assert.deepStrictEqual(guessMapping(headers, CLIENT_COLS, { allowExtra: true }), {
      0: 'name',
      1: KEEP,
      2: 'external_ref',
    })
  })

  it('validates format columns marked required === yes cleanly', () => {
    const headers = ['Code', 'GSTIN']
    const problems = mappingProblems({ 0: 'code', 1: 'gstin' }, headers, CLIENT_COLS)
    assert.strictEqual(problems.length, 1)
    assert.match(problems[0], /Match a column to name/)
    assert.deepStrictEqual(mappingProblems({ 0: 'name', 1: 'gstin' }, ['Customer Name', 'GSTIN'], CLIENT_COLS), [])
  })

  it('supports custom labelOf when serializing problem rows (e.g. masked bank accounts)', () => {
    const { rows } = readCsv('name,code\nAcme,C-1\n')
    assert.strictEqual(rows.length, 1)
    assert.strictEqual(columnKey('First Name'), 'first_name')
    const csv = problemsCsv(
      [{ row_no: 2, display_name: 'Asha Rao', summary: 'HDFC Bank •••• 6789', worker_code: 'EMP-001', errors: [{ column: 'ifsc', message: 'Invalid IFSC' }], warnings: [] }],
      { labelOf: (r) => ({ title: `${r.display_name} (${r.summary})`, ref: r.worker_code }) },
    )
    assert.match(csv, /Asha Rao \(HDFC Bank •••• 6789\)/)
    assert.match(csv, /EMP-001/)
  })
})
