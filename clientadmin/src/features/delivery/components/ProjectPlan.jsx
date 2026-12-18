import { useState } from 'react'
import { Link } from 'react-router-dom'
import { milestonesApi, projectsApi, tasksApi } from '@/features/delivery/api.js'
import ForecastDate from '@/features/delivery/components/ForecastDate.jsx'
import ProjectReadiness from '@/features/delivery/components/ProjectReadiness.jsx'
import ProjectWorkPackages from '@/features/delivery/components/ProjectWorkPackages.jsx'
import OtherTasks from '@/features/delivery/components/OtherTasks.jsx'
import { AddMilestone, DecisionForm, SUBMITTABLE } from '@/features/delivery/components/ProjectMilestones.jsx'
import { isFinishedTaskStatus, projectTasksQuery } from '@/features/delivery/projectTasks.js'
import { daysFrom, dueNote, isLate, milestoneState, planSummary, shortDate, splitUnplaced, stageCounts } from '@/features/delivery/projectOutline.js'
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate } from '@/shared/utils/format.js'

const OTHER_PAGES = 5 // 5 × 100 tasks is as far as the lists outside the stages read

// The Work tab's plan, laid out as the template editor lays it out: each milestone a panel with its
// dates, status and sign-off, holding its stages in order, each stage holding its task cards. A card
// is dragged (or moved with its menu) to another stage of the same milestone. Tasks the plan does not
// place sit under their milestone ("Not in a stage"), or, with no milestone, in "Other tasks" below.
export default function ProjectPlan({ orgId, project, names }) {
  const { user: me } = useAuth()
  const canManage = hasAccess(me, ACCESS.manageProjects)
  const enabled = Boolean(orgId)
  const plan = useQuery(['project-plan', orgId, project.id], ({ signal }) => projectsApi.plan(orgId, project.id, { signal }), { enabled })
  // Full milestone records (forecast, done on, sign-off): shared with the project's other pages.
  const records = useQuery(['project', orgId, project.id, 'milestones'], ({ signal }) => projectsApi.milestones(orgId, project.id, { signal }), { enabled })
  const others = useQuery(
    ['project-plan-others', orgId, project.id, 'all'],
    async ({ signal }) => {
      const tasks = []
      let cursor
      let more = false
      for (let i = 0; i < OTHER_PAGES; i += 1) {
        const page = await tasksApi.list(orgId, projectTasksQuery(project.id, { limit: 100, cursor, includeWorkstreams: !project.parent }), { signal })
        tasks.push(...(page.data ?? []))
        more = Boolean(page.page?.has_more)
        cursor = more ? page.page.next_cursor : null
        if (!more) break
      }
      return { tasks, truncated: more }
    },
    { enabled: enabled && hasAccess(me, ACCESS.tasks) },
  )
  const [openIds, setOpenIds] = useState(null) // null: the first unfinished milestone
  const [acting, setActing] = useState(null) // { milestone, kind: 'accept' | 'reject' }
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)
  const [hideDone, setHideDone] = useState(false)

  if (plan.loading) return <PanelSkeleton />
  if (!plan.data) return <ErrorBanner error={plan.error} onRetry={plan.reload} />
  const { milestones, installed, can_edit: canEdit } = plan.data
  const recordOf = new Map((records.data ?? []).map((m) => [m.id, m]))
  const { byMilestone, noMilestone } = splitUnplaced(others.data?.tasks, milestones)
  const firstOpen = milestones.find((m) => m.tasks_done < m.tasks_total)?.id ?? milestones[0]?.id
  const isOpen = (id) => (openIds ? openIds.has(id) : id === firstOpen)
  const toggle = (id) => setOpenIds((prev) => {
    const next = new Set(prev ?? [firstOpen])
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const canSetUp = hasAccess(me, ACCESS.setUpProjects) && !project.plan_installed_at

  function refresh() {
    plan.reload()
    others.reload()
    invalidate(['tasks', orgId])
  }

  async function place(taskId, columnId) {
    setError(null)
    try {
      await projectsApi.placeTask(orgId, taskId, { column_id: columnId })
      refresh()
    } catch (err) {
      setError(err)
    }
  }

  async function run(milestone, call) {
    setError(null)
    setBusyId(milestone.id)
    try {
      const saved = await call()
      records.setData((list) => (list ?? []).map((m) => (m.id === saved.id ? saved : m)))
      invalidate(['project', orgId, project.id, 'summary'])
      plan.reload()
      setActing(null)
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  const summary = planSummary(milestones)
  const pct = summary.total ? Math.round((summary.done / summary.total) * 100) : 0
  const allOpen = milestones.length > 0 && milestones.every((m) => isOpen(m.id))
  const setAll = (open) => setOpenIds(new Set(open ? milestones.map((m) => m.id) : []))

  return (
    <div className="po">
      <ProjectReadiness orgId={orgId} project={project} names={names} onlyWhenMissing />
      <ErrorBanner error={error || records.error || others.error} />

      {milestones.length === 0 ? (
        <div className="panel po-empty-plan">
          <h2>{project.needs_setup ? 'Waiting to be set up' : 'No plan yet'}</h2>
          <p className="muted">
            {project.needs_setup
              ? 'The team head sets this project up from a template: its milestones, stages and tasks.'
              : 'Set the project up from a template to get its milestones, stages and tasks, or add a milestone below.'}
          </p>
          {canSetUp && <Link className="btn" to={`/projects/${project.id}/setup`}>Set it up from a template</Link>}
        </div>
      ) : (
        <section className="panel po-summary" aria-label="Where the project stands">
          <div className="po-summary-progress">
            <span className="po-summary-pct">{pct}%</span>
            <span className="po-summary-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
            <span className="muted small">{summary.done} of {summary.total} tasks done</span>
          </div>
          <div className="po-summary-now">
            {summary.current ? (
              <>
                <span className="muted small">Working on</span>
                <strong>{summary.current.name}</strong>
                {summary.current.planned_date && !summary.current.ongoing && (
                  <span className={`small ${daysFrom(summary.current.planned_date) < 0 ? 'late' : 'muted'}`}>
                    due {shortDate(summary.current.planned_date)}, {dueNote(summary.current.planned_date)}
                  </span>
                )}
              </>
            ) : (
              <><span className="muted small">Every milestone</span><strong>is done or with the customer</strong></>
            )}
          </div>
          <ul className="po-summary-flags" aria-label="Needs attention">
            <li className={summary.late ? 'bad' : ''}><strong>{summary.late}</strong> {summary.late === 1 ? 'task' : 'tasks'} late</li>
            <li className={summary.unassigned ? 'warn' : ''}><strong>{summary.unassigned}</strong> with nobody on {summary.unassigned === 1 ? 'it' : 'them'}</li>
            <li className={summary.ready ? 'info' : ''}><strong>{summary.ready}</strong> ready to submit</li>
          </ul>
          <div className="po-summary-tools">
            <label className="inline-check small">
              <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
              Hide done tasks
            </label>
            <button type="button" className="link-btn small" onClick={() => setAll(!allOpen)}>{allOpen ? 'Collapse all' : 'Expand all'}</button>
          </div>
          {installed && (
            <p className="muted small po-summary-foot">
              From the template “{installed.name}” (version {installed.version_no})
              {installed.installed_by ? `, set up by ${names.personName(installed.installed_by)}` : ''}
              {installed.installed_at ? ` on ${formatDate(installed.installed_at)}` : ''}.
            </p>
          )}
        </section>
      )}

      <ol className="po-timeline">
        {milestones.map((m, index) => {
          const record = recordOf.get(m.id)
          const open = isOpen(m.id)
          const unplaced = (byMilestone.get(m.id) ?? []).filter((t) => !hideDone || !isFinishedTaskStatus(t.status))
          const state = milestoneState(m)
          const mPct = m.tasks_total ? Math.round((m.tasks_done / m.tasks_total) * 100) : 0
          const signOff = canManage && record && !m.ongoing
          return (
            <li key={m.id} className={`po-ms tone-${state.tone}${open ? ' open' : ''}`}>
              <span className="po-ms-marker" aria-hidden="true">{state.key === 'signed' ? '✓' : index + 1}</span>
              <section className="po-ms-card" aria-label={`Milestone ${index + 1}: ${m.name}`}>
                <div className="po-ms-head">
                  <button type="button" className="po-ms-toggle" aria-expanded={open} onClick={() => toggle(m.id)} title={m.code}>
                    <span className="po-ms-name">{m.name}</span>
                    <span className="po-ms-when small">
                      {m.ongoing || !m.planned_date
                        ? 'Month by month'
                        : <>{m.planned_start ? `${shortDate(m.planned_start)} – ` : 'Due '}{shortDate(m.planned_date)}</>}
                      {m.is_billing_milestone && <span className="po-tag">Invoice on completion</span>}
                      {m.requires_client_acceptance && <span className="po-tag">Customer signs off</span>}
                    </span>
                  </button>
                  <span className={`po-state tone-${state.tone}`}>{state.label}</span>
                  <span className="po-ms-progress" role="img" aria-label={`${m.tasks_done} of ${m.tasks_total} tasks done`}>
                    <span className="po-ms-bar"><span style={{ width: `${mPct}%` }} /></span>
                    <span className="po-ms-count">{m.tasks_done}/{m.tasks_total}</span>
                  </span>
                  <button type="button" className="po-ms-chevron" aria-label={open ? `Collapse ${m.name}` : `Expand ${m.name}`} aria-expanded={open} onClick={() => toggle(m.id)}>
                    <span className="po-caret" aria-hidden="true" />
                  </button>
                </div>

                {signOff && state.canSubmit && SUBMITTABLE.includes(record.status) && (
                  <div className="po-ms-next">
                    <span>{m.requires_client_acceptance ? 'All its tasks are done. Submit it for the customer to sign off.' : 'All its tasks are done. Submit it to close it.'}</span>
                    <button type="button" className="btn small-btn" disabled={busyId === m.id} onClick={() => run(record, () => milestonesApi.submit(orgId, m.id))}>Submit for sign-off</button>
                  </div>
                )}
                {signOff && record.status === 'submitted' && (
                  <div className="po-ms-next">
                    <span>Submitted. Record the customer's answer.</span>
                    <span className="row-actions">
                      <button type="button" className="btn small-btn" onClick={() => setActing({ milestone: record, kind: 'accept' })}>Accept</button>
                      <button type="button" className="btn secondary small-btn" onClick={() => setActing({ milestone: record, kind: 'reject' })}>Send back</button>
                    </span>
                  </div>
                )}

                {open && (
                  <div className="po-ms-body">
                    {!m.ongoing && record && (
                      <dl className="po-ms-dates small">
                        <div><dt>Planned</dt><dd>{shortDate(record.planned_date)}</dd></div>
                        <div>
                          <dt><label htmlFor={`forecast-${m.id}`}>Forecast</label></dt>
                          <dd>
                            <ForecastDate
                              id={`forecast-${m.id}`}
                              value={record.forecast_date}
                              planned={record.planned_date}
                              disabled={busyId === m.id}
                              editable={canManage && SUBMITTABLE.includes(record.status)}
                              onChange={(date) => run(record, () => milestonesApi.update(orgId, m.id, { forecast_date: date }))}
                            />
                          </dd>
                        </div>
                        {record.actual_date && <div><dt>Done on</dt><dd>{shortDate(record.actual_date)}</dd></div>}
                        {signOff && SUBMITTABLE.includes(record.status) && !state.canSubmit && (
                          <div className="po-ms-early">
                            <button type="button" className="link-btn" disabled={busyId === m.id} onClick={() => run(record, () => milestonesApi.submit(orgId, m.id))}>Submit early</button>
                          </div>
                        )}
                      </dl>
                    )}
                    {acting?.milestone.id === m.id && (
                      <DecisionForm
                        acting={acting}
                        busy={busyId === m.id}
                        onCancel={() => setActing(null)}
                        onSubmit={(body) => run(acting.milestone, () =>
                          acting.kind === 'accept' ? milestonesApi.accept(orgId, m.id, body) : milestonesApi.reject(orgId, m.id, body))}
                      />
                    )}
                    <Stages milestone={m} unplaced={unplaced} names={names} canEdit={canEdit} hideDone={hideDone} onPlace={place} />
                  </div>
                )}
              </section>
            </li>
          )
        })}
      </ol>

      {canManage && (
        <details className="po-add-milestone">
          <summary className="btn secondary">+ Add a milestone</summary>
          <AddMilestone
            orgId={orgId}
            project={project}
            takenCodes={milestones.map((m) => m.code)}
            onAdded={(m) => {
              records.setData((list) => [...(list ?? []), m])
              plan.reload()
            }}
          />
        </details>
      )}

      <OtherTasks tasks={noMilestone} planTasks={summary.total + [...byMilestone.values()].reduce((n, l) => n + l.length, 0)} names={names} hideDone={hideDone} loading={others.loading} truncated={others.data?.truncated} />

      <ProjectWorkPackages orgId={orgId} project={project} names={names} />
    </div>
  )
}

// A milestone's stages in order, each with its task cards; editors drag a card to another stage.
function Stages({ milestone: m, unplaced, names, canEdit, hideDone, onPlace }) {
  const [over, setOver] = useState(null)
  const columns = m.columns ?? []
  const drop = (columnId) => (e) => {
    e.preventDefault()
    setOver(null)
    const taskId = e.dataTransfer.getData('text/x-fbos-task')
    const from = e.dataTransfer.getData('text/x-fbos-column')
    if (taskId && from !== columnId) onPlace(taskId, columnId)
  }

  if (columns.length === 0 && unplaced.length === 0) {
    return <p className="muted small po-none">This milestone has no stages or tasks yet. Add a task to the project and put it here.</p>
  }
  return (
    <ol className="po-stage-list">
      {columns.map((column, index) => {
        const counts = stageCounts(column.tasks)
        const shown = hideDone ? column.tasks.filter((t) => t.status !== 'done') : column.tasks
        const complete = counts.total > 0 && counts.done === counts.total
        return (
          <li
            key={column.id}
            className={`po-stage${over === column.id ? ' is-over' : ''}${complete ? ' complete' : ''}`}
            onDragOver={canEdit ? (e) => { e.preventDefault(); setOver(column.id) } : undefined}
            onDragLeave={canEdit ? (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null) } : undefined}
            onDrop={canEdit ? drop(column.id) : undefined}
          >
            <div className="po-stage-head">
              <span className="po-stage-no" aria-hidden="true">{complete ? '✓' : index + 1}</span>
              <h3 className="po-stage-name">{column.name}</h3>
              <span className="muted small po-stage-count">{counts.total === 0 ? 'No tasks' : `${counts.done} of ${counts.total} done`}</span>
            </div>
            {column.description && <p className="muted small po-stage-desc">{column.description}</p>}
            <div className="po-cards">
              {shown.map((card) => (
                <Card key={card.id} card={card} column={column} columns={columns} names={names} canEdit={canEdit} onPlace={onPlace} />
              ))}
              {shown.length === 0 && (
                <div className="po-cards-empty small">
                  {counts.total > 0 ? `All ${counts.total} done.` : canEdit ? 'Drop a task here.' : 'No tasks in this stage.'}
                </div>
              )}
            </div>
          </li>
        )
      })}
      {unplaced.length > 0 && (
        <li className="po-stage unplaced">
          <div className="po-stage-head">
            <span className="po-stage-no" aria-hidden="true">?</span>
            <h3 className="po-stage-name">Not in a stage</h3>
            <span className="muted small po-stage-count">{unplaced.length} · put each where it belongs</span>
          </div>
          <div className="po-cards">
            {unplaced.map((t) => (
              <Card key={t.id} card={t} column={null} columns={columns} names={names} canEdit={canEdit && columns.length > 0} onPlace={onPlace} />
            ))}
          </div>
        </li>
      )}
    </ol>
  )
}

const initialsOf = (name) => String(name || '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase()

function Card({ card, column, columns, names, canEdit, onPlace }) {
  const targets = columns.filter((c) => c.id !== column?.id)
  const who = card.assignee ? names.personName(card.assignee) : null
  const late = isLate(card)
  const done = card.status === 'done'
  const urgent = card.priority === 'p1' || card.priority === 'p2'
  return (
    <article
      className={`po-card status-${card.status}${done ? ' done' : ''}${late ? ' late' : ''}${canEdit ? ' can-drag' : ''}`}
      draggable={canEdit || undefined}
      onDragStart={canEdit ? (e) => {
        e.dataTransfer.setData('text/x-fbos-task', card.id)
        e.dataTransfer.setData('text/x-fbos-column', column?.id ?? '')
        e.dataTransfer.effectAllowed = 'move'
      } : undefined}
    >
      <div className="po-card-top">
        <span className={`po-status s-${card.status}`}>{TASK_STATUS_LABELS[card.status] || card.status}</span>
        {urgent && <span className={`po-prio p-${card.priority}`}>{TASK_PRIORITY_LABELS[card.priority]}</span>}
        {card.waiting_for > 0 && <span className="po-wait" title="It waits for tasks that are not done yet">Waits for {card.waiting_for}</span>}
      </div>
      <Link to={`/tasks/${card.id}`} className="po-card-title" draggable={false}>{card.title}</Link>
      <div className="po-card-foot">
        {who
          ? <span className="po-who"><span className="po-avatar sm" aria-hidden="true">{initialsOf(who)}</span>{who}</span>
          : <span className="po-who nobody">Nobody yet</span>}
        {card.due_at && !done && (
          <span className={`po-due${late ? ' late' : ''}`} title={formatDate(card.due_at)}>{late ? dueNote(card.due_at) : `Due ${shortDate(card.due_at)}`}</span>
        )}
        {card.estimate_minutes ? <span className="po-est muted">{Math.round((card.estimate_minutes / 60) * 10) / 10}h</span> : null}
      </div>
      {canEdit && targets.length > 0 && (
        <select aria-label={`Move ${card.title} to a stage`} className="po-move" value="" onChange={(e) => e.target.value && onPlace(card.id, e.target.value)}>
          <option value="">{column ? 'Move to stage…' : 'Put in a stage…'}</option>
          {targets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
    </article>
  )
}
