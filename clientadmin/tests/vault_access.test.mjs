import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import { ABILITIES, entityLabel } from '../src/features/access/permissions.js'

const member = (...perms) => ({ user_type: 'employee', permissions: perms, roles: [] })

describe('Secrets Vault access rules and labels', () => {
  it('gates vault page on assets.vault.read and actions on write/manage', () => {
    assert.equal(hasAccess(member('assets.vault.read'), ACCESS.vault), true)
    assert.equal(hasAccess(member('assets.vault.write'), ACCESS.vault), false)
    assert.equal(hasAccess(member('assets.vault.manage'), ACCESS.vault), false)
    assert.equal(hasAccess(member('assets.asset.read'), ACCESS.vault), false)

    assert.equal(hasAccess(member('assets.vault.read'), ACCESS.vaultWrite), false)
    assert.equal(hasAccess(member('assets.vault.write'), ACCESS.vaultWrite), true)

    assert.equal(hasAccess(member('assets.vault.write'), ACCESS.vaultManage), false)
    assert.equal(hasAccess(member('assets.vault.manage'), ACCESS.vaultManage), true)

    assert.equal(hasAccess({ user_type: 'client_admin', permissions: [], roles: [] }, ACCESS.vault), true)
    assert.equal(hasAccess({ user_type: 'client_admin', permissions: [], roles: [] }, ACCESS.vaultManage), true)
  })

  it('defines plain entity label and role ability for vault', () => {
    assert.equal(entityLabel('vault', 'assets'), 'Secrets vault')
    const ability = ABILITIES.find((a) => a.key === 'vault')
    assert.ok(ability)
    assert.deepEqual(ability.codes, ['assets.vault.write', 'assets.vault.manage'])
  })
})
