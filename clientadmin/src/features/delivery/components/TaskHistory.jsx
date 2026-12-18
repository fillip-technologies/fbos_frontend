import { tasksApi } from '@/features/delivery/api.js'
import { TASK_STATUS_LABELS, formatDateTime } from '@/features/delivery/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { editFieldLabel, editValueText } from '@/features/delivery/taskEdits.js'
import { latestSendBack, wantsReviewFeedback } from '@/features/delivery/reviewFeedback.js'

// Prominent send-back / rework note banner placed next to TaskFlow so the assignee immediately
// sees what the reviewer asked to fix, whether the task uses review actions or a workflow.
export function ReviewFeedback({ orgId, task, names }) {
  const show = Boolean(orgId) && wantsReviewFeedback(task)
  const reviews = useQuery(
    ['task', orgId, task.id, 'reviews'],
    ({ signal }) => tasksApi.reviews(orgId, task.id, { signal }),
    { enabled: show }
  )
  const history = useQuery(
    ['task', orgId, task.id, 'history'],
    ({ signal }) => tasksApi.history(orgId, task.id, { signal }),
    { enabled: show }
  )
  if (!show) return null

  const sentBack = latestSendBack(task, reviews.data, history.data)
  const latestReview = sentBack?.kind === 'review' ? sentBack.review : null
  const latestHistory = sentBack?.kind === 'history' ? sentBack.entry : null

  if (latestReview) {
    return (
      <div className="alert warn" role="status">
        <strong>
          Sent back for rework (round {latestReview.round})
          {latestReview.reviewer && ` by ${names.personName(latestReview.reviewer)}`}:
        </strong>{' '}
        {latestReview.feedback ? `“${latestReview.feedback}”` : 'Check the review details below.'}{' '}
        <span className="muted small">· {formatDateTime(latestReview.reviewed_at)}</span>
      </div>
    )
  }

  if (latestHistory) {
    return (
      <div className="alert warn" role="status">
        <strong>
          Sent back (round {task.review_round || 1})
          {latestHistory.by && ` by ${names.personName(latestHistory.by)}`}:
        </strong>{' '}
        {latestHistory.reason || 'Moved back for changes.'}{' '}
        <span className="muted small">· {formatDateTime(latestHistory.at)}</span>
      </div>
    )
  }

  return null
}

// Who worked on the task and until when, every review round and every status change (who, when, why).
export default function TaskHistory({ orgId, task, names }) {
  const enabled = Boolean(orgId)
  const history = useQuery(['task', orgId, task.id, 'history'], ({ signal }) => tasksApi.history(orgId, task.id, { signal }), { enabled })
  const reviews = useQuery(['task', orgId, task.id, 'reviews'], ({ signal }) => tasksApi.reviews(orgId, task.id, { signal }), { enabled })
  const assignments = useQuery(
    ['task', orgId, task.id, 'assignments'],
    ({ signal }) => tasksApi.assignments(orgId, task.id, { signal }),
    { enabled }
  )
  const edits = useQuery(['task', orgId, task.id, 'edits'], ({ signal }) => tasksApi.edits(orgId, task.id, { signal }), { enabled })
  const label = (status) => (status ? TASK_STATUS_LABELS[status] || status : 'Created')

  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 17 }}>History</h2>
      <ErrorBanner error={history.error || reviews.error || assignments.error || edits.error} onRetry={history.reload} />
      {(assignments.data ?? []).length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div className="detail-label">Worked on by</div>
          {assignments.data.map((a, index) => (
            <div key={`${a.assigned_at}-${index}`} className="small" style={{ padding: '2px 0' }}>
              <strong>{names.personName(a.user)}</strong> {a.role === 'reviewer' ? '(reviewer)' : ''}{' '}
              <span className="muted">
                {formatDateTime(a.assigned_at)} → {a.ended_at ? formatDateTime(a.ended_at) : 'now'}
                {a.end_reason && ` · ${a.end_reason}`}
              </span>
            </div>
          ))}
        </div>
      )}
      {(reviews.data ?? []).map((r) => (
        <div key={r.id} className="small" style={{ padding: '4px 0' }}>
          <strong>Review round {r.round}:</strong> {r.result === 'pass' ? 'approved' : 'sent back'} by {names.personName(r.reviewer)}
          {r.rating && ` · rated ${r.rating}/5`} <span className="muted">{formatDateTime(r.reviewed_at)}</span>
          {r.feedback && <div className="muted">“{r.feedback}”</div>}
        </div>
      ))}
      {(edits.data ?? []).map((e) => (
        <div key={e.id} className="small" style={{ padding: '4px 0' }}>
          <strong>Details edited</strong>
          {e.by && ` by ${names.personName(e.by)}`} <span className="muted">{formatDateTime(e.at)}</span>
          {e.changes.map((c) => (
            <div key={c.field} className="muted">
              {editFieldLabel(c.field)}: {editValueText(c.field, c.from, formatDateTime)} → {editValueText(c.field, c.to, formatDateTime)}
            </div>
          ))}
        </div>
      ))}
      {(history.data ?? []).map((h, index) => (
        <div key={`${h.at}-${index}`} className="small" style={{ padding: '4px 0' }}>
          {h.from_status ? `${label(h.from_status)} → ` : ''}<strong>{label(h.to_status)}</strong>
          {h.by && ` by ${names.personName(h.by)}`} <span className="muted">{formatDateTime(h.at)}</span>
          {h.reason && <div className="muted">{h.reason}</div>}
        </div>
      ))}
    </div>
  )
}
