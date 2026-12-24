import { describe, it } from 'node:test'
import assert from 'node:assert'
import Papa from 'papaparse'

import { readCsv } from '../src/shared/utils/csvImport.js'
import { guessColumns } from '../src/shared/utils/oneFile/columns.js'
import {
  applyCheckedRows,
  checkOutcome,
  checkProgress,
  collectProblems,
  countRows,
  filterProblems,
  partCounts,
  problemsCsv,
  savedCounts,
} from '../src/shared/utils/oneFile/results.js'
import {
  attachedImportIds,
  describeRow,
  describedCounts,
  describedCsv,
  fileJob,
  fileNote,
  filterDescribed,
  mergeRows,
  withoutAttached,
} from '../src/shared/utils/oneFile/history.js'
import { buildPlan } from '../src/shared/utils/oneFile/split.js'

const HEAD = 'type,customer_code,customer_name,gstin,project_code,project_name,agreed_price,gst_pct,reference,date,amount,gst,tds,category,description,employee_code,from,to,share_pct'
const planOf = (text) => {
  const { headers, rows } = readCsv(text)
  return buildPlan({ headers, rows, mapping: guessColumns(headers) })
}
const job = (o) => ({ total_rows: 1, checked_rows: 1, to_create: 1, to_update: 0, to_skip: 0, error_rows: 0, ...o })

describe('one file: counts and problems', () => {
  it('counts what is new, already there and wrong for each kind', () => {
    assert.deepStrictEqual(partCounts(job({ total_rows: 10, checked_rows: 10, to_create: 6, to_skip: 3, error_rows: 1 })), { total: 10, checked: 10, isNew: 6, already: 3, wrong: 1 })
    assert.deepStrictEqual(savedCounts({ created: 4, updated: 0, skipped: 2 }), { added: 4, already: 2 })
  })

  it('puts every problem in one list ordered by the row number of the file, errors before warnings, naming the file’s column', () => {
    const stores = {
      customers: { 9: { row_no: 9, name: 'Beta', code: 'C-2', errors: [], warnings: [{ column: 'name', message: 'A similar customer exists.' }] } },
      payments: {
        4: { row_no: 4, reference: 'R-1', project_code: 'P-1', errors: [{ column: 'amount_received', message: 'Not a number.' }], warnings: [] },
        12: { row_no: 12, reference: 'R-2', errors: [{ message: 'No project.' }], warnings: [] },
      },
    }
    const list = collectProblems(stores, [{ rowNo: 6, kind: null, level: 'error', column: 'Type', message: 'No type.', source: 'file' }, { rowNo: 9, kind: 'customers', level: 'error', column: '', message: 'x', source: 'service' }])
    assert.deepStrictEqual(list.map((p) => [p.rowNo, p.kind, p.level]), [[4, 'payments', 'error'], [6, null, 'error'], [9, 'customers', 'error'], [9, 'customers', 'warning'], [12, 'payments', 'error']])
    assert.strictEqual(list[0].column, 'Amount')
    assert.strictEqual(list[0].ref, 'R-1')
  })

  it('filters by kind and by errors or warnings, and “no type” finds the rows of unknown type', () => {
    const list = collectProblems(
      { customers: { 2: { row_no: 2, errors: [], warnings: [{ message: 'w' }] } }, costs: { 3: { row_no: 3, errors: [{ message: 'e' }], warnings: [] } } },
      [{ rowNo: 5, kind: null, level: 'error', column: 'Type', message: 'unknown', source: 'file' }],
    )
    assert.strictEqual(filterProblems(list, { kind: 'costs' }).length, 1)
    assert.strictEqual(filterProblems(list, { level: 'warning' }).length, 1)
    assert.strictEqual(filterProblems(list, { kind: 'none' }).length, 1)
    assert.strictEqual(filterProblems(list, { kind: 'customers', level: 'error' }).length, 0)
    assert.strictEqual(filterProblems(list).length, 3)
  })

  it('forgets a row’s old problems when the row is checked again without them', () => {
    let store = applyCheckedRows({}, [{ row_no: 2, errors: [{ message: 'e' }], warnings: [] }, { row_no: 3, errors: [], warnings: [] }])
    assert.deepStrictEqual(Object.keys(store), ['2'])
    store = applyCheckedRows(store, [{ row_no: 2, errors: [], warnings: [] }])
    assert.deepStrictEqual(store, {})
  })

  it('writes a download that cannot run as a formula in a spreadsheet', () => {
    const list = collectProblems({ costs: { 2: { row_no: 2, project_code: '=HYPERLINK("x")', reference: '@SUM(1)', errors: [{ message: '+cmd|calc' }], warnings: [] } } }, [])
    const parsed = Papa.parse(problemsCsv(list), { header: true }).data
    assert.strictEqual(parsed[0].reason, "'+cmd|calc")
    assert.strictEqual(parsed[0].reference, "'@SUM(1)")
    assert.strictEqual(parsed[0].row, '2')
    assert.strictEqual(parsed[0].type, 'Other costs')
  })
})

describe('one file: is the check done, and may it be imported', () => {
  const plan = planOf(`${HEAD}\ncustomer,C-1,Acme,,,,,,,,,,,,,,,,\npayment,,,,P-1,,,,R-1,2025-06-10,5,,,,,,,,`)
  const done = (k, o) => ({ complete: true, job: job({ total_rows: plan.counts[k], checked_rows: plan.counts[k], to_create: plan.counts[k], ...o }) })

  it('may be imported when every part is checked and nothing is wrong', () => {
    const parts = { customers: done('customers'), payments: done('payments') }
    assert.strictEqual(checkOutcome({ plan, parts, problems: [] }).canImport, true)
  })

  it('may not be imported while a part is not fully checked', () => {
    const parts = { customers: done('customers'), payments: { complete: false, job: job({ total_rows: 1, checked_rows: 0 }) } }
    assert.strictEqual(checkOutcome({ plan, parts, problems: [] }).canImport, false)
  })

  it('may not be imported with an error anywhere, from a service or from the file', () => {
    const parts = { customers: done('customers'), payments: done('payments', { error_rows: 1, to_create: 0 }) }
    const out = checkOutcome({ plan, parts, problems: [] })
    assert.strictEqual(out.canImport, false)
    assert.ok(out.errors >= 1)
    const fileError = planOf(`${HEAD}\nwidget,,,,,,,,,,,,,,,,,,\ncustomer,C-1,Acme,,,,,,,,,,,,,,,,`)
    const ok = { customers: { complete: true, job: job() } }
    const out2 = checkOutcome({ plan: fileError, parts: ok, problems: fileError.problems })
    assert.strictEqual(out2.canImport, false)
    assert.strictEqual(out2.errors, 1)
  })

  it('a warning alone does not stop the import, and is counted', () => {
    const parts = { customers: done('customers'), payments: done('payments') }
    const out = checkOutcome({ plan, parts, problems: [{ level: 'warning', rowNo: 2 }] })
    assert.strictEqual(out.canImport, true)
    assert.strictEqual(out.warnings, 1)
  })

  it('shows a line for each kind in the file, and one for rows of no known type', () => {
    const withUnknown = planOf(`${HEAD}\nwidget,,,,,,,,,,,,,,,,,,\ncustomer,C-1,Acme,,,,,,,,,,,,,,,,`)
    const lines = countRows(withUnknown, { customers: { job: job({ to_skip: 1, to_create: 0 }) } })
    assert.deepStrictEqual(lines.map((l) => [l.label, l.inFile, l.already, l.wrong]), [['Customers', 1, 1, 0], ['No known type', 1, 0, 1]])
  })

  it('reports how many rows are checked of all that will be sent', () => {
    assert.deepStrictEqual(checkProgress(plan, { customers: { job: job() }, payments: { job: job({ checked_rows: 0 }) } }), { done: 1, total: 2 })
  })
})

describe('one file: Past jobs', () => {
  const part = (kind, o = {}) => ({ kind, row_count: 2, import_id: `${kind}-id`, status: 'imported', total_rows: 2, checked_rows: 2, error_rows: 0, created: 2, updated: 0, skipped: 0, failure: null, ...o })
  const record = { id: 'f1', file_name: 'all.csv', total_rows: 4, status: 'partly imported', started_at: '2026-12-01T10:00:00', started_by: { name: 'A' }, parts: [part('customers'), part('projects', { status: 'checking', created: 0 })] }

  it('hides the single jobs that belong to a listed file, and nothing else', () => {
    const jobs = [{ id: 'customers-id' }, { id: 'projects-id' }, { id: 'other' }]
    assert.deepStrictEqual(withoutAttached(jobs, [record]).map((j) => j.id), ['other'])
    assert.deepStrictEqual(withoutAttached(jobs, []).map((j) => j.id), ['customers-id', 'projects-id', 'other'])
    assert.deepStrictEqual([...attachedImportIds([record])], ['customers-id', 'projects-id'])
  })

  it('is one line for the file with the totals of its parts', () => {
    const line = fileJob(record)
    assert.strictEqual(line._source, 'one_file')
    assert.strictEqual(line._kindLabel, 'Customers, Projects')
    assert.strictEqual(line.created, 2)
    assert.strictEqual(line.status, 'partly imported')
  })

  it('shows all rows of all parts in file order, with each part’s result in its own words', () => {
    const merged = mergeRows({
      projects: [{ row_no: 3, name: 'Site', code: 'P-1', action: 'create' }],
      customers: [{ row_no: 5, name: 'Acme', code: 'C-1', action: 'create', outcome: 'created', client_id: 'c1' }, { row_no: 3, name: 'Beta', action: 'skip', outcome: 'skipped' }],
    })
    assert.deepStrictEqual(merged.map((r) => [r.row_no, r._kind]), [[3, 'customers'], [3, 'projects'], [5, 'customers']])
    const rows = merged.map((r) => describeRow(r, record.parts))
    assert.deepStrictEqual(rows.map((r) => r.resultLabel), ['Left out', 'Would be added', 'Added'])
    assert.strictEqual(rows[2].path, '/customers/c1')
    assert.strictEqual(rows[1].path, null) // not saved: nothing to open
    assert.strictEqual(rows[2].kindLabel, 'Customers')
  })

  it('filters rows by kind and result and counts them', () => {
    const merged = mergeRows({ customers: [{ row_no: 2, action: 'create', outcome: 'created' }, { row_no: 3, action: 'error', errors: [{ message: 'x' }] }], payments: [{ row_no: 4, action: 'skip' }] })
    const rows = merged.map((r) => describeRow(r, [part('customers'), part('payments', { status: 'checking' })]))
    assert.strictEqual(filterDescribed(rows, { kind: 'customers' }).length, 2)
    assert.strictEqual(filterDescribed(rows, { result: 'error' }).length, 1)
    assert.deepStrictEqual(describedCounts(rows), { all: 3, added: 1, updated: 0, left_out: 1, error: 1 })
  })

  it('writes the rows as a CSV that cannot run as a formula', () => {
    const rows = mergeRows({ costs: [{ row_no: 2, project_name: '=1+1', reference: '-5', action: 'error', errors: [{ message: '@x' }] }] }).map((r) => describeRow(r, []))
    const parsed = Papa.parse(describedCsv(rows), { header: true }).data[0]
    assert.strictEqual(parsed.name, "'=1+1")
    assert.strictEqual(parsed.reference, "'-5")
    assert.strictEqual(parsed.reason, "'@x")
  })

  it('says which parts are saved above a file that is not all saved', () => {
    assert.match(fileNote(record), /Saved: customers\. Not saved: projects\./)
    assert.match(fileNote({ parts: [part('customers', { status: 'checking' })] }), /Nothing was saved/)
    assert.strictEqual(fileNote({ parts: [part('customers')] }), '')
  })
})
