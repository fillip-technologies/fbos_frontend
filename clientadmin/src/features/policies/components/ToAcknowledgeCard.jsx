import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { policiesApi } from '@/features/policies/api.js'
import '@/features/policies/policies.css'
import { useQuery } from '@/shared/api/useQuery.js'

export default function ToAcknowledgeCard() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const enabled = Boolean(orgId) && hasAccess(user, ACCESS.policies)

  const { data } = useQuery(
    ['policies', orgId, 'for-me'],
    ({ signal }) => policiesApi.list(orgId, { for_me: 'true', limit: 20 }, { signal }),
    { enabled, keepPrevious: true },
  )

  const rows = data?.data ?? []
  if (rows.length === 0) return null

  return (
    <section className="home-section" aria-label="Policies and SOPs to acknowledge">
      <div className="home-section-head">
        <h2>To read and acknowledge</h2>
        <span>{rows.length}{data?.page?.has_more ? '+' : ''} waiting</span>
      </div>
      <div className="panel">
        <ul className="sop-to-ack-list">
          {rows.slice(0, 8).map((p) => (
            <li key={p.id} className="sop-to-ack-item">
              <div style={{ minWidth: 0 }}>
                <div>
                  <span className="badge" style={{ marginRight: 8 }}>{String(p.kind || 'policy').toUpperCase()}</span>
                  <Link to={`/policies/${p.id}`} style={{ fontWeight: 600 }}>{p.title}</Link>
                </div>
                <div className="muted small mono" style={{ marginTop: 2 }}>
                  {p.code} · v{p.version_no}
                  {p.summary ? ` · ${p.summary}` : ''}
                </div>
              </div>
              <Link className="btn secondary small-btn" to={`/policies/${p.id}`}>Read</Link>
            </li>
          ))}
        </ul>
        {rows.length > 8 && (
          <p className="muted small" style={{ margin: '10px 0 0' }}>
            Showing 8 of {rows.length}{data?.page?.has_more ? '+' : ''}. <Link to="/policies">Open all policies & SOPs</Link>
          </p>
        )}
      </div>
    </section>
  )
}
