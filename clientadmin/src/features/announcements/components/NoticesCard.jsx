import { Link } from 'react-router-dom'
import { announcementsApi } from '@/features/announcements/api.js'
import '@/features/announcements/announcements.css'
import {
  formatDayInCompanyTime,
  isUpdatedNotice,
  labelMeta,
  sortNotices,
} from '@/features/announcements/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'

// Home page Notices card: shows current notices, unconfirmed must-read and important ones first.
// Stays silent (returns null) when empty, loading, or if the request fails so it never blocks home.
export default function NoticesCard() {
  const { orgId, activeOrg } = useActiveOrg()
  const timeZone = activeOrg?.timezone
  const { data, error } = useQuery(
    ['announcements', orgId, 'mine', 'home'],
    ({ signal }) => announcementsApi.listMineQuiet(orgId, { state: 'current', limit: 5 }, { signal }),
    { enabled: Boolean(orgId), staleTime: 60_000 },
  )

  if (error) return null
  const rows = sortNotices(data?.data ?? [])
  if (rows.length === 0) return null

  return (
    <section className="home-section" aria-labelledby="home-notices-heading">
      <div className="home-section-head">
        <h2 id="home-notices-heading">Notices</h2>
        <Link to="/announcements">See all</Link>
      </div>
      <div className="panel" style={{ padding: 0 }}>
        <ul className="ann-card-list">
          {rows.map((item) => {
            const label = labelMeta(item.label)
            const date = formatDayInCompanyTime(item.published_at || item.created_at, timeZone)
            return (
              <li key={item.id} className="ann-card-row">
                <div className="ann-card-main">
                  <div className="ann-card-title-line">
                    <span className={`ann-label is-${item.label}`}>{label.label}</span>
                    <Link className="ann-card-link" to={`/announcements/${item.id}`}>
                      {item.title}
                    </Link>
                  </div>
                  <div className="ann-card-meta">
                    <span>{date}</span>
                    {isUpdatedNotice(item) && <span className="ann-updated">Updated</span>}
                    {item.needs_confirmation && <span className="ann-confirm-flag">Needs confirmation</span>}
                  </div>
                </div>
                <Link className="btn secondary small-btn" to={`/announcements/${item.id}`}>
                  {item.needs_confirmation ? 'Read and confirm' : 'Read'}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
