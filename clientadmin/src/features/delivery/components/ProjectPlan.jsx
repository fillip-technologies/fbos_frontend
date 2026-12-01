import { useState } from 'react'
import { Link } from 'react-router-dom'
import { projectsApi } from '@/features/delivery/api.js'
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

// The project's plan in one place: its milestones with their progress, and the chosen
// milestone's board (its stages as columns, its tasks as cards). Moving a card changes its
// stage only; the task's status moves as people work it.
export default function ProjectPlan({ orgId, project, names }) {
  const { user: me } = useAuth()
  const plan = useQuery(['project-plan', orgId, project.id], ({ signal }) => projectsApi.plan(orgId, project.id, { signal }), {
    enabled: Boolean(orgId),
  })
  const [openId, setOpenId] = useState(null)
  const [dragging, setDragging] = useState(null)
  const [moveError, setMoveError] = useState(null)

  if (plan.loading) return <PanelSkeleton />
  if (!plan.data) return <ErrorBanner error={plan.error} onRetry={plan.reload} />
  const { milestones, installed, can_edit: canEdit } = plan.data
  const canSetUp = hasAccess(me, ACCESS.setUpProjects) && !project.plan_installed_at

  if (milestones.length === 0) {
    return (
      <div className="panel center-note">
        <p style={{ marginTop: 0 }}>
          {project.needs_setup ? 'This project is waiting for its team head to set it up from a template.' : 'This project has no plan yet.'}
        </p>
        {canSetUp && <Link className="btn" to={`/projects/${project.id}/setup`}>Set it up from a template</Link>}
      </div>
    )
  }

  const open = milestones.find((m) => m.id === openId) || milestones.find((m) => m.tasks_done < m.tasks_total) || milestones[0]
  const done = milestones.reduce((n, m) => n + m.tasks_done, 0)
  const total = milestones.reduce((n, m) => n + m.tasks_total, 0)

  async function place(card, columnId, beforeId) {
    setMoveError(null)
    try {
      await projectsApi.placeTask(orgId, card.id, { column_id: columnId, ...(beforeId ? { before_task_id: beforeId } : {}) })
      plan.reload()
      invalidate(['tasks', orgId])
    } catch (err) {
      setMoveError(err)
    }
  }

  return (
    <div>
      <p className="muted small" style={{ margin: '0 0 10px' }}>
        {installed
          ? `Set up from “${installed.name}” (version ${installed.version_no})${installed.installed_by ? ` by ${names.personName(installed.installed_by)}` : ''}${installed.installed_at ? ` on ${formatDate(installed.installed_at)}` : ''}. `
          : ''}
        {done} of {total} tasks done.{canEdit && ' Drag a card to another stage, or use its menu.'}
      </p>

      <div className="plan-milestones" role="tablist" aria-label="Milestones">
        {milestones.map((m) => (
          <button
            type="button"
            role="tab"
            key={m.id}
            aria-selected={m.id === open.id}
            className={`plan-milestone${m.id === open.id ? ' active' : ''}`}
            onClick={() => setOpenId(m.id)}
          >
            <span className="plan-milestone-name">{m.name}</span>
            <span className="muted small">
              {m.planned_start ? `${formatDate(m.planned_start)} – ` : 'Due '}
              {formatDate(m.planned_date)}
            </span>
            <span className="progress" aria-label={`${m.tasks_done} of ${m.tasks_total} tasks done`}>
              <span style={{ width: `${m.tasks_total ? Math.round((m.tasks_done / m.tasks_total) * 100) : 0}%` }} />
            </span>
            <span className="muted small">{m.tasks_done}/{m.tasks_total} done{m.is_billing_milestone ? ' · billing' : ''}</span>
          </button>
        ))}
      </div>

      <ErrorBanner error={moveError} />
      <div className="board plan-board" style={{ marginTop: 14 }}>
        {open.columns.map((column) => {
          const over = column.wip_limit && column.tasks.length > column.wip_limit
          return (
            <div
              key={column.id}
              className={`board-column${dragging && canEdit ? ' can-drop' : ''}`}
              onDragOver={(e) => canEdit && dragging && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                if (dragging && dragging.board_column_id !== column.id) place(dragging, column.id)
                setDragging(null)
              }}
            >
              <div className="board-column-head">
                <span>{column.name}</span>
                <span className={`count${over ? ' over' : ''}`}>
                  {column.tasks.length}{column.wip_limit ? `/${column.wip_limit}` : ''}
                </span>
              </div>
              <div className="board-cards">
                {column.tasks.map((card) => (
                  <div
                    key={card.id}
                    className={`task-card${canEdit ? ' draggable' : ''}`}
                    draggable={canEdit}
                    onDragStart={() => setDragging({ ...card, board_column_id: column.id })}
                    onDragEnd={() => setDragging(null)}
                  >
                    <div className="row-actions" style={{ justifyContent: 'space-between', gap: 6 }}>
                      <Link to={`/tasks/${card.id}`} className="task-card-title">{card.title}</Link>
                      <StatusBadge status={card.status} label={TASK_STATUS_LABELS[card.status] || card.status} />
                    </div>
                    <div className="task-card-sub">
                      <span className="mono">{card.code}</span>
                      <span>· {card.assignee ? names.personName(card.assignee) : 'Team’s queue'}</span>
                    </div>
                    <div className="task-card-sub">
                      {card.due_at && <span>Due {formatDate(card.due_at)}</span>}
                      {card.estimate_minutes ? <span>· {Math.round((card.estimate_minutes / 60) * 10) / 10}h</span> : null}
                      <span>· {TASK_PRIORITY_LABELS[card.priority]}</span>
                      {card.waiting_for > 0 && <span>· waits for {card.waiting_for}</span>}
                    </div>
                    {canEdit && open.columns.length > 1 && (
                      <select
                        aria-label={`Move ${card.title} to`}
                        className="plan-move"
                        value=""
                        onChange={(e) => e.target.value && place(card, e.target.value)}
                      >
                        <option value="">Move to…</option>
                        {open.columns.filter((c) => c.id !== column.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    )}
                  </div>
                ))}
                {column.tasks.length === 0 && <div className="board-empty muted small">Nothing here</div>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
