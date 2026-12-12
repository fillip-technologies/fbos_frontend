import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { meetingsApi } from '@/features/management/api.js'
import ScheduleMeetingDialog from '@/features/management/components/ScheduleMeetingDialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import { formatDateTime } from '@/shared/utils/format.js'

// Pick (or schedule and immediately pick) a meeting linked to a customer, lead, opportunity, or contract.
// Exported for sales' ActivityTimeline alongside MeetingsPanel; imports only auth, shared, and management.
export default function MeetingPicker({
  orgId,
  relatedType,
  relatedId,
  clientId = null,
  defaultTitle = '',
  recordLabel = '',
  value = '',
  onChange,
}) {
  const { user: me } = useAuth()
  const canRead = hasAccess(me, ACCESS.meetings)
  const canWrite = hasAccess(me, ACCESS.meetingsWrite)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [createdMeeting, setCreatedMeeting] = useState(null)

  const query = useQuery(
    ['meetings', orgId, 'record', relatedType, relatedId],
    ({ signal }) => meetingsApi.list(orgId, { related_type: relatedType, related_id: relatedId, limit: 25 }, { signal }),
    { enabled: Boolean(orgId && relatedType && relatedId && canRead) },
  )

  if (!canRead || !relatedType || !relatedId) return null

  const fetched = query.data?.data ?? []
  const options = createdMeeting && !fetched.some((m) => m.id === createdMeeting.id)
    ? [createdMeeting, ...fetched]
    : fetched

  return (
    <div className="field">
      <label htmlFor="act-meeting">Link a meeting</label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <select
          id="act-meeting"
          style={{ flex: 1 }}
          value={value || ''}
          disabled={query.loading}
          onChange={(e) => {
            const picked = options.find((m) => m.id === e.target.value) || null
            onChange(picked)
          }}
        >
          <option value="">{query.loading ? 'Loading meetings…' : '— None —'}</option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title} ({formatDateTime(m.starts_at)})
            </option>
          ))}
        </select>
        {canWrite && (
          <button type="button" className="btn secondary small-btn" onClick={() => setScheduleOpen(true)}>
            + New meeting
          </button>
        )}
      </div>
      {query.error && <ErrorBanner error={query.error} onRetry={query.reload} />}

      {scheduleOpen && createPortal(
        <ScheduleMeetingDialog
          orgId={orgId}
          defaults={{
            related_type: relatedType,
            related_id: relatedId,
            related_label: recordLabel,
            client_id: clientId || '',
            kind: 'client',
            title: defaultTitle,
          }}
          onClose={() => setScheduleOpen(false)}
          onSaved={(saved) => {
            setScheduleOpen(false)
            setCreatedMeeting(saved)
            invalidate(['meetings', orgId])
            onChange(saved)
          }}
        />,
        document.body,
      )}
    </div>
  )
}
