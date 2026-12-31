import { Link } from 'react-router-dom'
import { assetsApi } from '@/features/assets/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { getWorker } from '../api.js'
import { toList } from '../utils.js'

// "Asset return during employee exit": the company assets still with someone who is leaving.
// Each is returned on its own page. Assets are kept against the login, so someone without one
// holds none there.
export default function ExitAssets({ workerId }) {
  const { user } = useAuth()
  const orgId = user.organization?.id
  const canSee = hasAccess(user, ACCESS.assets)
  const worker = useQuery(['worker', orgId, workerId], ({ signal }) => getWorker(workerId, { signal }), { enabled: canSee })
  const userId = worker.data?.user_id
  const held = useQuery(
    ['exit-assets', orgId, userId],
    ({ signal }) => assetsApi.clearance(orgId, userId, { signal }),
    { enabled: canSee && Boolean(userId) },
  )

  if (!canSee) return null
  const failed = worker.error || held.error
  const assets = held.data ? toList(held.data) : null
  let body = <span className="muted small">Checking…</span>
  if (failed) body = <span className="muted small">Could not check assets just now.</span>
  else if (worker.data && !userId) body = <span className="muted small">No login, so no assets are recorded against them.</span>
  else if (assets?.length === 0) body = <span className="muted small">No company assets with them.</span>
  else if (assets) {
    body = (
      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
        {assets.map((a) => (
          <li key={a.id}>
            <Link to={`/assets/${a.id}`}>{a.asset_tag} · {a.name}</Link>
            {a.serial_no && <span className="muted small"> · serial {a.serial_no}</span>}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div style={{ marginTop: 12 }}>
      <div className="stat-label">Assets to return</div>
      {body}
    </div>
  )
}
