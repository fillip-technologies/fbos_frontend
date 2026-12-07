import { Link, useParams } from 'react-router-dom'
import PersonReport from '@/features/delivery/components/PersonReport.jsx'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'

// A person's report on its own page (/performance/me, /performance/:userId), so people who can't open
// the user's account page still see their own, and a team lead their team's.
export default function PersonPerformance() {
  const { userId } = useParams()
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const id = userId === 'me' ? me?.id : userId
  const self = id === me?.id

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{self ? 'My performance' : names.personName({ id })}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>Work, deadlines and how finished tasks went.</p>
        </div>
        {!self && hasAccess(me, ACCESS.users) && <Link className="btn secondary" to={`/users/${id}?tab=account`}>Account &amp; employee details →</Link>}
      </div>
      <PersonReport userId={id} unitId={self ? me?.home_unit?.id ?? null : null} />
    </div>
  )
}
