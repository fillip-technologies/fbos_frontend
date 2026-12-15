import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/delivery/team-dashboard.css'
import '@/features/project-home/project-home.css'
import { milestoneSteps, projectMoney, renewals } from '@/features/project-home/projectHome.js'
import { billingSchedulesApi, invoicesApi } from '@/features/billing/api.js'
import { clientServicesApi } from '@/features/customers/api.js'
import { formatMoney } from '@/features/customers/utils.js'
import { projectsApi, tasksApi } from '@/features/delivery/api.js'
import { Card, PRIORITY_COLOR, STATUS_COLOR } from '@/features/delivery/components/DashboardParts.jsx'
import TeamDrawer from '@/features/delivery/components/TeamDrawer.jsx'
import ProjectReadiness from '@/features/delivery/components/ProjectReadiness.jsx'
import { assignedWork, columnOf, isLate, recentChanges, timeAgo } from '@/features/delivery/teamDashboard.js'
import { MILESTONE_STATUS_LABELS, TASK_STATUS_LABELS, formatDay } from '@/features/delivery/utils.js'
import { currentPeriodFrom, lastClosedPeriod, periodLine, periodProgressPct, ruleProgress } from '@/features/delivery/periods.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import MeetingsPanel from '@/features/management/components/MeetingsPanel.jsx'

// A project at a glance: milestones, what is being worked on and by whom, what is late, the money,
// the customer's domains and services, and what changed lately. Each part is asked for only when the
// viewer may see it; the full detail stays in the project's other tabs.
export default function ProjectHome({ orgId, project, names }) {
  const { user: me } = useAuth()
  const may = (rule) => Boolean(orgId) && hasAccess(me, rule)
  const [panel, setPanel] = useState(null) // { title, tasks ids }
  const closePanel = useCallback(() => setPanel(null), [])

  const summary = useQuery(['project', orgId, project.id, 'summary'], ({ signal }) => projectsApi.summary(orgId, project.id, { signal }), { enabled: Boolean(orgId) })
  const plan = useQuery(['project-plan', orgId, project.id], ({ signal }) => projectsApi.plan(orgId, project.id, { signal }), { enabled: Boolean(orgId) })
  // Ongoing work (a retainer) is read month by month rather than by overall progress.
  const periods = useQuery(['project', orgId, project.id, 'periods', 2], ({ signal }) => projectsApi.periods(orgId, project.id, { limit: 2 }, { signal }), {
    enabled: Boolean(orgId) && Boolean(project.ongoing),
  })
  // A project with workstreams counts their tasks too.
  const tasksQuery = useQuery(
    ['tasks', orgId, { project: project.id, streams: project.workstream_count ?? 0 }],
    async ({ signal }) => {
      const streams = project.workstream_count > 0 ? await projectsApi.allFor(orgId, { parent_id: project.id }, { signal }) : []
      const ids = [project.id, ...streams.map((s) => s.id)]
      return (await Promise.all(ids.map((id) => tasksApi.allFor(orgId, { work_unit_id: id }, { signal })))).flat()
    },
    { enabled: may(ACCESS.tasks) },
  )
  const contractId = project.contract?.id
  const invoices = useQuery(['invoices', orgId, { contract: contractId, all: true }], ({ signal }) => invoicesApi.listAll(orgId, { contract_id: contractId }, { signal }), {
    enabled: may(ACCESS.invoices) && Boolean(contractId),
  })
  const terms = useQuery(['billing-lines', orgId, contractId], ({ signal }) => billingSchedulesApi.lines(orgId, { contract_id: contractId }, { signal }), {
    enabled: may(ACCESS.billingSchedules) && Boolean(contractId),
  })
  const clientId = project.client?.id
  const services = useQuery(['client-services', orgId, { client: clientId }], ({ signal }) => clientServicesApi.list(orgId, { client_id: clientId, limit: 100 }, { signal }), {
    enabled: may(ACCESS.clientServices) && Boolean(clientId),
  })

  if (summary.loading) return <PanelSkeleton panels={2} />

  const tasks = tasksQuery.data ?? []
  const open = tasks.filter((t) => columnOf(t))
  const late = open.filter((t) => isLate(t))
  const blocked = open.filter((t) => columnOf(t) === 'blocked')
  const done = tasks.filter((t) => t.status === 'done')
  const now = assignedWork(open).filter((t) => ['in_progress', 'in_review'].includes(columnOf(t)))
  const waiting = open.filter((t) => ['todo', 'blocked'].includes(columnOf(t)))
  const steps = milestoneSteps(summary.data?.milestones ?? [], plan.data?.milestones ?? [])
  const money = projectMoney(invoices.data ?? [])
  const lines = Array.isArray(terms.data) ? terms.data : terms.data?.data ?? []
  const toBill = lines.filter((l) => !['invoiced', 'cancelled'].includes(l.status))
  const outside = renewals(services.data?.data ?? [])
  const showMoney = may(ACCESS.invoices)
  const amounts = (key) => (!showMoney || !contractId ? '—' : money.length ? money.map((m) => formatMoney({ amount: m[key], currency: m.currency })).join(' + ') : formatMoney({ amount: 0, currency: 'INR' }))
  const moneyNote = !showMoney ? 'no billing access' : !contractId ? 'no contract linked' : 'on this contract'
  const thisMonth = summary.data?.current_period ?? currentPeriodFrom(periods.data ?? [])
  const lastMonth = lastClosedPeriod(periods.data ?? [])
  const showMilestones = !project.ongoing || steps.length > 0
  const openTasks = (title, list) => setPanel({ title, ids: new Set(list.map((t) => t.id)) })
  const panelTasks = panel ? tasks.filter((t) => panel.ids.has(t.id)) : []
  const tasksOf = (milestoneId) => {
    const m = (plan.data?.milestones ?? []).find((x) => x.id === milestoneId)
    const ids = new Set((m?.columns ?? []).flatMap((c) => c.tasks ?? []).map((t) => t.id))
    return open.filter((t) => ids.has(t.id))
  }

  return (
    <div className="team-dash project-home">
      <ErrorBanner error={summary.error || tasksQuery.error} onRetry={() => { summary.reload(); tasksQuery.reload() }} />

      <ProjectReadiness orgId={orgId} project={project} names={names} />

      <div className="td-cards ph-cards">
        {project.ongoing ? (
          <Card
            icon="booked"
            tone="blue"
            label="This Month"
            value={thisMonth ? `${periodProgressPct(thisMonth)}%` : '—'}
            note={
              thisMonth
                ? `${thisMonth.label} · ${thisMonth.tasks.done}/${thisMonth.tasks.total - thisMonth.tasks.cancelled} done${thisMonth.tasks.carried_over ? ` · ${thisMonth.tasks.carried_over} carried over` : ''}`
                : 'no month open yet'
            }
          />
        ) : (
          <Card icon="booked" tone="blue" label="Progress" value={`${Math.round(project.progress_pct)}%`} note={project.planned_end ? `due ${formatDay(project.planned_end)}` : 'no end date'} />
        )}
        <Card icon="active" tone="azure" label="Open Tasks" value={open.length} note={`${done.length} done`} onClick={open.length ? () => openTasks('Open tasks', open) : undefined} />
        <Card icon="overdue" tone="red" label="Late or Stuck" value={late.length + blocked.filter((t) => !isLate(t)).length} note={`${late.length} late · ${blocked.length} blocked`} alert={late.length + blocked.length > 0} onClick={late.length + blocked.length ? () => openTasks('Late or stuck', open.filter((t) => isLate(t) || columnOf(t) === 'blocked')) : undefined} />
        {showMilestones && (
          <Card icon="done" tone="teal" label="Milestones" value={steps.length ? `${steps.filter((s) => s.state === 'done').length}/${steps.length}` : '—'} note={steps.length ? 'finished' : 'none yet'} />
        )}
        <Card icon="queue" tone="green" label="Billed" value={amounts('billed')} note={moneyNote} />
        <Card icon="review" tone="orange" label="Payment Pending" value={amounts('pending')} note={showMoney && contractId ? `${amounts('settled')} settled` : moneyNote} />
      </div>

      {project.ongoing && (
        <section className="td-box td-wide">
          <header><h2>{thisMonth ? thisMonth.label : 'This Month'}</h2><Link to="?tab=months">All months</Link></header>
          {periods.error ? <ErrorBanner error={periods.error} onRetry={periods.reload} />
            : !thisMonth ? <p className="center-note">No month is open yet: the first opens when the project is active.</p>
              : (
                <>
                  <p className="small" style={{ marginTop: 0 }}>{periodLine(thisMonth)}{lastMonth ? ` · ${lastMonth.label}: ${periodLine(lastMonth)}` : ''}</p>
                  {thisMonth.rules.length === 0 ? <p className="center-note">No repeating work on this project.</p> : (
                    <table className="td-table">
                      <thead><tr><th>Repeating work</th><th>This month</th></tr></thead>
                      <tbody>
                        {thisMonth.rules.map((r) => (
                          <tr key={r.rule_id}><td>{r.title || 'Repeating task'}</td><td>{ruleProgress(r)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}
        </section>
      )}

      {showMilestones && (
      <section className="td-box td-wide">
        <header><h2>Milestones</h2><Link to="?tab=milestones">Manage</Link></header>
        {steps.length === 0 ? <p className="center-note">No milestones yet.</p> : (
          <ol className="ph-steps">
            {steps.map((m) => {
              const inside = tasksOf(m.id)
              return (
                <li key={m.id} className={m.state}>
                  <button type="button" disabled={!inside.length} onClick={() => openTasks(m.name, inside)} title={inside.length ? 'See its open tasks' : undefined}>
                    <span className="ph-dot" aria-hidden="true">{m.state === 'done' ? '✓' : ''}</span>
                    <strong>{m.name}</strong>
                    <small>{MILESTONE_STATUS_LABELS[m.status] ?? m.status}{m.planned_date ? ` · ${formatDay(m.planned_date)}` : ''}</small>
                    {m.tasksTotal > 0 && <small>{m.tasksDone}/{m.tasksTotal} tasks</small>}
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </section>
      )}

      <div className="td-row ph-two">
        <section className="td-box">
          <header><h2>Being Worked On <span className="td-count">{now.length}</span></h2><Link to="?tab=tasks">All tasks</Link></header>
          {now.length === 0 ? <p className="center-note">Nothing is in progress.</p> : <WorkTable tasks={now} names={names} onOpen={(t) => openTasks(t.title, [t])} />}
        </section>
        <section className="td-box">
          <header><h2>Still To Do <span className="td-count">{waiting.length}</span></h2></header>
          {waiting.length === 0 ? <p className="center-note">Nothing waiting.</p> : <WorkTable tasks={assignedWork(waiting).concat(waiting.filter((t) => !t.assignee))} names={names} onOpen={(t) => openTasks(t.title, [t])} />}
        </section>
      </div>

      <div className="td-row ph-two">
        <section className="td-box">
          <header><h2>Money</h2>{contractId && <Link to={`/contracts/${contractId}`}>Open contract</Link>}</header>
          {!showMoney ? <p className="center-note">You don’t have billing access.</p>
            : !contractId ? <p className="center-note">No contract is linked to this project, so its bills can’t be shown. A customer’s project can be linked to its contract from Details.</p>
              : invoices.error ? <ErrorBanner error={invoices.error} onRetry={invoices.reload} />
                : (
                  <div className="td-scroll">
                    <table className="td-table">
                      <thead><tr><th>Invoice / term</th><th>Amount</th><th>Pending</th><th>Status</th></tr></thead>
                      <tbody>
                        {(invoices.data ?? []).map((inv) => (
                          <tr key={inv.id}>
                            <td><Link to={`/invoices/${inv.id}`}>{inv.invoice_no ?? 'Draft'}</Link></td>
                            <td>{formatMoney(inv.totals.grand_total)}</td>
                            <td>{formatMoney(inv.balance_due)}</td>
                            <td><StatusBadge status={inv.status} /></td>
                          </tr>
                        ))}
                        {toBill.map((l) => (
                          <tr key={l.id}>
                            <td>{l.description ?? 'Payment term'}<small>{l.due_date ? `due ${formatDay(l.due_date)}` : 'when the milestone is reached'}</small></td>
                            <td>{formatMoney(l.amount)}</td>
                            <td>—</td>
                            <td>Not billed yet</td>
                          </tr>
                        ))}
                        {!(invoices.data ?? []).length && !toBill.length && <tr><td colSpan={4}>Nothing billed or scheduled yet.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                )}
        </section>
        <section className="td-box">
          <header><h2>Subscriptions</h2>{clientId && may(ACCESS.clientServices) && <Link to="?tab=services">Manage</Link>}</header>
          {!clientId ? <p className="center-note">An internal project: no customer subscriptions.</p>
            : !may(ACCESS.clientServices) ? <p className="center-note">You don’t have access to client subscriptions.</p>
              : services.error ? <ErrorBanner error={services.error} onRetry={services.reload} />
                : outside.length === 0 ? <p className="center-note">Nothing recorded for this customer.</p>
                  : (
                    <div className="td-scroll">
                      <table className="td-table">
                        <thead><tr><th>Name</th><th>Provider</th><th>Renews</th></tr></thead>
                        <tbody>
                          {outside.map((s) => (
                            <tr key={s.id}>
                              <td>{s.name}<small>{s.category?.name}</small></td>
                              <td>{s.provider?.name}</td>
                              <td className={s.daysLeft !== null && s.daysLeft <= 30 ? 'td-late' : ''}>
                                {s.renewal_date ? formatDay(s.renewal_date) : '—'}
                                {s.daysLeft !== null && s.daysLeft <= 30 && <small>{s.daysLeft < 0 ? 'expired' : `in ${s.daysLeft} days`}</small>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
          {clientId && outside.length > 0 && <p className="td-note">These are all the customer’s subscriptions, not only this project’s.</p>}
        </section>
      </div>

      <div className="td-row ph-two">
        <section className="td-box">
          <header><h2>People &amp; Watch-outs</h2><Link to="?tab=team">Team</Link></header>
          <ul className="ph-people">
            <li><span>Manager</span><strong>{names.personName(project.manager)}</strong></li>
            <li><span>Team</span><strong>{names.unitName(project.owning_unit)}</strong></li>
            {[...new Map(open.filter((t) => t.assignee).map((t) => [t.assignee.id, t.assignee])).values()].map((p) => (
              <li key={p.id}><span>{names.personName(p)}</span><strong>{open.filter((t) => t.assignee?.id === p.id).length} open</strong></li>
            ))}
            <li><span>Open risks</span><Link to="?tab=risks">{summary.data?.risks_open ?? 0}</Link></li>
            <li><span>Changes waiting for a decision</span><Link to="?tab=changes">{summary.data?.pending_approvals ?? 0}</Link></li>
          </ul>
        </section>
        <section className="td-box">
          <header><h2>Recent Activity</h2></header>
          {tasks.length === 0 ? <p className="center-note">Nothing yet.</p> : (
            <ul className="td-feed">
              {recentChanges(tasks).map((t) => (
                <li key={t.id}>
                  <Link to={`/tasks/${t.id}`}>
                    <i style={{ background: STATUS_COLOR[t.status === 'done' ? 'done' : columnOf(t)] ?? '#94a3b8' }} />
                    <span className="td-feed-text">“{t.title}” is {(TASK_STATUS_LABELS[t.status] ?? t.status).toLowerCase()}</span>
                    <small>{timeAgo(t.updated_at)}</small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <MeetingsPanel
        orgId={orgId}
        relatedType="delivery.work_unit"
        relatedId={project.id}
        clientId={clientId || null}
        defaultKind="review"
        defaultTitle={`${project.name} sync`}
      />

      {panel && (
        <TeamDrawer orgId={orgId} names={names} title={panel.title} tasks={panelTasks} initialTaskId={panelTasks.length === 1 ? panelTasks[0].id : null} onClose={closePanel} />
      )}
    </div>
  )
}

function WorkTable({ tasks, names, onOpen }) {
  return (
    <div className="td-scroll tall">
      <table className="td-table">
        <thead><tr><th>Task</th><th>Who</th><th>Priority</th><th>Due</th><th>Status</th></tr></thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id} className="clickable" onClick={() => onOpen(t)}>
              <td>
                <button type="button" className="td-task" onClick={(e) => { e.stopPropagation(); onOpen(t) }}>{t.title}</button>
                {t.checklist?.length > 0 && <small>{t.checklist.filter((c) => c.done).length}/{t.checklist.length} steps</small>}
              </td>
              <td>{t.assignee ? names.personName(t.assignee) : 'Nobody yet'}</td>
              <td><span className="td-prio" style={{ color: PRIORITY_COLOR[t.priority], background: `${PRIORITY_COLOR[t.priority]}1f` }}>{t.priority.toUpperCase()}</span></td>
              <td className={isLate(t) ? 'td-late' : ''}>{t.due_at ? formatDay(t.due_at) : '—'}</td>
              <td><span className={`td-status s-${columnOf(t)}`}>{TASK_STATUS_LABELS[t.status] ?? t.status}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
