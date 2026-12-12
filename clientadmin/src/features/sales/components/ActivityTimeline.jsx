import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { activitiesApi } from '@/features/sales/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import ActivityTaskChoice, { taskChoiceBody, taskChoiceDefaults } from '@/features/sales/components/ActivityTaskChoice.jsx'
import MeetingPicker from '@/features/management/components/MeetingPicker.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { formatDate } from '@/shared/utils/format.js'
import {
  ACTIVITY_TYPES,
  SUBJECTS,
  TASK_SUBJECTS,
  applyPickedMeeting,
  formatDateTime,
  historyOriginTag,
  nowLocalInput,
} from '@/features/sales/utils.js'

// Revenue keeps activity times in UTC without saying so: read them as UTC, not local time.
const asUtc = (iso) => (iso && !/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? `${iso}Z` : iso)

const EMPTY = (canRecord) => ({
  activity_type: 'call', occurred_at: nowLocalInput(), meeting_id: '', summary: '', outcome: '', next_action: '', follow_up_on: '',
  ...taskChoiceDefaults(canRecord),
})

// Calls, meetings, emails, WhatsApp messages, site visits and notes logged on a customer, lead,
// opportunity or contract; when `historyOf` is set, reads the unified sales chain history instead.
export default function ActivityTimeline({ orgId, subjectType, subjectId, historyOf = null, clientId = null, recordName = '' }) {
  const { user: me } = useAuth()
  const canLog = hasAccess(me, ACCESS.logActivities)
  const canSeeMeetings = hasAccess(me, ACCESS.meetings)
  const hasTasks = Boolean(TASK_SUBJECTS[subjectType])
  const meetingRelatedType = TASK_SUBJECTS[subjectType] || null
  const effectiveClientId = clientId || (subjectType === SUBJECTS.client ? subjectId : null)
  const canRecord = hasTasks && hasAccess(me, ACCESS.createTasks)
  const canSeeTasks = hasTasks && hasAccess(me, ACCESS.tasks)
  const [activities, setActivities] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const fieldErrors = getFieldErrors(error)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const hClientId = historyOf?.client_id || ''
  const hLeadId = historyOf?.lead_id || ''
  const hOppId = historyOf?.opportunity_id || ''
  const hContractId = historyOf?.contract_id || ''
  const hasHistory = Boolean(hClientId || hLeadId || hOppId || hContractId)

  const fetchPage = useCallback((cursor, signal) => {
    if (hasHistory) {
      const target = {
        ...(hClientId ? { client_id: hClientId } : {}),
        ...(hLeadId ? { lead_id: hLeadId } : {}),
        ...(hOppId ? { opportunity_id: hOppId } : {}),
        ...(hContractId ? { contract_id: hContractId } : {}),
      }
      return activitiesApi.history(orgId, { ...target, ...(cursor ? { cursor } : {}) }, { signal })
    }
    return activitiesApi.list(orgId, subjectType, subjectId, cursor ? { cursor } : {}, { signal })
  }, [orgId, subjectType, subjectId, hasHistory, hClientId, hLeadId, hOppId, hContractId])

  const load = useCallback((signal) => {
    setError(null)
    setLoading(true)
    fetchPage(null, signal)
      .then((res) => {
        setActivities(res.data)
        setNextCursor(res.page?.has_more ? res.page.next_cursor : null)
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setError(err)
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false)
      })
  }, [fetchPage])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  async function loadMore() {
    if (!nextCursor || loadingMore) return
    setError(null)
    setLoadingMore(true)
    try {
      const res = await fetchPage(nextCursor)
      setActivities((prev) => [...prev, ...res.data])
      setNextCursor(res.page?.has_more ? res.page.next_cursor : null)
    } catch (err) {
      setError(err)
    } finally {
      setLoadingMore(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const body = {
        subject: { type: subjectType, id: subjectId },
        activity_type: form.activity_type,
        occurred_at: new Date(form.occurred_at).toISOString(),
        summary: form.summary.trim(),
      }
      if (form.activity_type === 'meeting' && form.meeting_id) body.meeting_id = form.meeting_id
      if (form.outcome.trim()) body.outcome = form.outcome.trim()
      if (form.follow_up_on) {
        body.follow_up = {
          title: form.next_action.trim() || `Follow up: ${ACTIVITY_TYPES[form.activity_type] || 'activity'}`,
          due_at: new Date(`${form.follow_up_on}T12:00:00Z`).toISOString(),
        }
      }
      body.task = hasTasks ? taskChoiceBody(form, canRecord, Boolean(form.follow_up_on)) : { mode: 'none', follow_up: false }
      const logged = await activitiesApi.create(orgId, body)
      if (logged.task || logged.follow_up_task) {
        invalidate(['record-tasks', orgId])
        invalidate(['tasks', orgId])
      }
      setForm(null)
      load()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="panel">
      <div className="section-head">
        <h2 style={{ fontSize: 17 }}>Activity</h2>
        {canLog && !form && (
          <button type="button" className="btn secondary small-btn" onClick={() => setForm(EMPTY(canRecord))}>+ Log activity</button>
        )}
      </div>
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} onRetry={() => load()} />}

      {form && (
        <form className="inline-panel" onSubmit={handleSubmit} style={{ marginTop: 0, marginBottom: 14 }}>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="act-type">Type</label>
              <select
                id="act-type"
                value={form.activity_type}
                onChange={(e) => {
                  const nextType = e.target.value
                  setForm((f) => ({
                    ...f,
                    activity_type: nextType,
                    ...(nextType !== 'meeting' ? { meeting_id: '' } : {}),
                  }))
                }}
              >
                {Object.entries(ACTIVITY_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="act-when">When</label>
              <input
                id="act-when"
                type="datetime-local"
                required
                value={form.occurred_at}
                onChange={(e) => set('occurred_at', e.target.value)}
              />
            </div>
          </div>
          {form.activity_type === 'meeting' && canSeeMeetings && meetingRelatedType && (
            <MeetingPicker
              orgId={orgId}
              relatedType={meetingRelatedType}
              relatedId={subjectId}
              clientId={effectiveClientId}
              defaultTitle={recordName ? `${recordName} meeting` : ''}
              recordLabel={recordName}
              value={form.meeting_id}
              onChange={(picked) => setForm((f) => applyPickedMeeting(f, picked))}
            />
          )}
          <div className="field">
            <label htmlFor="act-summary">What happened *</label>
            <textarea id="act-summary" required rows={2} value={form.summary} onChange={(e) => set('summary', e.target.value)} />
            {fieldErrors.summary && <div className="field-error">{fieldErrors.summary}</div>}
          </div>
          <div className="field">
            <label htmlFor="act-outcome">Outcome</label>
            <input id="act-outcome" value={form.outcome} onChange={(e) => set('outcome', e.target.value)} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="act-next">Next action</label>
              <input id="act-next" maxLength={255} value={form.next_action} onChange={(e) => set('next_action', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="act-follow-up">Follow up on</label>
              <input id="act-follow-up" type="date" value={form.follow_up_on} onChange={(e) => set('follow_up_on', e.target.value)} />
            </div>
          </div>
          {hasTasks && (
            <ActivityTaskChoice
              orgId={orgId}
              subjectType={subjectType}
              subjectId={subjectId}
              canRecord={canRecord}
              canSeeTasks={canSeeTasks}
              form={form}
              set={set}
              setForm={setForm}
              followUp={form.follow_up_on ? `for ${formatDate(form.follow_up_on)}${form.next_action.trim() ? `: “${form.next_action.trim()}”` : ''}` : null}
            />
          )}
          <div className="row-actions">
            <button className="btn" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Log'}</button>
            <button type="button" className="btn secondary" onClick={() => setForm(null)} disabled={saving}>Cancel</button>
          </div>
        </form>
      )}

      {loading ? (
        <PanelSkeleton lines={3} />
      ) : activities.length === 0 ? (
        <p className="muted small" style={{ margin: 0 }}>Nothing logged yet.</p>
      ) : (
        <>
          <table>
            <tbody>
              {activities.map((a) => {
                const origin = historyOriginTag(a.on, subjectType, subjectId)
                return (
                  <tr key={a.id} style={{ cursor: 'default' }}>
                    <td style={{ whiteSpace: 'nowrap', width: 1 }}>
                      <span className="chip subtle">{ACTIVITY_TYPES[a.activity_type] || a.activity_type}</span>
                    </td>
                    <td>
                      {origin && (
                        <div className="small" style={{ marginBottom: 4 }}>
                          {origin.to ? (
                            <Link to={origin.to} className="chip subtle" style={{ textDecoration: 'none' }}>
                              {origin.text}
                            </Link>
                          ) : (
                            <span className="chip subtle">{origin.text}</span>
                          )}
                        </div>
                      )}
                      <div style={{ whiteSpace: 'pre-line' }}>{a.summary}</div>
                      {a.outcome && <div className="muted small">Outcome: {a.outcome}</div>}
                      {a.requirements && <div className="small" style={{ whiteSpace: 'pre-line' }}>Requirements: {a.requirements}</div>}
                      {a.expectations && <div className="small" style={{ whiteSpace: 'pre-line' }}>Interests and expectations: {a.expectations}</div>}
                      {(a.next_action || a.follow_up_on) && (
                        <div className="muted small">
                          Next: {[a.next_action, a.follow_up_on && `by ${formatDate(a.follow_up_on)}`].filter(Boolean).join(' ')}
                        </div>
                      )}
                      {a.meeting_id && canSeeMeetings && (
                        <div className="small"><Link to={`/meetings/${a.meeting_id}`}>Open meeting</Link></div>
                      )}
                      {a.source?.type === 'task.task' && (
                        <div className="small"><Link to={`/tasks/${a.source.id}`}>Its task</Link></div>
                      )}
                    </td>
                    <td className="muted small" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(asUtc(a.occurred_at))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {nextCursor && (
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn secondary small-btn" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Loading…' : 'Show older'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
