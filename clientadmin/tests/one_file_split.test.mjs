import { describe, it } from 'node:test'
import assert from 'node:assert'

import { readCsv, decodeCsv } from '../src/shared/utils/csvImport.js'
import { guessColumns } from '../src/shared/utils/oneFile/columns.js'
import {
  BOOKS_START_LINK,
  MAX_COSTS,
  MAX_PAYMENTS,
  batchesFor,
  booksStartProblem,
  buildPlan,
  limitProblems,
  permissionProblems,
  unusedMatches,
} from '../src/shared/utils/oneFile/split.js'

const plan = (text, mapping) => {
  const { headers, rows } = readCsv(text)
  return buildPlan({ headers, rows, mapping: mapping || guessColumns(headers) })
}

const HEAD = 'type,customer_code,customer_name,gstin,project_code,project_name,agreed_price,gst_pct,reference,date,amount,gst,tds,category,description,employee_code,from,to,share_pct'

describe('one file: splitting the rows', () => {
  it('splits by type, sends each kind its own keys, and keeps the row numbers of the file', () => {
    const p = plan([
      HEAD,
      'customer,C-1,Acme,29AABCU9603R1ZJ,,,,,,,,,,,,,,,',
      'project,C-1,,,P-1,Acme site,150000,18,,,,,,,,,,,',
      'payment,,,,P-1,,,,R-1,2025-06-10,59000,,1000,,,,,,',
      'cost,,,,P-1,,,,B-1,2025-06-15,12000,2160,,software,Hosting,,,,',
      'team,,,,P-1,,,,,,,,,,,EMP-1,2025-06-01,2025-08-31,50',
    ].join('\n'))
    assert.deepStrictEqual(p.presentKinds, ['customers', 'projects', 'payments', 'team', 'costs'])
    assert.deepStrictEqual(p.kinds.customers, [{ row_no: 2, values: { code: 'C-1', name: 'Acme', gstin: '29AABCU9603R1ZJ' } }])
    assert.deepStrictEqual(p.kinds.projects, [{ row_no: 3, values: { customer_code: 'C-1', code: 'P-1', name: 'Acme site', agreed_price: '150000', agreed_gst_pct: '18' } }])
    assert.deepStrictEqual(p.kinds.payments, [{ row_no: 4, values: { project_code: 'P-1', reference: 'R-1', date: '2025-06-10', amount_received: '59000', tds: '1000' } }])
    assert.deepStrictEqual(p.kinds.costs, [{ row_no: 5, values: { project_code: 'P-1', reference: 'B-1', date: '2025-06-15', amount: '12000', gst: '2160', category: 'software', description: 'Hosting' } }])
    assert.deepStrictEqual(p.kinds.team, [{ row_no: 6, values: { project_code: 'P-1', employee_code: 'EMP-1', from: '2025-06-01', to: '2025-08-31', share_pct: '50' } }])
    assert.deepStrictEqual(p.problems, [])
  })

  it('takes rows in any order and keeps each kind’s rows in file order', () => {
    const p = plan([HEAD, 'payment,,,,P-1,,,,R-2,2025-06-11,1,,,,,,,,', 'customer,C-1,Acme,,,,,,,,,,,,,,,,', 'payment,,,,P-1,,,,R-1,2025-06-10,1,,,,,,,,'].join('\n'))
    assert.deepStrictEqual(p.kinds.payments.map((r) => r.row_no), [2, 4])
    assert.deepStrictEqual(p.kinds.customers.map((r) => r.row_no), [3])
    assert.deepStrictEqual(p.presentKinds, ['customers', 'payments'])
  })

  it('skips blank lines and keeps the gaps in the row numbers', () => {
    const p = plan(`${HEAD}\ncustomer,C-1,Acme,,,,,,,,,,,,,,,,\n\n,,,,,,,,,,,,,,,,,,\ncustomer,C-2,Beta,,,,,,,,,,,,,,,,\n\n`)
    assert.deepStrictEqual(p.kinds.customers.map((r) => r.row_no), [2, 5])
    assert.strictEqual(p.totalRows, 2)
    assert.strictEqual(p.maxRowNo, 5)
  })

  it('reads a semicolon file saved by Excel in the Windows code page', () => {
    const bytes = new Uint8Array([...'type;customer_code;customer_name\r\ncustomer;C-1;Jos'].map((c) => c.charCodeAt(0)).concat([0xe9], [...'\r\n'].map((c) => c.charCodeAt(0))))
    const { text, encoding } = decodeCsv(bytes.buffer)
    assert.strictEqual(encoding, 'windows-1252')
    const p = plan(text)
    assert.deepStrictEqual(p.kinds.customers[0].values, { code: 'C-1', name: 'José' })
  })

  it('trims spaces and understands capitals in codes and types', () => {
    const p = plan(`${HEAD}\n  CUSTOMER ,  c-01 ,  Acme  ,,,,,,,,,,,,,,,,\n Project,C-01,,,p-01,Site,,,,,,,,,,,,,`)
    assert.deepStrictEqual(p.kinds.customers[0].values, { code: 'c-01', name: 'Acme' })
    assert.strictEqual(p.kinds.projects[0].values.code, 'p-01')
    assert.strictEqual(p.kinds.projects[0].values.customer_code, 'C-01')
  })

  it('leaves blank cells out of what is sent', () => {
    const p = plan(`${HEAD}\ncustomer,C-1,Acme,,,,,,,,,,,,,,,,`)
    assert.deepStrictEqual(Object.keys(p.kinds.customers[0].values), ['code', 'name'])
  })

  it('passes a formula-looking cell on as plain text (it is made safe when written out, not here)', () => {
    const p = plan(`${HEAD}\ncost,,,,P-1,,,,B-1,2025-06-15,5,,,software,"=HYPERLINK(""http://x"")",,,,`)
    assert.strictEqual(p.kinds.costs[0].values.description, '=HYPERLINK("http://x")')
  })

  it('makes an error of a row with an unknown or missing type, and sends nothing for it', () => {
    const p = plan([HEAD, 'invoice,C-1,Acme,,,,,,,,,,,,,,,,', ',C-2,Beta,,,,,,,,,,,,,,,,', 'customer,C-3,Gamma,,,,,,,,,,,,,,,,'].join('\n'))
    assert.strictEqual(p.unknownRows, 2)
    assert.deepStrictEqual(p.problems.map((x) => [x.rowNo, x.level, x.kind]), [[2, 'error', null], [3, 'error', null]])
    assert.match(p.problems[0].message, /“invoice” is not a type/)
    assert.match(p.problems[1].message, /no type/)
    assert.deepStrictEqual(p.kinds.customers.map((r) => r.row_no), [4])
  })

  it('warns on the row for a value in a column its type does not use', () => {
    const p = plan([HEAD, 'customer,C-1,Acme,,,,,,,,,,1000,,,,,,', 'payment,,,,P-1,,,,R-1,2025-06-10,5,2160,,,,,,,'].join('\n'))
    assert.deepStrictEqual(p.problems.map((x) => [x.rowNo, x.kind, x.level]), [[2, 'customers', 'warning'], [3, 'payments', 'warning']])
    assert.match(p.problems[0].message, /“TDS”.*not used for customers.*left out/)
    assert.match(p.problems[1].message, /“GST”.*not used for payments/)
    assert.strictEqual(p.kinds.customers[0].values.tds, undefined)
  })

  it('does not warn about a blank cell in a column the type does not use', () => {
    const p = plan([HEAD, 'customer,C-1,Acme,,,,,,,,,,   ,,,,,,'].join('\n'))
    assert.deepStrictEqual(p.problems, [])
  })

  it('lists the columns nobody uses, and the matched ones no row in the file can use', () => {
    const headers = ['type', 'customer_code', 'customer_name', 'notes', 'tds']
    const rows = readCsv('type,customer_code,customer_name,notes,tds\ncustomer,C-1,Acme,hello,\n').rows
    const mapping = guessColumns(headers)
    const p = buildPlan({ headers, rows, mapping })
    assert.deepStrictEqual(p.leftOut.map((c) => c.header), ['notes'])
    assert.deepStrictEqual(unusedMatches(p, mapping), ['TDS'])
  })

  it('works when only some kinds are present, and for payments of projects that already exist', () => {
    const p = plan(`type,project_code,reference,date,amount\npayment,P-9,R-1,2025-01-02,100\npayment,P-9,R-2,2025-01-03,200`)
    assert.deepStrictEqual(p.presentKinds, ['payments'])
    assert.deepStrictEqual(p.counts, { customers: 0, projects: 0, payments: 2, team: 0, costs: 0 })
    assert.deepStrictEqual(p.kinds.payments[0].values, { project_code: 'P-9', reference: 'R-1', date: '2025-01-02', amount_received: '100' })
  })

  it('treats a short row as blank in its missing cells', () => {
    const p = plan(`${HEAD}\ncustomer,C-1,Acme`)
    assert.deepStrictEqual(p.kinds.customers[0].values, { code: 'C-1', name: 'Acme' })
  })

  it('batches each kind by the size its own format allows', () => {
    const rows = Array.from({ length: 5 }, (_, i) => `payment,,,,P-1,,,,R-${i},2025-06-10,1,,,,,,,,`).join('\n')
    const p = plan(`${HEAD}\n${rows}`)
    assert.deepStrictEqual(batchesFor(p, 'payments', 2).map((b) => b.length), [2, 2, 1])
    assert.deepStrictEqual(batchesFor(p, 'payments', undefined).map((b) => b.length), [5])
  })
})

describe('one file: the limits and what stops the file', () => {
  const counts = (o) => ({ totalRows: 0, maxRowNo: 0, counts: { customers: 0, projects: 0, payments: 0, team: 0, costs: 0, ...o }, presentKinds: [] })

  it('stops a file over 10,000 rows, 2,000 payments or 2,000 costs, and one with no rows', () => {
    assert.match(limitProblems({ ...counts(), totalRows: 10001 })[0], /10,001 rows; at most 10,000/)
    assert.deepStrictEqual(limitProblems({ ...counts(), totalRows: 10000 }), [])
    assert.match(limitProblems({ ...counts({ payments: MAX_PAYMENTS + 1 }), totalRows: 5 })[0], /2,001 payments; at most 2,000/)
    assert.match(limitProblems({ ...counts({ costs: MAX_COSTS + 1 }), totalRows: 5 })[0], /2,001 other costs; at most 2,000/)
    assert.deepStrictEqual(limitProblems({ ...counts({ payments: MAX_PAYMENTS, costs: MAX_COSTS }), totalRows: 4000 }), [])
    assert.match(limitProblems(counts())[0], /no rows/)
  })

  it('stops a row too far down the file, which blank lines can cause', () => {
    assert.match(limitProblems({ ...counts(), totalRows: 3, maxRowNo: 10002 })[0], /line 10,002/)
    assert.deepStrictEqual(limitProblems({ ...counts(), totalRows: 3, maxRowNo: 10001 }), [])
  })

  it('names each kind in the file that the person may not import', () => {
    const p = { presentKinds: ['customers', 'payments', 'costs'] }
    const out = permissionProblems(p, { customers: true, projects: true, payments: false, team: true, costs: false })
    assert.strictEqual(out.length, 2)
    assert.match(out[0], /payments, but you may not import payments/)
    assert.match(out[1], /other costs/)
    assert.deepStrictEqual(permissionProblems({ presentKinds: ['customers'] }, { customers: true }), [])
  })

  it('stops payments and costs until the books start date is set, with a link to where it is set', () => {
    const withPayments = { counts: { payments: 1, costs: 0 } }
    const problem = booksStartProblem(withPayments, null)
    assert.match(problem.text, /books start date is not set/)
    assert.deepStrictEqual(problem.link, BOOKS_START_LINK)
    assert.strictEqual(BOOKS_START_LINK.to, '/books?tab=months')
    assert.ok(booksStartProblem({ counts: { payments: 0, costs: 3 } }, null))
    assert.strictEqual(booksStartProblem(withPayments, '2024-04-01'), null)
    assert.strictEqual(booksStartProblem(withPayments, undefined), null) // not known: the service decides
    assert.strictEqual(booksStartProblem({ counts: { payments: 0, costs: 0 } }, null), null)
  })
})
