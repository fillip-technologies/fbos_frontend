import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS } from '../src/features/auth/access.js'
import { recordLinkLabel, recordPath, rowTitle, rowsCsv } from '../src/shared/utils/importRows.js'

const ID = '0191f3a2-0011-7011-8077-0000001b2aa9'

describe('team cost and other cost imports: access', () => {
  it('guards the cost import with its own permission and counts it in the data import page', () => {
    assert.deepStrictEqual(ACCESS.importExpenses.permissions, ['finance.expense.import'])
    assert.ok(ACCESS.dataImport.anyPermissions.includes('finance.expense.import'))
  })

  it('wants both the project import and project profit permissions for team cost, because it carries pay', () => {
    assert.deepStrictEqual(ACCESS.importTeamCost.permissions, ['delivery.work_unit.import', 'insight.project_profit.read'])
  })
})

describe('team cost and other cost imports: rows', () => {
  it('names a team cost line by the person and project, and links to the project', () => {
    const row = { row_no: 2, action: 'create', employee_name: 'Asha Rao', employee_code: 'EMP-1', project_code: 'PRJ-1', work_unit_id: ID }
    assert.deepStrictEqual(rowTitle(row, 'team'), { title: 'Asha Rao', ref: 'PRJ-1' })
    assert.deepStrictEqual(rowTitle({ employee_code: 'EMP-1' }, 'team'), { title: 'EMP-1', ref: '' })
    assert.strictEqual(recordPath('team', row), `/projects/${ID}`)
    assert.strictEqual(recordPath('team', { ...row, action: 'error' }), null)
    assert.strictEqual(recordLinkLabel('team'), 'Open project')
  })

  it('never puts a pay figure into the downloaded list', () => {
    const row = { row_no: 2, action: 'create', outcome: 'created', employee_name: 'Asha Rao', project_code: 'PRJ-1', amount: '120000.00', errors: [], warnings: [] }
    const csv = rowsCsv([row], { kind: 'team', saved: true })
    assert.ok(csv.includes('Asha Rao') && !csv.includes('120000'))
  })

  it('names a cost by its project and reference, and links to the expense', () => {
    const row = { row_no: 2, action: 'create', project_name: 'Acme site', reference: 'BILL-1', expense_id: ID }
    assert.deepStrictEqual(rowTitle(row, 'expenses'), { title: 'Acme site', ref: 'BILL-1' })
    assert.strictEqual(recordPath('expenses', row), `/expenses/${ID}`)
    assert.strictEqual(recordPath('expenses', { ...row, expense_id: null }), null)
    assert.strictEqual(recordLinkLabel('expenses'), 'Open')
  })
})
