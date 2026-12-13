import { describe, it } from 'node:test'
import assert from 'node:assert'

import { defaultMailAccountId, mailAccountLabel } from '../src/shared/utils/mailAccounts.js'

const company = { id: 'c', name: 'Company', from_name: 'Fillip', from_address: 'info@fillip.test', is_default: true }
const mine = { id: 'm', name: 'Sales', from_name: 'Asha', from_address: 'asha@fillip.test', is_default: false }

describe('mailAccountLabel', () => {
  it('names the account, its address and whether it is the company default', () => {
    assert.strictEqual(mailAccountLabel(company), 'Company — Fillip <info@fillip.test> · company default')
    assert.strictEqual(mailAccountLabel(mine), 'Sales — Asha <asha@fillip.test>')
    assert.strictEqual(mailAccountLabel({ ...mine, from_name: '' }), 'Sales — asha@fillip.test')
  })
})

describe('defaultMailAccountId', () => {
  it('starts on the preferred account, else the company default, else the first', () => {
    assert.strictEqual(defaultMailAccountId([mine, company], 'm'), 'm')
    assert.strictEqual(defaultMailAccountId([mine, company], 'gone'), 'c')
    assert.strictEqual(defaultMailAccountId([mine]), 'm')
    assert.strictEqual(defaultMailAccountId([]), null)
  })
})
