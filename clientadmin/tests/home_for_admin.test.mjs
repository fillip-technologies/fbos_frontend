import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACCESS, hasAccess } from '../src/features/auth/access.js'

// A client admin's home is the MIS: the Dashboard leaves their menu, and only theirs.
test('the Dashboard is in the menu for everyone but a client admin', () => {
  const admin = { user_type: 'client_admin', permissions: [] }
  const member = { user_type: 'employee', permissions: [] }
  assert.equal(hasAccess(admin, ACCESS.dashboardInMenu), false)
  assert.equal(hasAccess(member, ACCESS.dashboardInMenu), true)
  // The page itself stays open to all, so "/" can send a client admin on to the MIS.
  assert.equal(hasAccess(admin, ACCESS.dashboard), true)
  assert.equal(hasAccess(admin, ACCESS.ceoDashboard), true)
})
