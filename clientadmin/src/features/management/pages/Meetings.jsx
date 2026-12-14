import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { meetingsApi } from '@/features/management/api.js'
import ScheduleMeetingDialog from '@/features/management/components/ScheduleMeetingDialog.jsx'
import {
  ACTION_PRIORITY_LABELS,
  ACTION_STATUS_LABELS,
  MEETING_KIND_LABELS,
  MEETING_STATUS_LABELS,
  personName,
} from '@/features/management/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { invalidate, prefetch, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import RecordLink from '@/shared/components/RecordLink.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'

const TABS = [
  ['upcoming', 'Upcoming'],
  ['past', 'Past'],
  ['needs_approval', 'Needs my approval'],
  ['action_items', 'My action items'],
]

export default function Meetings() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const canWrite = hasAccess(user, ACCESS.meetingsWrite)

  const initialTab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'upcoming'
  const [tab, setTab] = useState(initialTab)
  const [cutoffIso, setCutoffIso] = useState(() => new Date().toISOString())
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [q, setQ] = useState('')
  const [actionStatus, setActionStatus] = useState('')
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const paging = useCursorPaging(25)
  const isScheduleOpen = scheduleOpen || (canWrite && params.get('new') === '1')

  const isActionTab = tab === 'action_items'

  const meetingParams = {
    limit: paging.limit,
    cursor: paging.cursor,
    kind: kind || undefined,
    status: status || undefined,
    q: q.trim() || undefined,
    from: from || (tab === 'upcoming' ? cutoffIso : undefined),
    to: to || (tab === 'past' ? cutoffIso : undefined),
    mine: tab === 'needs_approval' ? 'needs_approval' : undefined,
  }

  const meetingsQuery = useQuery(
    ['meetings', orgId, tab, meetingParams],
    ({ signal }) => meetingsApi.list(orgId, meetingParams, { signal }),
    { enabled: Boolean(orgId) && !isActionTab, keepPrevious: true },
  )

  const actionParams = {
    mine: true,
    status: actionStatus || undefined,
    limit: paging.limit,
    cursor: paging.cursor,
  }
  const actionsQuery = useQuery(
    ['meeting-action-items', orgId, actionParams],
    ({ signal }) => meetingsApi.listActionItems(orgId, actionParams, { signal }),
    { enabled: Boolean(orgId) && isActionTab, keepPrevious: true },
  )

  const approvalCountQ = useQuery(
    ['meetings', orgId, 'needs_approval_count'],
    ({ signal }) => meetingsApi.list(orgId, { mine: 'needs_approval', limit: 25 }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const approvalCount = approvalCountQ.data?.data?.length ?? 0

  const switchTab = (nextTab) => {
    setTab(nextTab)
    setCutoffIso(new Date().toISOString())
    paging.reset()
    setParams(nextTab === 'upcoming' ? {} : { tab: nextTab }, { replace: true })
  }

  const resetFilters = () => {
    setKind('')
    setStatus('')
    setFrom('')
    setTo('')
    setQ('')
    setActionStatus('')
    paging.reset()
  }

  const activeQuery = isActionTab ? actionsQuery : meetingsQuery
  const rows = activeQuery.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Meetings</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Schedule meetings, record proceedings and decisions, and approve minutes.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canWrite && (
            <button type="button" className="btn" onClick={() => setScheduleOpen(true)}>
              + Schedule meeting
            </button>
          )}
        </div>
      </div>

      <div className="version-tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`version-tab${tab === key ? ' active' : ''}`}
            onClick={() => switchTab(key)}
          >
            {label}
            {key === 'needs_approval' && approvalCount > 0 && (
              <span className="badge minutes_review" style={{ marginLeft: 6 }}>{approvalCount}</span>
            )}
          </button>
        ))}
      </div>

      <div className="toolbar" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'center' }}>
        {!isActionTab ? (
          <>
            <input
              type="search"
              placeholder="Search title, code, location…"
              value={q}
              onChange={(e) => { setQ(e.target.value); paging.reset() }}
              style={{ minWidth: 220 }}
            />
            <select value={kind} onChange={(e) => { setKind(e.target.value); paging.reset() }}>
              <option value="">All kinds</option>
              {Object.entries(MEETING_KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
            <select value={status} onChange={(e) => { setStatus(e.target.value); paging.reset() }}>
              <option value="">All statuses</option>
              {Object.entries(MEETING_STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
            <input
              type="date"
              aria-label="From date"
              value={from}
              onChange={(e) => { setFrom(e.target.value); paging.reset() }}
            />
            <input
              type="date"
              aria-label="To date"
              value={to}
              onChange={(e) => { setTo(e.target.value); paging.reset() }}
            />
          </>
        ) : (
          <select value={actionStatus} onChange={(e) => { setActionStatus(e.target.value); paging.reset() }}>
            <option value="">All action statuses</option>
            {Object.entries(ACTION_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        )}
        {(kind || status || from || to || q || actionStatus) && (
          <button type="button" className="btn secondary small-btn" onClick={resetFilters}>Clear</button>
        )}
      </div>

      <ErrorBanner error={activeQuery.error} onRetry={activeQuery.reload} />

      {activeQuery.loading ? (
        <TableSkeleton />
      ) : !isActionTab ? (
        <>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Meeting</th>
                  <th>Kind</th>
                  <th>When</th>
                  <th>Chair</th>
                  <th>Attendees</th>
                  <th>Open actions</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="center-note">
                      {tab === 'needs_approval'
                        ? 'No minutes are waiting for your approval.'
                        : 'No meetings match this view.'}
                    </td>
                  </tr>
                )}
                {rows.map((m) => (
                  <tr
                    key={m.id}
                    className="clickable"
                    onMouseEnter={() => prefetch(['meeting', orgId, m.id], ({ signal }) => meetingsApi.get(orgId, m.id, { signal }))}
                    onClick={() => navigate(`/meetings/${m.id}`)}
                  >
                    <td>
                      <Link to={`/meetings/${m.id}`} onClick={(e) => e.stopPropagation()}>
                        <strong>{m.title}</strong>
                      </Link>
                      <div className="muted small mono">
                        {m.code}{m.series_id ? ' · Series' : ''}
                      </div>
                    </td>
                    <td>{MEETING_KIND_LABELS[m.kind] || m.kind}</td>
                    <td>{formatDateTime(m.starts_at)}</td>
                    <td>{personName(m.chair)}</td>
                    <td>{m.attendee_count}</td>
                    <td>{m.open_action_item_count} / {m.action_item_count}</td>
                    <td>
                      <StatusBadge status={m.status} label={MEETING_STATUS_LABELS[m.status] || m.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...paging.pagerProps(meetingsQuery.data)} refreshing={meetingsQuery.refreshing} />
        </>
      ) : (
        <>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Action item</th>
                  <th>Meeting</th>
                  <th>Due</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Task</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="center-note">No action items assigned to you.</td>
                  </tr>
                )}
                {rows.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.description}</strong>
                      {item.closure_note && <div className="muted small">{item.closure_note}</div>}
                    </td>
                    <td>
                      <Link to={`/meetings/${item.meeting_id}?tab=decisions`}>
                        {item.meeting_code} · {item.meeting_title}
                      </Link>
                      <div className="muted small">{formatDateTime(item.meeting_starts_at)}</div>
                    </td>
                    <td>{formatDate(item.due_on)}</td>
                    <td><StatusBadge status={item.priority} label={ACTION_PRIORITY_LABELS[item.priority] || item.priority} /></td>
                    <td><StatusBadge status={item.status} label={ACTION_STATUS_LABELS[item.status] || item.status} /></td>
                    <td>
                      {item.delivery_task_id ? (
                        <RecordLink kind="task" id={item.delivery_task_id}>Open task</RecordLink>
                      ) : (
                        <span className="muted small">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...paging.pagerProps(actionsQuery.data)} refreshing={actionsQuery.refreshing} />
        </>
      )}

      {isScheduleOpen && (
        <ScheduleMeetingDialog
          orgId={orgId}
          onClose={() => {
            setScheduleOpen(false)
            if (params.get('new') === '1') {
              setParams(tab === 'upcoming' ? {} : { tab }, { replace: true })
            }
          }}
          onSaved={(created) => {
            setScheduleOpen(false)
            if (params.get('new') === '1') {
              setParams(tab === 'upcoming' ? {} : { tab }, { replace: true })
            }
            invalidate(['meetings', orgId])
            navigate(`/meetings/${created.id}`)
          }}
        />
      )}
    </div>
  )
}
