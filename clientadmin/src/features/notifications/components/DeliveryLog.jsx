import { useState } from 'react'
import { Link } from 'react-router-dom'
import { notificationDeliveriesApi } from '../settingsApi.js'
import { channelLabel, DELIVERY_STATUSES } from '../settingsUtils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

// Who got what, on which channel, and how it went. A customer's email and phone are masked by the server.
// The event opens the record the notice is about, where it has one.
// `filters` ({ eventType, channelType, status }) is given by a page that keeps the filters elsewhere (the
// MIS's Filters panel); that page remounts the log when they change, so paging starts again.
export default function DeliveryLog({ orgId, events, channels, filters: given = null }) {
  const [own, setFilters] = useState({ eventType: '', channelType: '', status: '' })
  const filters = given ?? own
  const [paging, setPaging] = useState({ page: 1, size: 25 })
  const offset = (paging.page - 1) * paging.size
  const log = useQuery(
    ['notification-deliveries', orgId, filters, paging],
    (o) => notificationDeliveriesApi.list(orgId, { ...filters, limit: paging.size, offset }, o),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = log.data?.data ?? []
  const set = (key) => (e) => { setFilters({ ...filters, [key]: e.target.value }); setPaging((p) => ({ ...p, page: 1 })) }

  return (
    <div>
      {!given && <div className="ns-toolbar">
        <label className="field">
          <span>Event</span>
          <select value={filters.eventType} onChange={set('eventType')}>
            <option value="">All events</option>
            {events.map((e) => <option key={e.code} value={e.code}>{e.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Channel</span>
          <select value={filters.channelType} onChange={set('channelType')}>
            <option value="">All channels</option>
            {channels.map((c) => <option key={c.channel_type} value={c.channel_type}>{c.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Status</span>
          <select value={filters.status} onChange={set('status')}>
            <option value="">Any status</option>
            {DELIVERY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>}
      <ErrorBanner error={log.error} onRetry={log.reload} />
      <div className="panel" style={{ padding: 0, overflowX: 'auto', opacity: log.refreshing ? 0.6 : 1 }}>
        <table>
          <thead>
            <tr><th>When</th><th>Event</th><th>To</th><th>Channel</th><th>Status</th><th>Tries</th></tr>
          </thead>
          <tbody>
            {log.loading ? (
              <TableSkeleton cols={6} rows={6} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="center-note">Nothing has been sent{filters.eventType || filters.channelType || filters.status ? ' with these filters' : ' yet'}.</td></tr>
            ) : (
              rows.map((d) => (
                <tr key={d.id}>
                  <td className="small">{formatDateTime(d.created_at)}</td>
                  <td className="small">
                    {/* The record the notice is about (a task, a meeting, a lead...), in the company picked above. */}
                    {d.action_url ? <Link to={d.action_url}>{d.title || d.event_type}</Link> : (d.title || d.event_type)}
                  </td>
                  <td className="small">
                    {d.recipient_type === 'customer' ? 'Customer' : 'Staff'}
                    <div className="muted">{d.address && d.channel_type !== 'in_app' ? d.address : ''}</div>
                  </td>
                  <td className="small">{channelLabel(d.channel_type)}{d.fallback_of_id ? ' (fallback)' : ''}</td>
                  <td>
                    <StatusBadge status={d.status === 'failed' ? 'overdue' : d.status === 'skipped' ? 'inactive' : 'active'} label={d.status} />
                    {d.last_error && <div className="muted small">{d.last_error}</div>}
                  </td>
                  <td className="small">{d.attempts}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager
        page={paging.page}
        pageSize={paging.size}
        total={log.data?.total ?? null}
        hasMore={Boolean(log.data?.has_more)}
        count={rows.length}
        disabled={log.refreshing}
        onPage={(page) => setPaging((p) => ({ ...p, page }))}
        onPageSize={(size) => setPaging({ page: 1, size })}
      />
    </div>
  )
}
