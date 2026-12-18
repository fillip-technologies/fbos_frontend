import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { policiesApi } from '@/features/policies/api.js'
import '@/features/policies/policies.css'
import { useQuery } from '@/shared/api/useQuery.js'

export default function TaskSopLinks({ orgId, taskTypeId, workflowDefinitionId }) {
  const { user } = useAuth()
  const canRead = hasAccess(user, ACCESS.policies)
  const enabled = Boolean(orgId && canRead && (taskTypeId || workflowDefinitionId))

  const { data } = useQuery(
    ['policies', orgId, 'task-guidance', taskTypeId || null, workflowDefinitionId || null],
    ({ signal }) =>
      policiesApi.list(
        orgId,
        {
          task_type_id: taskTypeId || undefined,
          workflow_definition_id: workflowDefinitionId || undefined,
          limit: 20,
        },
        { signal },
      ),
    { enabled },
  )

  const items = data?.data ?? []
  if (!enabled || items.length === 0) return null

  return (
    <div className="panel" aria-label="How to do this">
      <div className="section-head" style={{ marginBottom: 4 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>How to do this</h2>
        <span className="muted small">{items.length} SOP{items.length === 1 ? '' : 's'}</span>
      </div>
      <ul className="sop-guidance-list">
        {items.map((p) => (
          <li key={p.id} className="sop-guidance-item">
            <div style={{ minWidth: 0 }}>
              <Link to={`/policies/${p.id}`} style={{ fontWeight: 600 }}>
                {p.title}
              </Link>
              <div className="muted small" style={{ marginTop: 2 }}>
                <span className="mono">{p.code}</span>
                {(p.steps?.length ?? 0) > 0 ? ` · ${p.steps.length} step${p.steps.length === 1 ? '' : 's'}` : ''}
                {p.summary ? ` · ${p.summary}` : ''}
              </div>
            </div>
            <Link className="btn secondary small-btn" to={`/policies/${p.id}`}>Open SOP</Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
