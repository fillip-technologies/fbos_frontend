import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { announcementsApi } from '@/features/announcements/api.js'
import '@/features/announcements/announcements.css'
import AnnouncementFormDialog from '@/features/announcements/components/AnnouncementFormDialog.jsx'
import {
  ANNOUNCEMENT_LABELS,
  ANNOUNCEMENT_STATUSES,
  canManageAnnouncements,
  canPostAnnouncements,
  canViewSentAnnouncements,
  confirmedSummaryText,
  formatDayInCompanyTime,
  isUpdatedNotice,
  labelMeta,
  readSummaryText,
  statusMeta,
} from '@/features/announcements/utils.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function Announcements() {
  const { user } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const timeZone = activeOrg?.timezone

  const canPost = canPostAnnouncements(user)
  const canManage = canManageAnnouncements(user)
  const canSeeManageTab = canViewSentAnnouncements(user)
  const manageTabLabel = canManage ? 'All' : 'Sent'

  const rawTab = params.get('tab')
  const tab =
    rawTab === 'past'
      ? 'past'
      : rawTab === 'manage' && canSeeManageTab
        ? 'manage'
        : 'current'

  const [statusFilter, setStatusFilter] = useState('')
  const [labelFilter, setLabelFilter] = useState('')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)

  const readerPaging = useCursorPaging(25)
  const managePaging = useCursorPaging(25)

  const readerQuery = useQuery(
    ['announcements', orgId, 'mine', tab, readerPaging.limit, readerPaging.cursor],
    ({ signal }) =>
      announcementsApi.listMine(
        orgId,
        { state: tab === 'past' ? 'past' : 'current', limit: readerPaging.limit, cursor: readerPaging.cursor },
        { signal },
      ),
    { enabled: Boolean(orgId && (tab === 'current' || tab === 'past')), keepPrevious: true },
  )

  const manageQuery = useQuery(
    ['announcements', orgId, 'manage', statusFilter, labelFilter, search, managePaging.limit, managePaging.cursor],
    ({ signal }) =>
      announcementsApi.list(
        orgId,
        {
          status: statusFilter || undefined,
          label: labelFilter || undefined,
          q: search || undefined,
          limit: managePaging.limit,
          cursor: managePaging.cursor,
        },
        { signal },
      ),
    { enabled: Boolean(orgId && tab === 'manage' && canSeeManageTab), keepPrevious: true },
  )

  function switchTab(next) {
    setParams(next === 'current' ? {} : { tab: next }, { replace: true })
  }

  function handleCreated(saved) {
    setCreating(false)
    navigate(`/announcements/${saved.id}`)
  }

  const activeQuery = tab === 'manage' ? manageQuery : readerQuery
  const items = activeQuery.data?.data ?? []
  const paging = tab === 'manage' ? managePaging : readerPaging

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Announcements</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Company notices sent to you, current and past.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canPost && (
            <button type="button" className="btn" onClick={() => setCreating(true)}>
              New announcement
            </button>
          )}
        </div>
      </div>

      <div className="version-tabs" role="tablist" aria-label="Announcements view">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'current'}
          className={`version-tab${tab === 'current' ? ' active' : ''}`}
          onClick={() => switchTab('current')}
        >
          Current
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'past'}
          className={`version-tab${tab === 'past' ? ' active' : ''}`}
          onClick={() => switchTab('past')}
        >
          Past
        </button>
        {canSeeManageTab && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'manage'}
            className={`version-tab${tab === 'manage' ? ' active' : ''}`}
            onClick={() => switchTab('manage')}
          >
            {manageTabLabel}
          </button>
        )}
      </div>

      {tab === 'manage' && (
        <div className="toolbar" style={{ marginBottom: 12, gap: 10, flexWrap: 'wrap' }}>
          <SearchBox
            value={search}
            placeholder="Search title or message"
            onChange={(val) => {
              setSearch(val)
              managePaging.reset()
            }}
            minWidth={240}
          />
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              managePaging.reset()
            }}
          >
            <option value="">All statuses</option>
            {ANNOUNCEMENT_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select
            aria-label="Filter by label"
            value={labelFilter}
            onChange={(e) => {
              setLabelFilter(e.target.value)
              managePaging.reset()
            }}
          >
            <option value="">All labels</option>
            {ANNOUNCEMENT_LABELS.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
        </div>
      )}

      <ErrorBanner error={activeQuery.error} onRetry={activeQuery.reload} />

      <div className={`panel${activeQuery.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0 }}>
        {activeQuery.loading ? (
          <div style={{ padding: 16 }}>
            <PanelSkeleton lines={5} />
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <h2>
              {tab === 'current'
                ? 'No current announcements'
                : tab === 'past'
                  ? 'No past announcements'
                  : 'No announcements found'}
            </h2>
            <p className="muted">
              {tab === 'current'
                ? 'Notices sent to you will appear here.'
                : tab === 'past'
                  ? 'Ended announcements will appear here.'
                  : search || statusFilter || labelFilter
                    ? 'Try clearing or changing your filters.'
                    : canPost
                      ? 'Create an announcement to share an update with your team or the company.'
                      : 'No announcements have been posted yet.'}
            </p>
          </div>
        ) : (
          <ul className="ann-list">
            {items.map((item) => {
              const label = labelMeta(item.label)
              const dateIso =
                tab === 'manage'
                  ? item.published_at || item.publish_at || item.created_at
                  : item.published_at || item.created_at
              const dateText = formatDayInCompanyTime(dateIso, timeZone)
              return (
                <li key={item.id} className="ann-list-row">
                  <div className="ann-list-main">
                    <div className="ann-list-title">
                      <span className={`ann-label is-${item.label}`}>{label.label}</span>
                      <Link to={`/announcements/${item.id}`}>{item.title}</Link>
                      {isUpdatedNotice(item) && <span className="ann-updated">Updated</span>}
                    </div>
                    <p className="ann-list-excerpt">{item.message}</p>
                    <div className="ann-list-meta">
                      <span>{dateText}</span>
                      {item.author_name && <span>By {item.author_name}</span>}
                      {item.files?.length > 0 && (
                        <span>
                          {item.files.length} {item.files.length === 1 ? 'file' : 'files'}
                        </span>
                      )}
                      {tab === 'past' && item.ended_at && (
                        <span>Ended {formatDayInCompanyTime(item.ended_at, timeZone)}</span>
                      )}
                      {tab !== 'manage' && item.needs_confirmation && (
                        <span className="ann-confirm-flag">Needs confirmation</span>
                      )}
                      {tab !== 'manage' && item.label === 'must_read' && !item.needs_confirmation && item.confirmed_at && (
                        <span>Confirmed</span>
                      )}
                      {tab !== 'manage' && item.label !== 'must_read' && item.first_read_at && (
                        <span>Read</span>
                      )}
                    </div>
                  </div>
                  <div className="ann-list-side">
                    {tab === 'manage' ? (
                      <>
                        <StatusBadge status={item.status} label={statusMeta(item.status).label} />
                        {item.totals && (
                          <span className="muted small">
                            {readSummaryText(item.totals)}
                            {item.label === 'must_read' ? ` · ${confirmedSummaryText(item.totals)}` : ''}
                          </span>
                        )}
                      </>
                    ) : (
                      <Link className="btn secondary small-btn" to={`/announcements/${item.id}`}>
                        {item.needs_confirmation ? 'Read and confirm' : 'Open'}
                      </Link>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <Pager {...paging.pagerProps(activeQuery.data)} disabled={activeQuery.loading || activeQuery.refreshing} />

      {creating && (
        <AnnouncementFormDialog
          orgId={orgId}
          timeZone={timeZone}
          onClose={() => setCreating(false)}
          onSaved={handleCreated}
        />
      )}
    </div>
  )
}
