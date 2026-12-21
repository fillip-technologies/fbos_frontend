import { describe, it } from 'node:test'
import assert from 'node:assert'
import * as XLSX from 'xlsx'

import { SKIP } from '../src/shared/utils/csvImport.js'
import { STATEMENT_PRESETS, matchStatementPreset } from '../src/features/banking/statementPresets.js'
import {
  extractCsvGrid,
  extractWorkbookGrid,
  guessHeaderRow,
  guessStatementMapping,
  rowsFromGrid,
  statementMappingProblems,
  statementProblemsCsv,
  statementRowValues,
  toBackendMapping,
} from '../src/features/banking/statementImport.js'

const FIELDS = [
  { key: 'date', label: 'Transaction date', required: true },
  { key: 'description', label: 'Description / narration', required: true },
  { key: 'reference', label: 'Reference / UTR', required: false },
  { key: 'debit', label: 'Debit / withdrawal', required: false },
  { key: 'credit', label: 'Credit / deposit', required: false },
  { key: 'amount', label: 'Amount', required: false },
  { key: 'dr_cr', label: 'Dr / Cr', required: false },
  { key: 'balance', label: 'Running balance', required: false },
  { key: 'value_date', label: 'Value date', required: false },
]

describe('statement import helpers', () => {
  it('ships no invented bank presets until sample files are provided', () => {
    assert.deepStrictEqual(STATEMENT_PRESETS, [])
    assert.strictEqual(matchStatementPreset(['Date', 'Narration', 'Withdrawal', 'Deposit']), null)
  })

  it('guesses the header row past bank preamble rows', () => {
    const { grid } = extractCsvGrid([
      'Account Statement',
      'Customer Name,Example Org',
      'Account Number,XXXX1234',
      '',
      'Txn Date,Narration,Chq/Ref No,Withdrawal Amt,Deposit Amt,Closing Balance',
      '01/10/2026,NEFT ACME,UTR001,,1000.00,1000.00',
      '02/10/2026,RENT,UTR002,200.00,,800.00',
    ].join('\n'))

    const idx = guessHeaderRow(grid)
    assert.strictEqual(idx, 4)

    const { headers, rows } = rowsFromGrid(grid, idx)
    assert.deepStrictEqual(headers, ['Txn Date', 'Narration', 'Chq/Ref No', 'Withdrawal Amt', 'Deposit Amt', 'Closing Balance'])
    assert.strictEqual(rows.length, 2)
    assert.strictEqual(rows[0].rowNo, 6)
    assert.strictEqual(rows[1].rowNo, 7)
  })

  it('guesses generic mapping for Indian statement headers and keeps amounts as strings', () => {
    const headers = ['Txn Date', 'Narration', 'UTR', 'Withdrawal Amt', 'Deposit Amt', 'Closing Balance', 'Branch']
    const guessed = guessStatementMapping(headers, FIELDS)
    assert.strictEqual(guessed.source, 'generic')
    assert.deepStrictEqual(guessed.mapping, {
      0: 'date',
      1: 'description',
      2: 'reference',
      3: 'debit',
      4: 'credit',
      5: 'balance',
      6: SKIP,
    })
    assert.deepStrictEqual(statementMappingProblems(guessed.mapping, headers), [])
    assert.deepStrictEqual(toBackendMapping(guessed.mapping, headers), {
      date: 'Txn Date',
      description: 'Narration',
      reference: 'UTR',
      debit: 'Withdrawal Amt',
      credit: 'Deposit Amt',
      balance: 'Closing Balance',
    })
    assert.deepStrictEqual(
      statementRowValues(
        { rowNo: 6, cells: ['01/10/2026', 'NEFT', 'UTR1', '', '1,23,456.00', '1,23,456.00', 'BLR'] },
        headers,
        guessed.mapping,
      ),
      {
        row_no: 6,
        values: {
          date: '01/10/2026',
          description: 'NEFT',
          reference: 'UTR1',
          debit: '',
          credit: '1,23,456.00',
          balance: '1,23,456.00',
        },
      },
    )
  })

  it('prefers saved account mapping and date format over generic guessing', () => {
    const headers = ['Posting Dt', 'Memo', 'Outflow', 'Inflow']
    const saved = {
      mapping: { date: 'Posting Dt', description: 'Memo', debit: 'Outflow', credit: 'Inflow' },
      date_format: 'DD-Mon-YYYY',
    }
    const guessed = guessStatementMapping(headers, FIELDS, saved)
    assert.strictEqual(guessed.source, 'saved')
    assert.strictEqual(guessed.dateFormat, 'DD-Mon-YYYY')
    assert.deepStrictEqual(guessed.mapping, { 0: 'date', 1: 'description', 2: 'debit', 3: 'credit' })
  })

  it('matches a preset when supplied', () => {
    const preset = {
      id: 'sample_bank',
      label: 'Sample Bank',
      dateFormat: 'DD-MM-YYYY',
      aliases: {
        date: ['booking date'],
        description: ['particulars'],
        amount: ['amt'],
        dr_cr: ['type'],
      },
    }
    const hit = matchStatementPreset(['Booking Date', 'Particulars', 'Amt', 'Type'], [preset])
    assert.ok(hit)
    assert.strictEqual(hit.dateFormat, 'DD-MM-YYYY')
    assert.deepStrictEqual(hit.mapping, { 0: 'date', 1: 'description', 2: 'amount', 3: 'dr_cr' })
  })

  it('validates exactly one amount style and required fields', () => {
    const headers = ['Date', 'Desc', 'Dr', 'Cr', 'Amt', 'Type']
    assert.ok(statementMappingProblems({ 0: 'date', 1: 'description', 2: 'debit', 3: 'credit' }, headers).length === 0)
    assert.ok(statementMappingProblems({ 0: 'date', 1: 'description', 4: 'amount' }, headers).length === 0)
    assert.ok(statementMappingProblems({ 0: 'date', 1: 'description', 4: 'amount', 5: 'dr_cr' }, headers).length === 0)

    assert.match(statementMappingProblems({ 0: 'date', 1: 'description', 2: 'debit' }, headers).join(' '), /one amount style/)
    assert.match(statementMappingProblems({ 0: 'date', 1: 'description', 2: 'debit', 3: 'credit', 4: 'amount' }, headers).join(' '), /one amount style/)
    assert.match(statementMappingProblems({ 1: 'description', 4: 'amount' }, headers).join(' '), /Transaction date/)
    assert.match(statementMappingProblems({ 0: 'date', 4: 'amount' }, headers).join(' '), /Description/)
  })

  it('exports problem rows as CSV', () => {
    const csv = statementProblemsCsv([
      {
        row_no: 4,
        values: { date: 'bad', description: 'ATM Fee' },
        problems: [{ severity: 'error', field: 'date', issue: 'invalid date' }],
      },
    ])
    assert.match(csv, /row,severity,field,issue,date,description/)
    assert.match(csv, /4,error,date,invalid date,bad,ATM Fee/)
  })

  for (const bookType of ['xlsx', 'biff8']) {
    it(`reads real Excel date cells, #,##0 amounts, and text dates accurately (${bookType})`, () => {
      const wb = XLSX.utils.book_new()
      // Build sheet with header, one real date cell (5 Dec 2026) + #,##0 amount (1234.5), and one text date row.
      const ws = XLSX.utils.aoa_to_sheet([
        ['Date', 'Description', 'Amount'],
        [46361, 'Client receipt', 1234.5], // 46361 = 2026-12-05 in Excel 1900 epoch
        ['06-12-2026', 'Bank fee', -25.25],
      ])
      ws.A2.t = 'n'
      ws.A2.z = 'm/d/yy'
      ws.C2.t = 'n'
      ws.C2.z = '#,##0'
      ws.C3.t = 'n'
      ws.C3.z = '#,##0'
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')

      const buf = XLSX.write(wb, { type: 'array', bookType })
      const extracted = extractWorkbookGrid(buf, XLSX)

      assert.deepStrictEqual(extracted.problems, [])
      assert.deepStrictEqual(extracted.dateCols, [0])
      assert.deepStrictEqual(extracted.grid, [
        ['Date', 'Description', 'Amount'],
        ['05/12/2026', 'Client receipt', '1234.5'],
        ['06-12-2026', 'Bank fee', '-25.25'],
      ])
    })
  }
})
