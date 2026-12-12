import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { meetingsApi } from '@/features/management/api.js'
import ScheduleMeetingDialog from '@/features/management/components/ScheduleMeetingDialog.jsx'
import { MEETING_STATUS_LABELS, personName } from '@/features/management/utils.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

export default function MeetingsPanel({
  orgId,
  relatedType,
  relatedId,
  clientId = null,
  defaultKind = 'internal',
  defaultTitle = '',
}) {
  const { user: me } = useAuth()
  const navigate = useNavigate()
  const canRead = hasAccess(me, ACCESS.meetings)
  const canWrite = hasAccess(me, ACCESS.meetingsWrite)
  const [open, setOpen] = useState(false)

  const query = useQuery(
    ['meetings', orgId, 'record', relatedType, relatedId],
    ({ signal }) => meetingsApi.list(orgId, { related_type: relatedType, related_id: relatedId, limit: 25 }, { signal }),
    { enabled: Boolean(orgId && relatedType && relatedId && canRead) },
  )

  if (!canRead) return null
  const rows = query.data?.data ?? []
  const hasMore = Boolean(query.data?.page?.has_more)

  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Meetings ({rows.length}{hasMore ? '+' : ''})</h3>
        {canWrite && (
          <button type="button" className="btn secondary small-btn" onClick={() => setOpen(true)}>
            + Schedule meeting
          </button>
        )}
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />

      {query.loading ? (
        <PanelSkeleton panels={1} />
      ) : rows.length === 0 ? (
        <p className="muted small" style={{ margin: 0 }}>No meetings linked to this record yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Meeting</th>
                <th>When</th>
                <th>Chair</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td>
                    <Link to={`/meetings/${m.id}`}><strong>{m.title}</strong></Link>
                    <div className="muted small mono">{m.code}</div>
                  </td>
                  <td>{formatDateTime(m.starts_at)}</td>
                  <td>{personName(m.chair)}</td>
                  <td><StatusBadge status={m.status} label={MEETING_STATUS_LABELS[m.status] || m.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <ScheduleMeetingDialog
          orgId={orgId}
          defaults={{
            related_type: relatedType,
            related_id: relatedId,
            client_id: clientId || '',
            kind: defaultKind,
            title: defaultTitle,
          }}
          onClose={() => setOpen(false)}
          onSaved={(created) => {
            setOpen(false)
            invalidate(['meetings', orgId])
            navigate(`/meetings/${created.id}`)
          }}
        />
      )}
    </div>
  )
}
