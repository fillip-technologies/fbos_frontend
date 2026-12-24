import { useState } from 'react'
import { announcementsApi } from '@/features/announcements/api.js'
import {
  announcementErrorMessage,
  confirmedSummaryText,
  formatInCompanyTime,
  readSummaryText,
  remindResultText,
} from '@/features/announcements/utils.js'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'

export default function ReadersPanel({ orgId, announcement, timeZone }) {
  const isMustRead = announcement.label === 'must_read'
  const isPublished = announcement.status === 'published'
  const [filter, setFilter] = useState(isMustRead ? 'unconfirmed' : 'unread')
  const [reminding, setReminding] = useState(false)
  const [remindMessage, setRemindMessage] = useState(null)
  const [remindError, setRemindError] = useState(null)

  const paging = useCursorPaging(25)
  const query = useQuery(
    ['announcement-readers', orgId, announcement.id, filter, paging.limit, paging.cursor],
    ({ signal }) =>
      announcementsApi.readers(
        orgId,
        announcement.id,
        { filter: filter || undefined, limit: paging.limit, cursor: paging.cursor },
        { signal },
      ),
    { enabled: Boolean(orgId && announcement.id), keepPrevious: true },
  )

  const totals = query.data?.totals ?? announcement.totals
  const rows = query.data?.data ?? []

  const filterOptions = [
    { value: '', label: 'All' },
    { value: 'unread', label: 'Unread' },
    { value: 'read', label: 'Read' },
    ...(isMustRead
      ? [
          { value: 'unconfirmed', label: 'Not confirmed' },
          { value: 'confirmed', label: 'Confirmed' },
        ]
      : []),
  ]

  async function handleRemind() {
    setReminding(true)
    setRemindError(null)
    setRemindMessage(null)
    try {
      const res = await announcementsApi.remind(orgId, announcement.id)
      setRemindMessage(remindResultText(res?.reminded))
      query.reload()
    } catch (err) {
      setRemindError(err)
    } finally {
      setReminding(false)
    }
  }

  return (
    <section className="panel" aria-labelledby="ann-readers-heading">
      <div className="ann-filter-row">
        <div>
          <h2 id="ann-readers-heading" style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 600 }}>
            Who has read this
          </h2>
          {totals && (
            <div className="ann-stats">
              <span><strong>{readSummaryText(totals)}</strong></span>
              {isMustRead && <span><strong>{confirmedSummaryText(totals)}</strong></span>}
            </div>
          )}
        </div>
        {isPublished && (
          <button
            type="button"
            className="btn secondary"
            onClick={handleRemind}
            disabled={reminding}
            aria-busy={reminding}
          >
            {reminding ? 'Sending reminders…' : 'Remind'}
          </button>
        )}
      </div>

      {remindMessage && (
        <div className="alert success" role="status" style={{ marginBottom: 12 }}>
          {remindMessage}
        </div>
      )}
      {remindError && (
        <div className="alert error" role="alert" style={{ marginBottom: 12 }}>
          {announcementErrorMessage(remindError)}
        </div>
      )}

      <div className="ann-filter-chips" role="tablist" aria-label="Filter readers" style={{ marginBottom: 12 }}>
        {filterOptions.map((opt) => (
          <button
            key={opt.value || 'all'}
            type="button"
            role="tab"
            aria-selected={filter === opt.value}
            className={`ann-chip-btn${filter === opt.value ? ' active' : ''}`}
            onClick={() => {
              setFilter(opt.value)
              paging.reset()
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />

      <div className={`table-wrap${query.refreshing ? ' is-refreshing' : ''}`}>
        <table>
          <thead>
            <tr>
              <th>Person</th>
              <th>Read</th>
              {isMustRead && <th>Confirmed</th>}
              <th>Last reminded</th>
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={isMustRead ? 4 : 3} rows={5} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={isMustRead ? 4 : 3} className="muted" style={{ padding: 18, textAlign: 'center' }}>
                  No one matches this filter.
                </td>
              </tr>
            ) : (
              rows.map((reader) => (
                <tr key={reader.id}>
                  <td>
                    {reader.name || 'Staff member'}
                    {reader.joined_later && <span className="muted small"> · Joined later</span>}
                  </td>
                  <td>
                    {reader.first_read_at
                      ? formatInCompanyTime(reader.first_read_at, timeZone)
                      : <span className="muted">Not yet</span>}
                  </td>
                  {isMustRead && (
                    <td>
                      {reader.is_confirmed
                        ? formatInCompanyTime(reader.confirmed_at, timeZone)
                        : <span className="muted">Not yet</span>}
                    </td>
                  )}
                  <td>
                    {reader.last_reminded_at
                      ? formatInCompanyTime(reader.last_reminded_at, timeZone)
                      : <span className="muted">—</span>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pager {...paging.pagerProps(query.data)} disabled={query.loading || query.refreshing} />
    </section>
  )
}
