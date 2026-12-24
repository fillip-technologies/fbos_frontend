import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import Overview from '@/features/dashboard/components/Overview.jsx'
import ChecklistsCard from '@/features/dashboard/components/ChecklistsCard.jsx'
import MyTargetsCard from '@/features/management/components/MyTargetsCard.jsx'
import ToAcknowledgeCard from '@/features/policies/components/ToAcknowledgeCard.jsx'
import NeedsYou from '@/features/dashboard/components/NeedsYou.jsx'
import WorkReportCard from '@/features/delivery/components/WorkReportCard.jsx'
import SelfService from '@/features/people/components/SelfService.jsx'
import HomeBanner from '@/features/dashboard/components/HomeBanner.jsx'
import NoticesCard from '@/features/announcements/components/NoticesCard.jsx'
import { WelcomeCard, Workspace } from '@/features/dashboard/components/HomeParts.jsx'
import { CREATE_ACTIONS, NAV_ITEMS } from '@/app/navigation.jsx'

// Home page for organization users who aren't client administrators.
export default function MyHome() {
  const { user } = useAuth()
  const canOpenAnything = NAV_ITEMS.some((item) => item.to !== '/' && hasAccess(user, item.access))

  return (
    <div className="home-v2 dash-page">
      <HomeBanner />

      <NoticesCard />

      <WorkReportCard />

      <NeedsYou />

      <SelfService />

      <ToAcknowledgeCard />

      <ChecklistsCard />

      <MyTargetsCard />

      <Overview />

      <WelcomeCard canCreate={CREATE_ACTIONS.some((a) => hasAccess(user, a.access))} />

      {canOpenAnything ? (
        <Workspace user={user} />
      ) : (
        <div className="panel empty-state">
          <h2>Nothing to manage here yet</h2>
          <p className="muted">
            Your account doesn't have access to any admin areas. If you need some, ask your administrator to grant it.
          </p>
        </div>
      )}

      <details className="home-section home-fold">
        <summary className="home-section-head">
          <h2>Your access</h2>
          <span>
            {user.permissions.length} permission{user.permissions.length === 1 ? '' : 's'} · managed by your administrator
          </span>
        </summary>
        <div className="panel">
          <div className="section-head">
            <div>
              <div className="detail-label">Role presets applied</div>
              {user.roles.length > 0 ? (
                <div className="chips">
                  {user.roles.map((r, i) => (
                    <span key={`${r.role_code}-${i}`} className="chip subtle">
                      {r.role_code} · {r.scope_unit ? `${r.scope_unit.name} and below` : 'whole company'}
                      {r.self_only ? ' · own records' : ''}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="muted small" style={{ margin: '4px 0 0' }}>No role presets — your access was given one permission at a time.</p>
              )}
            </div>
            <Link className="btn secondary" to="/profile">My profile</Link>
          </div>
        </div>
      </details>
    </div>
  )
}
