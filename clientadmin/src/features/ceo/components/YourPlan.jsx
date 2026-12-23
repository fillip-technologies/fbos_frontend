import { Link } from 'react-router-dom'
import { Panel } from '@/features/ceo/components/Parts.jsx'
import { clientApi } from '@/features/dashboard/api.js'
import { organizationsApi } from '@/features/organizations/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { Ring, SERIES, STATUS } from '@/shared/components/Charts.jsx'
import { daysUntil, formatDate } from '@/shared/utils/format.js'

// A client admin's own account, shown on the MIS because it is their only home (they have no Dashboard).
// /clients/me answers client admins only, so the MIS asks for it only for them.
const useClient = () => useQuery(['client', null, 'me'], ({ signal }) => clientApi.me({ signal }))

// Days of the service period already used, as { used, total }; null when the dates don't parse.
function periodUse(start, end) {
  const from = Date.parse(start)
  const to = Date.parse(end)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null
  const day = 86_400_000
  return { used: Math.max(0, Math.min(to - from, Date.now() - from)) / day, total: (to - from) / day }
}

const daysText = (left) => `${left} day${left === 1 ? '' : 's'}`

// Over the MIS while the service period is ending: once it ends nobody can sign in.
export function PlanEndingAlert() {
  const { data: client } = useClient()
  if (client?.subscription_state !== 'expiring') return null
  const left = daysUntil(client.subscription_end)
  return (
    <div className="alert warn">
      Your service period ends on {formatDate(client.subscription_end)} ({daysText(left)} left).
      Contact your administrator to extend it — all users are locked out once it ends.
    </div>
  )
}

// How much of a period or a limit is used, as a ring with the share in it.
function UseRing({ value, max, what }) {
  const share = max > 0 ? Math.round((value / max) * 100) : 0
  const color = share >= 100 ? STATUS.critical : share >= 85 ? STATUS.warning : SERIES[0]
  return (
    <span className="flowv-ring cc-ring">
      <Ring value={value} max={max} size={64} color={color} label={`${share}% ${what}`} />
      <strong>{share}%</strong>
    </span>
  )
}

// "Your plan": the service period and the account's limits, with where to manage them.
export function YourPlanCard() {
  const clientQuery = useClient()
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

  if (error && !client) {
    return (
      <Panel title="Your plan">
        <ErrorBanner error={error} onRetry={reload} />
      </Panel>
    )
  }
  if (!client || orgCount === null) {
    return (
      <Panel title="Your plan">
        <div className="mis-plan-wait" aria-busy="true" aria-label="Loading your plan" />
      </Panel>
    )
  }

  // No end date (the company that runs the product): no countdown, no ring.
  const noExpiry = client.subscription_end == null
  const left = noExpiry ? null : daysUntil(client.subscription_end)
  const period = noExpiry ? null : periodUse(client.subscription_start, client.subscription_end)
  const maxOrgs = client.max_organizations
  const maxUsers = client.max_users_per_org
  return (
    <Panel title="Your plan" className="mis-plan">
      <div className="mis-plan-grid">
        <div className="mis-plan-item">
          <span className="mis-plan-label">{noExpiry ? 'Service status' : 'Service period ends'}</span>
          <div className="mis-plan-figure">
            {period && <UseRing value={period.used} max={period.total} what="of the service period used" />}
            <div>
              <strong className="mis-plan-value">{noExpiry ? 'Unlimited' : formatDate(client.subscription_end)}</strong>
              <span className="mis-plan-sub">
                {noExpiry
                  ? `Since ${formatDate(client.subscription_start)} · No expiry`
                  : `${formatDate(client.subscription_start)} → ${formatDate(client.subscription_end)}`}
                {left !== null && left >= 0 && ` · ${daysText(left)} left`}
              </span>
            </div>
          </div>
        </div>
        <div className="mis-plan-item">
          <span className="mis-plan-label">Companies</span>
          <div className="mis-plan-figure">
            {maxOrgs != null && <UseRing value={orgCount} max={maxOrgs} what="of your companies used" />}
            <div>
              <strong className="mis-plan-value">
                {orgCount} <span className="muted">/ {maxOrgs ?? 'Unlimited'}</span>
              </strong>
              <Link className="mis-plan-link" to="/organizations">Manage companies</Link>
            </div>
          </div>
        </div>
        <div className="mis-plan-item">
          <span className="mis-plan-label">Users per company</span>
          <div className="mis-plan-figure">
            <div>
              <strong className="mis-plan-value">
                {maxUsers == null ? 'Unlimited' : <><span className="muted">up to</span> {maxUsers}</>}
              </strong>
              <Link className="mis-plan-link" to="/users">Manage users</Link>
            </div>
          </div>
        </div>
      </div>
    </Panel>
  )
}
