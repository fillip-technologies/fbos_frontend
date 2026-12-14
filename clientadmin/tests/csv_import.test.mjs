import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  KEEP,
  SKIP,
  columnKey,
  decodeCsv,
  guessMapping,
  mappingProblems,
  problemsCsv,
  readCsv,
  rowValues,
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

  it('reads a semicolon file that ends with a line break, as Excel saves it', () => {
    const { headers, rows } = readCsv('﻿name;code\r\nAcme;C-1\r\n\r\nBeta;C-2\r\n')
    assert.deepStrictEqual(headers, ['name', 'code'])
    assert.deepStrictEqual(rows.map((r) => [r.rowNo, r.cells]), [[2, ['Acme', 'C-1']], [4, ['Beta', 'C-2']]])
  })

  it('still reads commas, quoted commas and line breaks in a cell', () => {
    const { headers, rows } = readCsv('name,notes\n"Rao, Asha","one\ntwo"\n')
    assert.deepStrictEqual(headers, ['name', 'notes'])
    assert.deepStrictEqual(rows[0].cells, ['Rao, Asha', 'one\ntwo'])
  })

  it('reads a file saved in the Windows code page instead of turning letters into �', () => {
    const ansi = new Uint8Array([0x6e, 0x61, 0x6d, 0x65, 0x0a, 0x4a, 0x6f, 0x73, 0xe9]) // "name\nJosé" in Windows-1252
    assert.deepStrictEqual(decodeCsv(ansi), { text: 'name\nJosé', encoding: 'windows-1252' })
    assert.deepStrictEqual(decodeCsv(new TextEncoder().encode('name\nJosé ₹')), { text: 'name\nJosé ₹', encoding: 'utf-8' })
  })

  it('a matched column is never overwritten by a kept column with the same name', () => {
    const headers = ['Customer Name', 'name', 'Region']
    const mapping = guessMapping(headers, CLIENT_COLS, { allowExtra: true })
    assert.deepStrictEqual(mapping, { 0: 'name', 1: KEEP, 2: KEEP })
    assert.deepStrictEqual(rowValues({ rowNo: 2, cells: ['Acme', 'Old Acme', 'North'] }, headers, mapping), {
      row_no: 2,
      values: { name: 'Acme', Region: 'North' },
    })
    assert.deepStrictEqual(mappingProblems(mapping, headers, CLIENT_COLS), [
      'name and Customer Name would both fill name; leave one of them out.',
    ])
    assert.deepStrictEqual(mappingProblems({ ...mapping, 1: SKIP }, headers, CLIENT_COLS), [])
  })
})
