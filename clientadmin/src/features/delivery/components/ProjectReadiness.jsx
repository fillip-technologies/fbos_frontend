import { Link } from 'react-router-dom'
import { projectsApi, setupApi, tasksApi } from '@/features/delivery/api.js'
import { readiness, usableTemplates } from '@/features/delivery/readiness.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'

const MARK = { done: ['✓', 'var(--green-fg)'], missing: ['!', 'var(--danger)'], later: ['○', 'var(--muted)'], skipped: ['–', 'var(--muted)'] }

// What this project has and what it is missing, in the order of the flow, with the one thing to do
// next. Someone who may not do it is told who to ask. Shown while the project is running.
// `onlyWhenMissing`: say nothing once every step is done (the plan view keeps its space for the work).
export default function ProjectReadiness({ orgId, project, names, onlyWhenMissing = false }) {
  const { user: me } = useAuth()
  const running = !['completed', 'closed', 'cancelled'].includes(project.status)
  const enabled = Boolean(orgId) && running && hasAccess(me, ACCESS.tasks)
  const plan = useQuery(['project-plan', orgId, project.id], ({ signal }) => projectsApi.plan(orgId, project.id, { signal }), { enabled })
  const templates = useQuery(['project-templates', orgId], ({ signal }) => setupApi.templates(orgId, { signal }), { enabled })
  const tasks = useQuery(['tasks', orgId, { readiness: project.id }], ({ signal }) => tasksApi.allFor(orgId, { work_unit_id: project.id }, { signal }), { enabled })

  // Nothing is claimed to be missing until everything has been read.
  if (!enabled || !plan.data || !templates.data || !tasks.data) return null

  const team = names.unitName(project.owning_unit)
  const steps = readiness({
    installed: Boolean(project.plan_installed_at || plan.data.installed || plan.data.milestones?.length),
    templates: usableTemplates(templates.data, project.type?.code, project.owning_unit?.id),
    tasks: tasks.data,
  })
  const next = steps.find((s) => s.state === 'missing')
  if (onlyWhenMissing && !next) return null

  const action = (step) => {
    if (step.action === 'makeTemplate') {
      return hasAccess(me, ACCESS.projectTemplates)
        ? <Link className="btn small-btn" to="/project-templates">Make a template</Link>
        : <span className="muted small">Ask your administrator to make one.</span>
    }
    if (step.action === 'choose') {
      return hasAccess(me, ACCESS.setUpProjects)
        ? <Link className="btn small-btn" to={`/projects/${project.id}/setup`}>Choose a template</Link>
        : <span className="muted small">Ask the head of {team}.</span>
    }
    if (step.action === 'fixTemplate' && hasAccess(me, ACCESS.projectTemplates)) {
      return <Link className="small" to="/project-templates">Add checklists in the template, for next time</Link>
    }
    return null
  }

  return (
    <div className="panel" style={{ marginBottom: 14 }}>
      <div className="section-head">
        <h2 style={{ margin: 0, fontSize: 16 }}>{next ? `Next: ${next.label.toLowerCase()}` : 'This project is ready'}</h2>
        <span className="muted small">{steps.filter((s) => s.state === 'done').length} of {steps.filter((s) => s.state !== 'skipped').length} ready</span>
      </div>
      <ol style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
        {steps.map((s) => (
          <li key={s.key} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '6px 0', borderTop: '1px solid var(--line)' }}>
            <strong aria-hidden="true" style={{ width: 16, color: MARK[s.state][1] }}>{MARK[s.state][0]}</strong>
            <strong style={{ width: 130, fontSize: 13.5 }}>{s.label}</strong>
            <span className="small" style={{ flex: 1, minWidth: 220 }}>
              {s.text}
              {s.tasks?.slice(0, 3).map((t) => <Link key={t.id} to={`/tasks/${t.id}`} style={{ marginLeft: 8 }}>{t.title}</Link>)}
              {s.tasks?.length > 3 && <span className="muted"> and {s.tasks.length - 3} more</span>}
            </span>
            {action(s)}
          </li>
        ))}
      </ol>
    </div>
  )
}
