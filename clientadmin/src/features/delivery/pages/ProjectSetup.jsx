import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { projectsApi, setupApi } from '@/features/delivery/api.js'
import AssigneeOptions from '@/features/delivery/components/AssigneeOptions.jsx'
import TemplateTaskRepeat from '@/features/delivery/components/TemplateTaskRepeat.jsx'
import { installBody, installProblems, installRows, repeatChanged, repeatLabel, shiftMilestone, tasksByStage } from '@/features/delivery/templatePlan.js'
import { formatDay, projectTypeName } from '@/features/delivery/utils.js'
import useAssignablePeople from '@/features/delivery/useAssignablePeople.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { TASK_PRIORITY_LABELS } from '@/features/delivery/utils.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'

// Setting a project up (the head of its team, or its manager): pick one of the team's templates,
// see every milestone and task it makes with dates from the project's start and the suggested
// people, change who does what and when, and install it. Once only: the plan is then changed on
// the project's Plan tab.
export default function ProjectSetup() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()
  const { user: me } = useAuth()
  const enabled = Boolean(orgId)
  const names = useDeliveryNames(orgId)
  const project = useQuery(['project', orgId, id], ({ signal }) => projectsApi.get(orgId, id, { signal }), { enabled })
  const templates = useQuery(['project-templates', orgId], ({ signal }) => setupApi.templates(orgId, { signal }), { enabled })
  const { people: assignable } = useAssignablePeople(orgId, project.data?.owning_unit?.id)
  const [choice, setChoice] = useState('')
  const [preview, setPreview] = useState(null)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const [repeatOpen, setRepeatOpen] = useState('') // the task key whose repeat is being changed

  if (project.loading || templates.loading) return <DetailSkeleton />
  if (!project.data) return <ErrorBanner error={project.error} onRetry={project.reload} />
  const p = project.data
  const team = p.owning_unit?.id
  const usable = (templates.data ?? []).filter(
    (t) => t.status === 'active' && t.published_version_no && t.work_unit_type_code === p.type?.code
  )
  const ours = usable.filter((t) => !t.owning_unit || t.owning_unit.id === team)
  const others = usable.filter((t) => t.owning_unit && t.owning_unit.id !== team)
  // Without the team's list, the people delivery names (or just me) are offered; delivery checks the team.
  const people = assignable ?? names.people ?? (me ? [me] : [])
  const problems = installProblems(rows)
  const repeating = rows.reduce((n, m) => n + m.tasks.filter((t) => t.include && t.repeat).length, 0)

  async function choose(code) {
    setChoice(code)
    setPreview(null)
    setRows([])
    setError(null)
    if (!code) return
    setBusy('preview')
    try {
      const made = await projectsApi.previewInstall(orgId, id, { template_code: code })
      setPreview(made)
      setRows(installRows(made))
    } catch (err) {
      setError(err)
    } finally {
      setBusy('')
    }
  }

  async function install() {
    setBusy('install')
    setError(null)
    try {
      await projectsApi.installTemplate(orgId, id, installBody(preview.template_code, preview.template_version_no, rows))
      invalidate(['project', orgId, id])
      invalidate(['project-plan', orgId, id])
      invalidate(['projects', orgId])
      invalidate(['tasks', orgId])
      navigate(`/projects/${id}?tab=plan`)
    } catch (err) {
      setError(err)
      setBusy('')
    }
  }

  const setMilestone = (key, fn) => setRows((all) => all.map((m) => (m.key === key ? fn(m) : m)))
  const setTask = (milestoneKey, taskKey, changes) =>
    setMilestone(milestoneKey, (m) => ({ ...m, tasks: m.tasks.map((t) => (t.key === taskKey ? { ...t, ...changes } : t)) }))

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Set up {p.name}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Choose one of the team’s templates, check who does each task and when, then install it. The project gets its
            milestones, each split into its stages, each stage with its tasks.
          </p>
        </div>
        <Link className="btn secondary" to={`/projects/${id}`}>Back to the project</Link>
      </div>

      {p.plan_installed_at ? (
        <div className="alert success">
          This project is set up already. <Link to={`/projects/${id}?tab=plan`}>See its plan</Link>.
        </div>
      ) : (
        <>
          <div className="panel">
            <div className="field" style={{ maxWidth: 460, marginBottom: 0 }}>
              <label htmlFor="setup_template">Template</label>
              <select id="setup_template" value={choice} onChange={(e) => choose(e.target.value)} disabled={busy === 'install'}>
                <option value="">— Choose a template —</option>
                {ours.length > 0 && (
                  <optgroup label={`${names.unitName(p.owning_unit)} and the whole company`}>
                    {ours.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
                  </optgroup>
                )}
                {others.length > 0 && (
                  <optgroup label="Other teams (if you belong to them)">
                    {others.map((t) => <option key={t.code} value={t.code}>{t.name} · {names.unitName(t.owning_unit)}</option>)}
                  </optgroup>
                )}
              </select>
              {usable.length === 0 && (
                <div className="hint">No published template for {projectTypeName(p.type).toLowerCase() || 'this kind of'} projects yet. Make one under Project templates.</div>
              )}
              {busy === 'preview' && <div className="hint">Working out the dates…</div>}
            </div>
          </div>

          <ErrorBanner error={error} />

          {preview && rows.map((m) => (
            <div className="panel" key={m.key}>
              <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <h2 style={{ margin: 0, fontSize: 17 }}>{m.name}</h2>
                {m.ongoing ? (
                  <span className="badge in_progress">Ongoing · month by month (no due date)</span>
                ) : (
                  <div className="row-actions">
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`${m.key}-start`}>Starts</label>
                      <input id={`${m.key}-start`} type="date" value={m.start} onChange={(e) => setMilestone(m.key, (x) => shiftMilestone(x, e.target.value))} />
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`${m.key}-due`}>Due</label>
                      <input id={`${m.key}-due`} type="date" value={m.due} onChange={(e) => setMilestone(m.key, (x) => ({ ...x, due: e.target.value }))} />
                    </div>
                  </div>
                )}
              </div>
              <p className="muted small">
                Stages: {m.stages.map((s) => s.name).join(' → ')}.{' '}
                {m.ongoing ? 'Deliverables run monthly until the recurring contract ends.' : 'Moving the start moves its tasks too.'}
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th aria-label="Include" />
                      <th>Task</th>
                      <th>Who does it</th>
                      <th>Reviewer</th>
                      <th>Starts</th>
                      <th>Due</th>
                      <th>Hours</th>
                      <th>Priority</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasksByStage(m.stages, m.tasks).map((stage, stageIndex) => (
                      <Fragment key={stage.key || stage.name}>
                        <tr className="plan-stage-row" style={{ cursor: 'default' }}>
                          <td colSpan={8}>Stage {stageIndex + 1}: {stage.name} · {stage.tasks.length} {stage.tasks.length === 1 ? 'task' : 'tasks'}</td>
                        </tr>
                        {stage.tasks.map((t) => (
                          <Fragment key={t.key}>
                          <tr style={{ cursor: 'default', opacity: t.include ? 1 : 0.5 }}>
                            <td>
                              <input type="checkbox" aria-label={`Include ${t.title}`} checked={t.include} onChange={(e) => setTask(m.key, t.key, { include: e.target.checked })} />
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{t.title}</div>
                              {t.dependsOn.length > 0 && <div className="muted small">Waits for {t.dependsOn.length}</div>}
                              <RepeatNote task={t} onToggle={() => setRepeatOpen(repeatOpen === t.key ? '' : t.key)} open={repeatOpen === t.key} />
                            </td>
                            <td>
                              <select aria-label={`Who does ${t.title}`} value={t.assignee} disabled={!t.include} onChange={(e) => setTask(m.key, t.key, { assignee: e.target.value })}>
                                <option value="">— Unassigned (the team picks it up) —</option>
                                {t.assignee && !people.some((x) => x.id === t.assignee) && <option value={t.assignee}>{names.personName(t.assignee)}</option>}
                                <AssigneeOptions people={people} me={me} />
                              </select>
                            </td>
                            <td>
                              <select aria-label={`Reviewer of ${t.title}`} value={t.reviewer} disabled={!t.include} onChange={(e) => setTask(m.key, t.key, { reviewer: e.target.value })}>
                                <option value="">— None —</option>
                                {t.reviewer && !people.some((x) => x.id === t.reviewer) && <option value={t.reviewer}>{names.personName(t.reviewer)}</option>}
                                <AssigneeOptions people={people} me={me} />
                              </select>
                            </td>
                            <td>
                              {t.repeat ? (
                                <span className="muted small">{t.start ? `First: ${formatDay(t.start)}` : 'Repeating'}</span>
                              ) : (
                                <input type="date" aria-label={`${t.title} starts`} value={t.start} disabled={!t.include} onChange={(e) => setTask(m.key, t.key, { start: e.target.value })} />
                              )}
                            </td>
                            <td>
                              {t.repeat ? (
                                <span className="muted small">{repeatChanged(t) ? repeatLabel(t.repeat) : t.repeatSummary || repeatLabel(t.repeat)}</span>
                              ) : (
                                <input type="date" aria-label={`${t.title} due`} value={t.due} disabled={!t.include} onChange={(e) => setTask(m.key, t.key, { due: e.target.value })} />
                              )}
                            </td>
                            <td><input style={{ width: 70 }} inputMode="decimal" aria-label={`${t.title} hours`} value={t.hours} disabled={!t.include} onChange={(e) => setTask(m.key, t.key, { hours: e.target.value })} /></td>
                            <td>
                              <select aria-label={`${t.title} priority`} value={t.priority} disabled={!t.include} onChange={(e) => setTask(m.key, t.key, { priority: e.target.value })}>
                                {Object.entries(TASK_PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                              </select>
                            </td>
                          </tr>
                          {repeatOpen === t.key && t.include && (
                            <tr key={`${t.key}-repeat`} style={{ cursor: 'default' }}>
                              <td />
                              <td colSpan={7}>
                                <TemplateTaskRepeat
                                  orgId={orgId}
                                  idPrefix={`${t.key}-repeat`}
                                  value={t.repeat}
                                  startsOn={t.start}
                                  milestoneOngoing={Boolean(m.ongoing)}
                                  label={`Repeat “${t.title}”`}
                                  onChange={(repeat) => setTask(m.key, t.key, { repeat })}
                                  disabledReason={t.dependsOn.length > 0 ? 'A task that waits for others can’t repeat.' : waitedFor(rows, t.key) ? 'Another task waits for this one, so it can’t repeat.' : ''}
                                />
                              </td>
                            </tr>
                          )}
                          </Fragment>
                        ))}
                      </Fragment>
                    ))}
                    {m.tasks.length === 0 && (
                      <tr><td colSpan={8} className="center-note">No tasks: an empty board to fill in.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {preview && (
            <>
              {problems.length > 0 && <div className="alert warn">{problems.map((x) => <div key={x}>{x}</div>)}</div>}
              <div className="row-actions" style={{ marginBottom: 16 }}>
                <button type="button" className="btn" disabled={problems.length > 0 || Boolean(busy)} aria-busy={busy === 'install'} onClick={install}>
                  Install {preview.template_name}
                </button>
                <span className="muted small">
                  {rows.reduce((n, m) => n + m.tasks.filter((t) => t.include).length, 0)} tasks in {rows.length} milestones
                  {repeating > 0 && ` (${repeating} repeating: made on their dates, each in its stage)`}. Everyone given a task is told.
                </span>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

const waitedFor = (rows, key) => rows.some((m) => m.tasks.some((t) => t.include && t.dependsOn.includes(key)))

// Under a task's title: how it repeats (the template's, or the head's change) and its next dates,
// with a link to change it; a one-time task offers to repeat.
function RepeatNote({ task, open, onToggle }) {
  if (!task.include) return null
  const changed = repeatChanged(task)
  return (
    <div className="muted small">
      {task.repeat ? (
        <>
          {changed ? repeatLabel(task.repeat) : task.repeatSummary || repeatLabel(task.repeat)}
          {!changed && task.nextDates.length > 0 && ` · next ${task.nextDates.map(formatDay).join(', ')}`}
          {!changed && task.repeatEndsAt && ` · until ${formatDay(task.repeatEndsAt)}`}
          {changed && ' (changed)'}
          {' · '}
        </>
      ) : task.templateRepeat ? 'Made once (changed) · ' : null}
      <button type="button" className="link-btn" onClick={onToggle}>{open ? 'Close' : task.repeat ? 'Change' : 'Repeat it'}</button>
    </div>
  )
}
