import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { DOCUMENT_SUBJECTS } from '@/features/documents/api.js'
import DocumentPanel from '@/features/documents/components/DocumentPanel.jsx'
import { meetingsApi } from '@/features/management/api.js'
import MeetingAgendaTab from '@/features/management/components/MeetingAgendaTab.jsx'
import MeetingAttendanceTab from '@/features/management/components/MeetingAttendanceTab.jsx'
import MeetingDecisionsActionsTab from '@/features/management/components/MeetingDecisionsActionsTab.jsx'
import MeetingMinutesTab from '@/features/management/components/MeetingMinutesTab.jsx'
import MeetingProceedingsTab from '@/features/management/components/MeetingProceedingsTab.jsx'
import ScheduleMeetingDialog from '@/features/management/components/ScheduleMeetingDialog.jsx'
import {
  MEETING_KIND_LABELS,
  MEETING_STATUS_LABELS,
  RELATED_TYPE_LABELS,
  personName,
  relatedRecordPath,
} from '@/features/management/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

const TABS = [
  ['agenda', 'Agenda'],
  ['attendance', 'Attendance'],
  ['proceedings', 'Proceedings'],
  ['decisions', 'Decisions & actions'],
  ['minutes', 'Minutes'],
  ['files', 'Files'],
]

export default function MeetingDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const canDocs = hasAccess(me, ACCESS.documents)
  const canUploadDocs = hasAccess(me, ACCESS.uploadDocuments)
  const canWrite = hasAccess(me, ACCESS.meetingsWrite)
  const canManage = hasAccess(me, ACCESS.manageMeetings)

  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'agenda'

  const query = useQuery(
    ['meeting', orgId, id],
    ({ signal }) => meetingsApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const meeting = query.data

  const [editOpen, setEditOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const syncMeeting = (updated) => {
    if (updated) query.setData(updated)
    else query.reload()
    invalidate(['meetings', orgId])
  }

  async function handleCancel(e) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.cancel(orgId, meeting.id, { reason: cancelReason.trim() || null })
      setCancelOpen(false)
      setCancelReason('')
      syncMeeting(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function handleNextInSeries() {
    if (!meeting?.series_id) return
    setError(null)
    setBusy(true)
    try {
      const next = await meetingsApi.nextSeriesMeeting(orgId, meeting.series_id, {})
      invalidate(['meetings', orgId])
      navigate(`/meetings/${next.id}`)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (query.loading && !meeting) return <DetailSkeleton />
  if (!meeting) {
    return (
      <div>
        <ErrorBanner error={query.error} onRetry={query.reload} />
        <Link className="btn secondary" to="/meetings">← Meetings</Link>
      </div>
    )
  }

  const canCancel =
    meeting.status === 'scheduled' &&
    (canManage || (canWrite && me?.id === meeting.organizer?.id))
  const relPath = relatedRecordPath(meeting.related_type, meeting.related_id)
  const visibleTabs = canDocs ? TABS : TABS.filter(([k]) => k !== 'files')

  return (
    <div>
      <p className="small"><Link to="/meetings">← Meetings</Link></p>
      <div className="page-head">
        <div>
          <h1>
            {meeting.title}{' '}
            <StatusBadge status={meeting.status} label={MEETING_STATUS_LABELS[meeting.status] || meeting.status} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className="mono">{meeting.code}</span>
            {' · '}
            {MEETING_KIND_LABELS[meeting.kind] || meeting.kind}
            {' · '}
            {formatDateTime(meeting.starts_at)} – {formatDateTime(meeting.ends_at)}
            {meeting.series_id && ' · Recurring series'}
          </p>
        </div>
        <div className="row-actions">
          {meeting.series_id && canWrite && (
            <button type="button" className="btn secondary" disabled={busy} onClick={handleNextInSeries}>
              Schedule next meeting
            </button>
          )}
          {meeting.can_edit && (
            <button type="button" className="btn secondary" onClick={() => setEditOpen(true)}>
              Edit details
            </button>
          )}
          {canCancel && (
            <MoreMenu>
              <button
                type="button"
                className="danger"
                onClick={() => { setError(null); setCancelOpen(true) }}
              >
                Cancel meeting
              </button>
            </MoreMenu>
          )}
        </div>
      </div>

      <ErrorBanner error={error} />

      {meeting.status === 'cancelled' && (
        <div className="alert error" style={{ marginBottom: 16 }}>
          This meeting was cancelled.{meeting.cancel_reason ? ` Reason: ${meeting.cancel_reason}` : ''}
        </div>
      )}

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="details-grid">
          <div>
            <div className="detail-label">Chair</div>
            <div className="detail-value">{personName(meeting.chair)}</div>
          </div>
          <div>
            <div className="detail-label">Minute-taker</div>
            <div className="detail-value">{meeting.minute_taker ? personName(meeting.minute_taker) : <span className="muted">—</span>}</div>
          </div>
          <div>
            <div className="detail-label">Organizer</div>
            <div className="detail-value">{personName(meeting.organizer)}</div>
          </div>
          <div>
            <div className="detail-label">Location / link</div>
            <div className="detail-value">
              {meeting.location || <span className="muted">—</span>}
              {meeting.meeting_link && (
                <div>
                  <a href={meeting.meeting_link} target="_blank" rel="noreferrer">Open meeting link</a>
                </div>
              )}
            </div>
          </div>
          {meeting.related_type && (
            <div>
              <div className="detail-label">{RELATED_TYPE_LABELS[meeting.related_type] || meeting.related_type}</div>
              <div className="detail-value">
                {relPath ? (
                  <Link to={relPath}>
                    {meeting.related_type === 'management.committee' ? 'Open committee' : 'Open linked record'}
                  </Link>
                ) : (
                  <span className="mono small">{meeting.related_id}</span>
                )}
              </div>
            </div>
          )}
          {meeting.purpose && (
            <div style={{ gridColumn: '1 / -1' }}>
              <div className="detail-label">Purpose</div>
              <div className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>{meeting.purpose}</div>
            </div>
          )}
        </div>
      </div>

      <div className="version-tabs" role="tablist">
        {visibleTabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`version-tab${tab === key ? ' active' : ''}`}
            onClick={() => setParams(key === 'agenda' ? {} : { tab: key }, { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'agenda' && <MeetingAgendaTab orgId={orgId} meeting={meeting} onUpdated={syncMeeting} />}
      {tab === 'attendance' && <MeetingAttendanceTab orgId={orgId} meeting={meeting} onUpdated={syncMeeting} />}
      {tab === 'proceedings' && <MeetingProceedingsTab orgId={orgId} meeting={meeting} onUpdated={syncMeeting} />}
      {tab === 'decisions' && <MeetingDecisionsActionsTab orgId={orgId} meeting={meeting} onReload={syncMeeting} />}
      {tab === 'minutes' && <MeetingMinutesTab orgId={orgId} meeting={meeting} onUpdated={syncMeeting} />}
      {tab === 'files' && canDocs && (
        <DocumentPanel
          orgId={orgId}
          subjectType={DOCUMENT_SUBJECTS.meeting}
          subjectId={meeting.id}
          canAttach={Boolean(meeting.can_edit && canUploadDocs)}
          title="Meeting attachments & approved minutes"
          defaultCategory="report"
        />
      )}

      {editOpen && (
        <ScheduleMeetingDialog
          orgId={orgId}
          initialMeeting={meeting}
          onClose={() => setEditOpen(false)}
          onSaved={(updated) => {
            setEditOpen(false)
            syncMeeting(updated)
          }}
        />
      )}

      {cancelOpen && (
        <Dialog title="Cancel meeting" onClose={() => setCancelOpen(false)}>
          <form onSubmit={handleCancel}>
            <ErrorBanner error={error} />
            <div className="field">
              <label htmlFor="c-reason">Reason</label>
              <textarea
                id="c-reason"
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Optional cancellation reason shown to attendees"
              />
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn secondary" onClick={() => setCancelOpen(false)}>Keep meeting</button>
              <button type="submit" className="btn danger" disabled={busy} aria-busy={busy}>
                {busy ? 'Cancelling…' : 'Cancel meeting'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
