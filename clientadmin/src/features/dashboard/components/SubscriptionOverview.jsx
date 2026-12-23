import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { clientApi } from '@/features/dashboard/api.js'
import Overview from '@/features/dashboard/components/Overview.jsx'
import { HomeHero, WelcomeCard, Workspace } from '@/features/dashboard/components/HomeParts.jsx'
import NeedsYou from '@/features/dashboard/components/NeedsYou.jsx'
import WorkReportCard from '@/features/delivery/components/WorkReportCard.jsx'
import SelfService from '@/features/people/components/SelfService.jsx'
import { CREATE_ACTIONS } from '@/app/navigation.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { organizationsApi } from '@/features/organizations/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { Ring, SERIES, STATUS } from '@/shared/components/Charts.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { daysUntil, formatDate } from '@/shared/utils/format.js'

// Days of the service period already used, as { used, total }; null when the dates don't parse.
function periodUse(start, end) {
  const from = Date.parse(start)
  const to = Date.parse(end)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null
  const day = 86_400_000
  return { used: Math.max(0, Math.min(to - from, Date.now() - from)) / day, total: (to - from) / day }
}

// A ring and its caption: how much of a period or a limit is used.
function PlanRing({ value, max, what }) {
  const share = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div className="plan-ring">
      <span className="flowv-ring">
        <Ring value={value} max={max} size={56} color={share >= 100 ? STATUS.critical : share >= 85 ? STATUS.warning : SERIES[0]} label={`${share}% ${what}`} />
        <strong>{share}%</strong>
      </span>
      <span>{what}</span>
    </div>
  )
}

// Client admins: the client's service period and quotas (/clients/me is client-admin only).
export default function SubscriptionOverview() {
  const { user } = useAuth()
  const clientQuery = useQuery(['client', null, 'me'], ({ signal }) => clientApi.me({ signal }))
  // Same request as the organization switcher's, so it is answered from the cache.
  const orgsQuery = useQuery(['organizations', 'switcher'], ({ signal }) => organizationsApi.list({ limit: 100 }, { signal }), {
    staleTime: 5 * 60_000,
  })
  const client = clientQuery.data
  const orgCount = orgsQuery.data ? orgsQuery.data.data.filter((o) => o.status !== 'deleted').length : null
  const error = clientQuery.error || orgsQuery.error
  const reload = () => {
    clientQuery.reload()
    orgsQuery.reload()
  }

  if (error && !client) return <ErrorBanner error={error} onRetry={reload} />
  if (clientQuery.loading || orgsQuery.loading) return <DetailSkeleton />

  // No end date (the company that runs FBOS): no countdown, no expiry warning.
  const noExpiry = client.subscription_end == null
  const left = noExpiry ? null : daysUntil(client.subscription_end)
  const period = noExpiry ? null : periodUse(client.subscription_start, client.subscription_end)
  return (
    <div className="home-v2 dash-page">
      <HomeHero
        eyebrow={
          <>
            {client.name}{' '}
            <StatusBadge
              status={client.subscription_state}
              label={client.subscription_state === 'unlimited' ? 'Unlimited · No expiry' : undefined}
            />
          </>
        }
        name={user?.name}
        sub="What needs you first, then how things are going."
      >
        <div className="row-actions home-actions">
          {hasAccess(user, ACCESS.ceoDashboard) && <Link className="btn" to="/ceo">MIS</Link>}
          <Link className="btn secondary" to="/profile">My profile</Link>
        </div>
      </HomeHero>

      {client.subscription_state === 'expiring' && (
        <div className="alert warn">
          Your service period ends on {formatDate(client.subscription_end)} ({left} day{left === 1 ? '' : 's'} left).
          Contact your administrator to extend it — all users are locked out once it ends.
        </div>
      )}

      <WorkReportCard />

      <div className="home-bento-top">
        <NeedsYou />
        <SelfService />
      </div>

      <Overview />

      <section className="home-section" aria-label="Service period and limits">
        <div className="home-section-head">
          <h2>Your plan</h2>
          <span>Service period and limits of your account</span>
        </div>
        <div className="cards plan-cards">
          <div className="panel home-feature">
            <div className="plan-card-body">
              <div className="stat-label">{noExpiry ? 'Service status' : 'Service period ends'}</div>
              <div className="stat-value">{noExpiry ? 'Unlimited' : formatDate(client.subscription_end)}</div>
              <div className="stat-sub">
                {noExpiry
                  ? `Since ${formatDate(client.subscription_start)} · No expiry`
                  : `${formatDate(client.subscription_start)} → ${formatDate(client.subscription_end)}`}
                {left !== null && left >= 0 && ` · ${left} day${left === 1 ? '' : 's'} left`}
              </div>
            </div>
            {period && <PlanRing value={period.used} max={period.total} what="of the service period used" />}
          </div>
          <div className="panel">
            <div className="plan-card-body">
              <div className="stat-label">Companies</div>
              <div className="stat-value">
                {orgCount} <span className="muted">/ {client.max_organizations ?? 'Unlimited'}</span>
              </div>
              {client.max_organizations != null && <PlanRing value={orgCount} max={client.max_organizations} what="of your companies used" />}
            </div>
            <div className="stat-sub plan-card-foot">
              <Link to="/organizations">Manage companies</Link>
            </div>
          </div>
          <div className="panel">
            <div className="plan-card-body">
              <div className="stat-label">Users per company</div>
              <div className="stat-value">
                {client.max_users_per_org == null ? (
                  'Unlimited'
                ) : (
                  <>
                    <span className="muted">up to</span> {client.max_users_per_org}
                  </>
                )}
              </div>
            </div>
            <div className="stat-sub plan-card-foot">
              <Link to="/users">Manage users</Link>
            </div>
          </div>
        </div>
      </section>

      <WelcomeCard canCreate={CREATE_ACTIONS.some((a) => hasAccess(user, a.access))} />

      <Workspace user={user} />
    </div>
  )
}
