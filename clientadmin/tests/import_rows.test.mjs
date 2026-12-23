import { describe, it } from 'node:test'
import assert from 'node:assert'
import Papa from 'papaparse'

import {
  applyPage,
  canStartLoad,
  csvCell,
  emptyNote,
  emptyRows,
  loadRemaining,
  retryKind,
  filterRows,
  jobWasSaved,
  notSavedNote,
  recordPath,
  resultCounts,
  resultLabel,
  rowReason,
  rowResult,
  rowTitle,
  rowsCsv,
} from '../src/shared/utils/importRows.js'

const ID = '0191f3a2-0011-7011-8077-0000001b2aa9'

describe('import rows: result', () => {
  it('reports what happened for a saved job and what is expected for one that was not saved', () => {
    const created = { action: 'create', outcome: 'created' }
    const skipped = { action: 'skip', outcome: 'skipped' }
    const failed = { action: 'error', outcome: 'skipped' }
    assert.deepStrictEqual([created, skipped, failed].map((r) => rowResult(r, true)), ['added', 'left_out', 'error'])
    assert.deepStrictEqual([{ action: 'create' }, { action: 'update' }, { action: 'skip' }, failed].map((r) => rowResult(r, false)),
      ['added', 'updated', 'left_out', 'error'])
    assert.strictEqual(resultLabel('added', true), 'Added')
    assert.strictEqual(resultLabel('added', false), 'Would be added')
    assert.strictEqual(resultLabel('error', false), 'Error')
  })

  it('says nothing was saved for a job that was only checked or failed', () => {
    assert.strictEqual(jobWasSaved({ status: 'imported' }), true)
    assert.strictEqual(jobWasSaved({ status: 'checking' }), false)
    assert.match(notSavedNote({ status: 'checking' }), /^Nothing was saved/)
    assert.match(notSavedNote({ status: 'failed' }), /^Nothing was saved/)
    assert.strictEqual(notSavedNote({ status: 'imported' }), '')
  })

  it('filters and counts every row it is given', () => {
    const rows = [
      { row_no: 2, action: 'create', outcome: 'created' },
      { row_no: 3, action: 'update', outcome: 'updated' },
      { row_no: 4, action: 'skip', outcome: 'skipped' },
      { row_no: 5, action: 'error', outcome: 'skipped' },
      { row_no: 6, action: 'create', outcome: 'created' },
    ]
    assert.deepStrictEqual(filterRows(rows, 'added', true).map((r) => r.row_no), [2, 6])
    assert.deepStrictEqual(filterRows(rows, 'error', true).map((r) => r.row_no), [5])
    assert.strictEqual(filterRows(rows, 'all', true).length, 5)
    assert.deepStrictEqual(resultCounts(rows, true), { all: 5, added: 2, updated: 1, left_out: 1, error: 1 })
  })
})

describe('import rows: record links', () => {
  it('links each kind to a page that exists', () => {
    assert.strictEqual(recordPath('org_units', { action: 'create', org_unit_id: ID }), `/org-units/${ID}`)
    assert.strictEqual(recordPath('leads', { action: 'update', lead_id: ID }), `/leads/${ID}`)
    assert.strictEqual(recordPath('clients', { action: 'skip', client_id: ID }), `/customers/${ID}`)
    assert.strictEqual(recordPath('projects', { action: 'create', work_unit_id: ID }), `/projects/${ID}`)
    for (const kind of ['people', 'leave_balances', 'salary_structures', 'bank_details']) {
      assert.strictEqual(recordPath(kind, { action: 'create', worker_id: ID }), `/people/employees/${ID}`)
    }
  })

  it('opens the project of a milestone, and nothing without a record or for an error row', () => {
    assert.strictEqual(recordPath('milestones', { action: 'create', work_unit_id: ID, milestone_id: 'm' }), `/projects/${ID}`)
    assert.strictEqual(recordPath('milestones', { action: 'create', milestone_id: 'm' }), null)
    assert.strictEqual(recordPath('clients', { action: 'create' }), null)
    assert.strictEqual(recordPath('clients', { action: 'error', client_id: ID }), null)
    assert.strictEqual(recordPath('unknown', { action: 'create', client_id: ID }), null)
  })
})

describe('import rows: names and reasons', () => {
  it('names a row the way its kind does, and shows no pay on salary rows', () => {
    assert.deepStrictEqual(rowTitle({ name: 'Acme', code: 'CL-1', external_ref: 'X' }, 'clients'), { title: 'Acme', ref: 'CL-1' })
    assert.deepStrictEqual(rowTitle({ name: 'Acme', external_ref: 'X' }, 'projects'), { title: 'Acme', ref: 'X' })
    assert.deepStrictEqual(rowTitle({ contact_name: 'Ann', external_ref: 'L1' }, 'leads'), { title: 'Ann', ref: 'L1' })
    const salary = { display_name: 'Ravi', worker_code: 'E-7', summary: 'INR 90000/mo from 2026-04-01' }
    assert.deepStrictEqual(rowTitle(salary, 'salary_structures'), { title: 'Ravi', ref: 'E-7' })
    assert.deepStrictEqual(rowTitle({ summary: 'HDFC ••••1234', worker_code: 'E-7' }, 'bank_details'), { title: 'HDFC ••••1234', ref: 'E-7' })
  })

  it('joins errors and then warnings', () => {
    assert.strictEqual(rowReason({ errors: [{ message: 'Bad GSTIN.' }], warnings: [{ message: 'No address.' }] }), 'Bad GSTIN. No address.')
    assert.strictEqual(rowReason({ errors: [], warnings: [] }), '')
    assert.strictEqual(rowReason({}), '')
  })
})

describe('import rows: loading pages', () => {
  const pages = { 1: { data: [{ row_no: 2 }, { row_no: 3 }], next_after_row: 3 }, 3: { data: [{ row_no: 4 }], next_after_row: 4 }, 4: { data: [{ row_no: 5 }], next_after_row: null } }

  it('follows next_after_row to the last page, keeping rows, cursor and completeness together', async () => {
    const seen = []
    const steps = []
    const state = await loadRemaining(emptyRows(), async (after) => { seen.push(after); return pages[after] }, { onState: (s) => steps.push(s) })
    assert.deepStrictEqual(seen, [1, 3, 4])
    assert.deepStrictEqual(state.rows.map((r) => r.row_no), [2, 3, 4, 5])
    assert.strictEqual(state.complete, true)
    assert.strictEqual(state.after, null)
    assert.deepStrictEqual(steps.map((s) => [s.rows.length, s.after, s.complete]), [[2, 3, false], [3, 4, false], [4, null, true]])
  })

  it('keeps what loaded when a later page fails, and a retry carries on from the cursor without repeats', async () => {
    let latest = emptyRows()
    let fail = true
    const fetchPage = async (after) => {
      if (after === 4 && fail) throw new Error('network')
      return pages[after]
    }
    await assert.rejects(loadRemaining(latest, fetchPage, { onState: (s) => { latest = s } }), /network/)
    assert.deepStrictEqual(latest.rows.map((r) => r.row_no), [2, 3, 4])
    assert.strictEqual(latest.after, 4)
    assert.strictEqual(latest.complete, false)
    fail = false
    const done = await loadRemaining(latest, fetchPage, { onState: (s) => { latest = s } })
    assert.deepStrictEqual(done.rows.map((r) => r.row_no), [2, 3, 4, 5])
    assert.strictEqual(done.complete, true)
  })

  it('adds a page only from the current cursor', () => {
    const one = applyPage(emptyRows(), 1, pages[1])
    assert.strictEqual(applyPage(one, 1, pages[1]), one) // the same answer twice
    assert.strictEqual(applyPage(one, 4, pages[4]), one) // an answer from somewhere else
    assert.strictEqual(applyPage(one, 3, pages[3]).rows.length, 3)
  })

  it('stops, and says it is incomplete, when a page does not move forward or the caller stops', async () => {
    await assert.rejects(loadRemaining(emptyRows(), async () => ({ data: [{ row_no: 2 }], next_after_row: 1 })), /Could not load every row/)
    const stopped = await loadRemaining(emptyRows(), async (after) => pages[after], { shouldStop: () => true }).catch((e) => e)
    assert.ok(stopped instanceof Error || stopped.complete === false)
  })

  it('allows one load at a time', () => {
    assert.strictEqual(canStartLoad(''), true)
    assert.strictEqual(canStartLoad('next'), false)
    assert.strictEqual(canStartLoad('all'), false)
  })

  it('does not say "no rows with this result" while a filter is on and rows are missing', () => {
    const partial = applyPage(emptyRows(), 1, pages[1])
    assert.match(emptyNote(partial, 'error'), /Not every row is loaded/)
    assert.strictEqual(emptyNote(partial, 'all'), 'No rows with this result.')
    const full = { rows: [{ row_no: 2 }], after: null, complete: true }
    assert.strictEqual(emptyNote(full, 'error'), 'No rows with this result.')
    assert.strictEqual(emptyNote({ rows: [], after: null, complete: true }, 'all'), 'This job has no rows.')
    assert.strictEqual(emptyNote(emptyRows(), 'all'), '')
  })

  it('retries what failed', () => {
    assert.strictEqual(retryKind('all'), 'all')
    assert.strictEqual(retryKind(null), 'first')
  })
})

describe('import rows: CSV', () => {
  it('protects every cell from running as a spreadsheet formula', () => {
    for (const text of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\t=1', ' =HYPERLINK("x")', '\n=1']) {
      assert.strictEqual(csvCell(text), `'${text}`, JSON.stringify(text))
    }
    assert.strictEqual(csvCell('Acme'), 'Acme')
    assert.strictEqual(csvCell(null), '')
    assert.strictEqual(csvCell('a=b'), 'a=b')
  })

  it('writes all rows, including long reasons, with commas and quotes kept', () => {
    const rows = [
      { row_no: 2, action: 'create', outcome: 'created', name: '=cmd|"calc"', code: 'CL-1', errors: [], warnings: [{ message: 'Check, please "now".' }] },
      { row_no: 3, action: 'error', outcome: 'skipped', name: 'Bad', external_ref: '@x', errors: [{ message: '-bad' }], warnings: [] },
    ]
    const text = rowsCsv(rows, { kind: 'clients', saved: true })
    const parsed = Papa.parse(text, { header: true, skipEmptyLines: true }).data
    assert.strictEqual(parsed.length, 2)
    assert.deepStrictEqual(parsed[0], { row: '2', result: 'Added', name: `'=cmd|"calc"`, reference: 'CL-1', reason: 'Check, please "now".' })
    assert.deepStrictEqual(parsed[1], { row: '3', result: 'Error', name: 'Bad', reference: `'@x`, reason: `'-bad` })
    const checked = rowsCsv([rows[0]], { kind: 'clients', saved: false })
    assert.match(checked, /Would be added/)
  })
})

describe('import rows: payments', () => {
  it('names a payment row by its project and reference and opens the payment', () => {
    const row = { row_no: 2, action: 'create', outcome: 'created', project_name: 'Acme site', project_code: 'PRJ-1', reference: 'R-1', payment_id: ID }
    assert.deepStrictEqual(rowTitle(row, 'payments'), { title: 'Acme site', ref: 'R-1' })
    assert.deepStrictEqual(rowTitle({ project_code: 'PRJ-1' }, 'payments'), { title: 'PRJ-1', ref: '' })
    assert.strictEqual(recordPath('payments', row), `/payments/${ID}`)
    assert.strictEqual(recordPath('payments', { ...row, payment_id: null }), null)
    assert.strictEqual(recordPath('payments', { ...row, action: 'error' }), null)
  })

  it('reports a skipped reference as left out', () => {
    assert.strictEqual(rowResult({ action: 'skip', outcome: 'skipped' }, true), 'left_out')
    assert.strictEqual(rowResult({ action: 'create' }, false), 'added')
  })
})
