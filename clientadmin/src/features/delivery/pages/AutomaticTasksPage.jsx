import AutomaticTasksSettings from '@/features/delivery/components/AutomaticTasksSettings.jsx'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'

export default function AutomaticTasksPage() {
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const canManage = hasAccess(me, ACCESS.deliverySetup)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Automatic tasks</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Switch automatic follow-up tasks on or off, adjust due offsets, and pick who owns them in {activeOrg ? `“${activeOrg.name}”` : 'this company'}.
          </p>
        </div>
        <OrgSwitcher />
      </div>
      <AutomaticTasksSettings orgId={orgId} names={names} canManage={canManage} />
    </div>
  )
}
