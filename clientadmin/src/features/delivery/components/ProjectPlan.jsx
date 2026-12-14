import { useState } from 'react'
import { Link } from 'react-router-dom'
import { projectsApi } from '@/features/delivery/api.js'
import ProjectReadiness from '@/features/delivery/components/ProjectReadiness.jsx'
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

// The project's plan in one place: its milestones with their progress, and the chosen
// milestone's stages in order, each with its tasks and how many are done. A task's progress is
// its own status; "Move to stage" only puts a task that sits in the wrong stage where it belongs.
export default function ProjectPlan({ orgId, project, names }) {
  const { user: me } = useAuth()
  const plan = useQuery(['project-plan', orgId, project.id], ({ signal }) => projectsApi.plan(orgId, project.id, { signal }), {
    enabled: Boolean(orgId),
  })
  const [openId, setOpenId] = useState(null)
  const [moveError, setMoveError] = useState(null)

  if (plan.loading) return <PanelSkeleton />
  if (!plan.data) return <ErrorBanner error={plan.error} onRetry={plan.reload} />
  const { milestones, installed, can_edit: canEdit } = plan.data
  const canSetUp = hasAccess(me, ACCESS.setUpProjects) && !project.plan_installed_at

  // What the project is missing.
  const flow = <ProjectReadiness orgId={orgId} project={project} names={names} />

  if (milestones.length === 0) {
    return (
      <>
      {flow}
      <div className="panel center-note">
        <p style={{ marginTop: 0 }}>
          {project.needs_setup ? 'This project is waiting for its team head to set it up from a template.' : 'This project has no plan yet.'}
        </p>
        {canSetUp && <Link className="btn" to={`/projects/${project.id}/setup`}>Set it up from a template</Link>}
      </div>
      </>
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
      {flow}
      <p className="muted small" style={{ margin: '0 0 10px' }}>
        {installed
          ? `Set up from “${installed.name}” (version ${installed.version_no})${installed.installed_by ? ` by ${names.personName(installed.installed_by)}` : ''}${installed.installed_at ? ` on ${formatDate(installed.installed_at)}` : ''}. `
          : ''}
        {done} of {total} tasks done.
      </p>

      <div className="plan-milestones" role="tablist" aria-label={milestones.every((m) => m.ongoing) ? 'Workstreams' : 'Milestones'}>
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
              {m.ongoing || !m.planned_date
                ? 'Ongoing · month by month'
                : `${m.planned_start ? `${formatDate(m.planned_start)} – ` : 'Due '}${formatDate(m.planned_date)}`}
            </span>
            <span className="progress" aria-label={`${m.tasks_done} of ${m.tasks_total} tasks done`}>
              <span style={{ width: `${m.tasks_total ? Math.round((m.tasks_done / m.tasks_total) * 100) : 0}%` }} />
            </span>
            <span className="muted small">{m.tasks_done}/{m.tasks_total} done{m.is_billing_milestone ? ' · billing' : ''}</span>
          </button>
        ))}
      </div>

      {open.ongoing && open.tasks_total === 0 && (
        <p className="muted small" style={{ marginTop: 10 }}>
          No one-time cards yet — repeating monthly deliverables appear under <Link to="?tab=months">Months</Link>.
        </p>
      )}

      <ErrorBanner error={moveError} />
      <div className="plan-stages" style={{ marginTop: 14 }}>
        {open.columns.map((column, stageIndex) => {
          const stageDone = column.tasks.filter((t) => t.status === 'done').length
          const stageTotal = column.tasks.length
          return (
            <section key={column.id} className="plan-stage" aria-label={`Stage ${stageIndex + 1}: ${column.name}`}>
              <div className="plan-stage-head">
                <span className="plan-stage-no">Stage {stageIndex + 1}</span>
                <strong>{column.name}</strong>
                <span className="plan-stage-progress">
                  <span className="progress" aria-label={`${stageDone} of ${stageTotal} tasks done`}>
                    <span style={{ width: `${stageTotal ? Math.round((stageDone / stageTotal) * 100) : 0}%` }} />
                  </span>
                  <span className="muted small">{stageDone}/{stageTotal} done</span>
                </span>
              </div>
              {column.description && <div className="muted small">{column.description}</div>}
              <div className="plan-stage-tasks">
                {column.tasks.map((card) => (
                  <div key={card.id} className="task-card">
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
                        aria-label={`Move ${card.title} to another stage`}
                        className="plan-move"
                        value=""
                        onChange={(e) => e.target.value && place(card, e.target.value)}
                      >
                        <option value="">Move to stage…</option>
                        {open.columns.filter((c) => c.id !== column.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    )}
                  </div>
                ))}
                {stageTotal === 0 && <div className="muted small">No tasks in this stage.</div>}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
