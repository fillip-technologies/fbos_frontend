import { describe, it } from 'node:test'
import assert from 'node:assert'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import { entityLabel } from '../src/features/access/permissions.js'

const member = (...perms) => ({ user_type: 'employee', permissions: perms, roles: [] })

describe('Block E & U3/U4 module access rules and entity labels', () => {
  it('checks exact module permissions for M1, M5-M9, M11, M12, U3, and U4', () => {
    assert.equal(hasAccess(member('revenue.tender.read'), ACCESS.tenders), true)
    assert.equal(hasAccess(member('revenue.tender.read'), ACCESS.manageTenders), false)
    assert.equal(hasAccess(member('insight.policy.read'), ACCESS.policies), true)
    assert.equal(hasAccess(member('insight.policy.acknowledge'), ACCESS.acknowledgePolicies), true)
    assert.equal(hasAccess(member('delivery.support.read'), ACCESS.support), true)
    assert.equal(hasAccess(member('delivery.dev.read'), ACCESS.softwareDev), true)
    assert.equal(hasAccess(member('delivery.qa.read'), ACCESS.qa), true)
    assert.equal(hasAccess(member('insight.compliance.read'), ACCESS.compliance), true)
    assert.equal(hasAccess(member('assets.infra.request'), ACCESS.itInfra), true)
    assert.equal(hasAccess(member('assets.infra.request'), ACCESS.readItInfra), false)
    assert.equal(hasAccess(member('assets.infra.read'), ACCESS.readItInfra), true)
    assert.equal(hasAccess(member('insight.analytics.read'), ACCESS.forecasting), true)
    assert.equal(hasAccess(member('insight.analytics.read'), ACCESS.reports), true)
    assert.equal(hasAccess(member('insight.alert.manage'), ACCESS.manageAlerts), true)
    assert.equal(hasAccess(member('identity.user.read'), ACCESS.manageWebhooks), false)
    assert.equal(hasAccess({ user_type: 'client_admin', permissions: [], roles: [] }, ACCESS.manageWebhooks), true)
  })

  it('provides human entity labels for all new permission entities', () => {
    for (const key of ['tender', 'support', 'dev', 'qa', 'infra', 'policy', 'compliance', 'alert', 'corrective_action']) {
      assert.ok(entityLabel(key).length > 0)
    }
  })
})
