import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS } from '../src/features/auth/access.js'

describe('payment import access', () => {
  it('is guarded by its own permission and counted in the data import page', () => {
    assert.deepStrictEqual(ACCESS.importPayments.permissions, ['finance.payment.import'])
    assert.ok(ACCESS.dataImport.anyPermissions.includes('finance.payment.import'))
  })

  it('lets those who may lock the books set the books start date', () => {
    assert.deepStrictEqual(ACCESS.lockBooks.permissions, ['finance.period.lock'])
  })

  it('shows the project price only to those who may see project profit', () => {
    assert.deepStrictEqual(ACCESS.projectProfit.permissions, ['insight.project_profit.read'])
  })
})
