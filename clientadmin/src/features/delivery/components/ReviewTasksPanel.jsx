import { Link } from 'react-router-dom'
import { tasksApi } from '@/features/delivery/api.js'
import { REVIEW_SUBJECT, isReviewTask, reviewOutcomeText } from '@/features/delivery/reviewTasks.js'
import { TASK_STATUS_LABELS, formatDay } from '@/features/delivery/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

// The review tasks of a task (one per round of review): who checks it, and how each round went.
// Shown on the task it checks; nothing when it never went for review, or when the viewer may not
// see its review tasks.
export default function ReviewTasksPanel({ orgId, task, names }) {
  const { data, error, reload } = useQuery(
    ['tasks', orgId, { reviewsOf: task.id }],
    ({ signal }) => tasksApi.list(orgId, { subject_type: REVIEW_SUBJECT, subject_id: task.id, limit: 50 }, { signal }),
    { enabled: Boolean(orgId) && !isReviewTask(task) }
  )
  if (error) return <ErrorBanner error={error} onRetry={reload} />
  const reviews = (data?.data ?? [])
    .filter(isReviewTask)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
  if (reviews.length === 0) return null

  return (
    <div className="panel">
      <h3 style={{ marginTop: 0 }}>Reviews</h3>
      <table className="table">
        <thead>
          <tr><th>Review task</th><th>Checked by</th><th>Status</th><th>How it went</th><th>When</th></tr>
        </thead>
        <tbody>
          {reviews.map((r) => (
            <tr key={r.id}>
              <td><Link to={`/tasks/${r.id}`} className="mono">{r.code}</Link></td>
              <td>{r.assignee ? names.personName(r.assignee) : <span className="muted">Nobody yet</span>}</td>
              <td><StatusBadge status={r.status} label={TASK_STATUS_LABELS[r.status]} /></td>
              <td>{reviewOutcomeText(r) || <span className="muted">Waiting</span>}</td>
              <td>{r.completed_at ? formatDay(r.completed_at) : r.due_at ? `due ${formatDay(r.due_at)}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
