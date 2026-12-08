import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  KEEP,
  SKIP,
  batches,
  checkSummary,
  columnKey,
  guessMapping,
  mappingProblems,
  problemsCsv,
  readCsv,
  rowValues,
} from '../src/features/sales/leadImport.js'

const COLUMNS = ['external_ref', 'contact_name', 'contact_email', 'contact_phone', 'status', 'notes'].map((key) => ({ key }))

describe('reading a lead file', () => {
  it('keeps the spreadsheet row numbers and leaves out blank rows', () => {
    const text = '﻿Contact Name,Contact Email\r\nPriya,priya@acme.in\r\n,\r\n\r\n"Mehta, Arjun",arjun@x.in\r\n'
    const { headers, rows } = readCsv(text)
    assert.deepStrictEqual(headers, ['Contact Name', 'Contact Email'])
    assert.deepStrictEqual(rows.map((r) => r.rowNo), [2, 5])
    assert.deepStrictEqual(rows[1].cells, ['Mehta, Arjun', 'arjun@x.in'])
  })

  it('reads a value with a line break inside quotes as one cell', () => {
    const { rows } = readCsv('contact_name,notes\nPriya,"line one\nline two"\nArjun,\n')
    assert.strictEqual(rows.length, 2)
    assert.strictEqual(rows[0].cells[1], 'line one\nline two')
  })
})

describe('matching columns', () => {
  it('matches names whatever their case, spaces or dashes', () => {
    assert.strictEqual(columnKey(' Owner-Email '), 'owner_email')
    assert.strictEqual(columnKey('CONTACT__NAME'), 'contact_name')
  })

  it('keeps unknown columns as imported details and matches a column once', () => {
    const headers = ['Contact Name', 'Email', 'contact-email', 'Old Stage', '']
    assert.deepStrictEqual(guessMapping(headers, COLUMNS), { 0: 'contact_name', 1: KEEP, 2: 'contact_email', 3: KEEP, 4: SKIP })
  })

  it('needs a name, an email or a phone, and each format column once', () => {
    const headers = ['A', 'B', 'C']
    assert.deepStrictEqual(mappingProblems({ 0: 'contact_name', 1: 'contact_phone', 2: KEEP }, headers), [])
    const problems = mappingProblems({ 0: 'contact_email', 1: 'contact_email', 2: KEEP }, headers)
    assert.strictEqual(problems.length, 2)
    assert.match(problems[0], /A and B are both matched to contact_email/)
    assert.match(problems[1], /contact_name/)
    assert.match(mappingProblems({ 0: 'contact_name' }, headers)[0], /contact_email or contact_phone/)
  })

  it('sends matched cells by format column and kept ones by their own header', () => {
    const headers = ['Name', 'Phone', 'Old Stage', 'Ignore me']
    const mapping = { 0: 'contact_name', 1: 'contact_phone', 2: KEEP, 3: SKIP }
    const row = { rowNo: 7, cells: ['Priya', '9876543210', 'Hot', 'x'] }
    assert.deepStrictEqual(rowValues(row, headers, mapping), {
      row_no: 7,
      values: { contact_name: 'Priya', contact_phone: '9876543210', 'Old Stage': 'Hot' },
    })
  })
})

describe('checking in batches', () => {
  it('cuts the rows into batches of the size given', () => {
    assert.deepStrictEqual(batches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
    assert.deepStrictEqual(batches([], 500), [])
  })

  it('writes each problem as a CSV line, quoting what needs it', () => {
    const csv = problemsCsv([
      { row_no: 3, contact_name: 'Mehta, Arjun', external_ref: 'OLD-2', errors: [{ column: 'contact_email', message: "'x' is not an email address." }], warnings: [] },
      { row_no: 4, contact_name: 'Neha', errors: [], warnings: [{ column: null, message: 'Possible duplicate of LD-2026-0001.' }] },
    ])
    const lines = csv.split('\r\n')
    assert.strictEqual(lines[0], 'row,kind,column,message,contact_name,external_ref')
    assert.strictEqual(lines[1], `3,error,contact_email,'x' is not an email address.,"Mehta, Arjun",OLD-2`)
    assert.strictEqual(lines[2], '4,warning,,Possible duplicate of LD-2026-0001.,Neha,')
  })

  it('sums up what the check found', () => {
    const job = { checked_rows: 10, total_rows: 10, to_create: 7, to_update: 0, to_skip: 2, error_rows: 1 }
    assert.strictEqual(checkSummary(job), '10 of 10 rows checked: 7 new, 2 already imported, 1 with errors.')
  })
})
