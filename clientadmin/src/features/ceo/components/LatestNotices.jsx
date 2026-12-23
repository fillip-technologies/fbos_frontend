import { Link } from 'react-router-dom'
import { notificationDeliveriesApi } from '@/features/notifications/settingsApi.js'
import { channelLabel } from '@/features/notifications/settingsUtils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { formatDateTime } from '@/shared/utils/format.js'

const capital = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '')
const STATE = { sent: 'good', delivered: 'good', failed: 'bad', pending: 'wait', sending: 'wait' }

// The newest lines of the delivery log, under the MIS's Filters, so what was sent shows without opening
// the Delivery log tab. One company's: the one in the top bar.
export default function LatestNotices({ orgId, companyName, onOpenLog }) {
  const latest = useQuery(
    ['notification-deliveries', orgId, 'latest'],
    (o) => notificationDeliveriesApi.list(orgId, { limit: 6, offset: 0 }, o),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = latest.data?.data ?? []

  return (
    <section className="mis-latest" aria-label="Latest notifications sent">
      <div className="mis-latest-head">
        <h2>Latest notifications</h2>
        <button type="button" className="link-btn" onClick={onOpenLog}>Delivery log</button>
      </div>
      {latest.loading && !latest.data ? (
        <p className="mis-hint">Loading…</p>
      ) : latest.error && !latest.data ? (
        <p className="mis-hint">The log can’t be loaded right now.</p>
      ) : rows.length === 0 ? (
        <p className="mis-hint">Nothing has been sent yet{companyName ? ` by ${companyName}` : ''}.</p>
      ) : (
        <ul className="mis-latest-list">
          {rows.map((d) => (
            <li key={d.id}>
              <span className="mis-latest-title">
                {d.action_url ? <Link to={d.action_url}>{d.title || d.event_type}</Link> : (d.title || d.event_type)}
              </span>
              <span className="mis-latest-meta">
                {/* The dot repeats the status word beside it: green reached, red failed, amber on its way. */}
                <span className={`mis-state is-${STATE[d.status] ?? 'quiet'}`}><i aria-hidden="true" />{capital(d.status)}</span>
                <span>{channelLabel(d.channel_type)}</span>
                <span>{formatDateTime(d.created_at)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
