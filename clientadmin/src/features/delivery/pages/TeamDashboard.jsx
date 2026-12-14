import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '@/features/delivery/team-dashboard.css'
import { projectsApi, tasksApi, teamApi } from '@/features/delivery/api.js'
import TeamDrawer from '@/features/delivery/components/TeamDrawer.jsx'
import { Card, Donut, Icon, PRIORITY_COLOR, Perf, PriorityBars, STATUS_COLOR, initials } from '@/features/delivery/components/DashboardParts.jsx'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import {
  OPEN_COLUMNS, assignedWork, columnOf, isLate, loadLevel, pickTasks, recentChanges, stageCounts, subtreeIds, teamAlerts, teamStats, timeAgo, workloadRows,
} from '@/features/delivery/teamDashboard.js'
import { activityText, finishedSince, fromPerformance, hoursText, measures, periodDates } from '@/features/delivery/personReport.js'
import { HEALTH_LABELS, OPEN_TASK_STATUSES, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, formatDay } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// A team's dashboard, laid out as the company's reference: seven headline cards, then rows of three
// boxes (workload, status, priority; projects, stages, performance; assigned work, activity, alerts and
// quick actions). Every card, person and task opens in a side panel where the work can be done. Delivery
// limits what each person sees; the actions are the task page's own. On-time, duration and rework are
// worked out from finished tasks (personReport.js); for one team and a viewer holding
// delivery.performance.read they, the quality rating and the activity feed come from delivery itself
// (/tasks/performance, /tasks/activity), which credits work to whoever finished it. What can't be
// measured is shown empty, never invented.
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const RUNNING = ['planned', 'active', 'on_hold']
const STAGE_COLORS = ['#2f80ed', '#14b8a6', '#f59e0b', '#8b5cf6', '#ec4899', '#94a3b8']
const PERIODS = [[7, 'This week'], [30, 'Last 30 days'], [90, 'Last 90 days']]
const ALERT_PREVIEW = 5

export default function TeamDashboard() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const [params, setParams] = useSearchParams()
  const [days, setDays] = useState(30)
  const [view, setView] = useState('all') // assigned work: all | today | late

  const own = [me?.home_unit, ...(me?.teams ?? [])].filter(Boolean)
  const units = (names.units ?? []).filter((u) => u.status !== 'inactive')
  const options = units.length ? units : own
  const wanted = params.get('team')
  const unitId = options.some((u) => u.id === wanted) ? wanted : options.find((u) => u.id === me?.home_unit?.id)?.id ?? options[0]?.id
  const unit = options.find((u) => u.id === unitId)
  const unitName = unit?.name ?? 'Team'
  const parentName = unit?.parent_id ? units.find((u) => u.id === unit.parent_id)?.name : null

  const [drawer, setDrawer] = useState(null) // { kind, id?, title }
  const closeDrawer = useCallback(() => setDrawer(null), [])
  const enabled = Boolean(orgId && unitId)

  // A branch or department takes in the work of every team under it, as its people list does.
  const unitIds = unitId ? subtreeIds(units, unitId) : []
  const scope = unitIds.join()
  // Few units: ask for each; many: ask once and keep theirs.
  const ofUnits = async (load) => {
    if (unitIds.length > 8) return (await load()).filter((x) => unitIds.includes(x.owning_unit?.id))
    return (await Promise.all(unitIds.map((id) => load(id)))).flat()
  }
  const open = useQuery(
    ['tasks', orgId, { units: scope, open: true }],
    ({ signal }) => ofUnits((id) => tasksApi.allFor(orgId, { owning_unit_id: id, status: OPEN_TASK_STATUSES }, { signal })),
    { enabled, keepPrevious: true },
  )
  const finished = useQuery(
    ['tasks', orgId, { units: scope, done: true }],
    ({ signal }) => ofUnits((id) => tasksApi.allFor(orgId, { owning_unit_id: id, status: ['done'] }, { signal })),
    { enabled, keepPrevious: true },
  )
  const projects = useQuery(
    ['projects', orgId, { units: scope }],
    ({ signal }) => ofUnits((id) => projectsApi.allFor(orgId, { owning_unit_id: id }, { signal })),
    { enabled: enabled && hasAccess(me, ACCESS.projects) },
  )
  const members = useQuery(['team-members', orgId, unitId], ({ signal }) => teamApi.members(orgId, unitId, { signal }), {
    enabled: enabled && hasAccess(me, ACCESS.users),
  })
  const month = new Date()
  const period = { from: iso(new Date(month.getFullYear(), month.getMonth(), 1)), to: iso(new Date(month.getFullYear(), month.getMonth() + 1, 0)) }
  const utilization = useQuery(['team-utilization', orgId, unitId, period.from], ({ signal }) => teamApi.utilization(orgId, { unitId, ...period }, { signal }), {
    enabled: enabled && hasAccess(me, ACCESS.capacity),
  })

  // Delivery's own figures and feed cover one team exactly (not the teams under it).
  const fromDelivery = unitIds.length === 1 && hasAccess(me, ACCESS.performance)
  const range = periodDates(days)
  const teamPerf = useQuery(
    ['task-performance', orgId, { unit: unitId, ...range }],
    ({ signal }) => tasksApi.performance(orgId, { owning_unit_id: unitId, from: range.from, to: range.to }, { signal }),
    { enabled: enabled && fromDelivery, keepPrevious: true },
  )
  const teamActivity = useQuery(
    ['task-activity', orgId, { unit: unitId }],
    ({ signal }) => tasksApi.activity(orgId, { owning_unit_id: unitId, limit: 8 }, { signal }),
    { enabled: enabled && fromDelivery },
  )

  // Fresh every minute while the page is looked at.
  const reloadOpen = open.reload
  const reloadFinished = finished.reload
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      reloadOpen()
      reloadFinished()
    }, 60000)
    return () => clearInterval(timer)
  }, [reloadOpen, reloadFinished])

  if (!unitId) {
    return (
      <div className="panel center-note">
        {names.units === null && hasAccess(me, ACCESS.orgUnits) ? <PanelSkeleton /> : 'You are not in any team yet. Ask an administrator to add you to one.'}
      </div>
    )
  }

  const tasks = open.data ?? []
  const done = finishedSince(finished.data ?? [], days)
  // How the work finished in the period went (nothing to measure shows as "—").
  const local = measures(done)
  const server = teamPerf.data ? fromPerformance(teamPerf.data) : null
  const went = server
    ? { onTimePct: server.onTimePct, reworkPct: server.reworkPct, dated: teamPerf.data.completed_with_due_date ?? 0, duration: hoursText(server.avgHours), rating: server.rating }
    : { onTimePct: local.onTimePct, reworkPct: local.reworkPct, dated: local.dated, duration: local.avgDays === null ? '—' : `${local.avgDays} d`, rating: null }
  const percent = (v) => (v === null || v === undefined ? '—' : `${v}%`)
  const s = open.data && finished.data ? teamStats(tasks, done) : null
  const byColumn = Object.fromEntries((s?.by_column ?? []).map((b) => [b.key, b.count]))
  const people = members.data ?? []
  const rows = s ? workloadRows(people, s.people, tasks, utilization.data?.data ?? []) : []
  const named = (row) => row.name || names.personName({ id: row.id })
  const maxOpen = Math.max(1, ...rows.map((r) => r.open + r.done + r.reviews))
  const bookedTotal = utilization.data?.totals?.planned_pct
  const booked = bookedTotal === null || bookedTotal === undefined ? null : Math.round(bookedTotal)
  const running = (projects.data ?? []).filter((p) => RUNNING.includes(p.status))
  const projectName = new Map((projects.data ?? []).map((p) => [p.id, p.name]))
  const aboutOf = (t) => (t.subject ? projectName.get(t.subject.id) ?? t.subject.label ?? '—' : '—')
  const work = assignedWork(tasks, view)
  const stages = stageCounts(tasks).slice(0, 6)
  const maxStage = Math.max(1, ...stages.map((x) => x.value))
  const changes = recentChanges(tasks)
  const blocked = tasks.filter((t) => columnOf(t) === 'blocked')
  const alerts = teamAlerts(tasks)
  const visibleAlerts = alerts.slice(0, ALERT_PREVIEW)
  const openDrawer = (kind, title, id) => setDrawer({ kind, title, id })
  const donut = [
    { key: 'in_progress', label: 'In Progress', value: byColumn.in_progress ?? 0 },
    { key: 'todo', label: 'Not Started', value: byColumn.todo ?? 0 },
    { key: 'in_review', label: 'In Review', value: byColumn.in_review ?? 0 },
    { key: 'blocked', label: 'Blocked', value: byColumn.blocked ?? 0 },
    { key: 'done', label: 'Completed', value: byColumn.done ?? 0 },
  ]

  return (
    <div className="team-dash">
      <div className="td-head">
        <div>
          <nav className="td-crumbs" aria-label="Where you are">
            <Link to="/">Dashboard</Link>
            {parentName && <><span>›</span><span>{parentName}</span></>}
            <span>›</span><strong>{unitName}</strong>
          </nav>
          <h1>Team Dashboard</h1>
          <p>{unitName}{unitIds.length > 1 ? ` and ${unitIds.length - 1} ${unitIds.length === 2 ? 'team' : 'teams'} under it` : ''} <span>|</span> Workload, Tasks, Projects and Performance</p>
        </div>
        <div className="td-head-tools">
          <OrgSwitcher />
          {options.length > 1 && (
            <select aria-label="Team" id="team-pick" value={unitId} onChange={(e) => setParams({ team: e.target.value }, { replace: true })}>
              {options.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>

      <ErrorBanner error={open.error || finished.error} onRetry={() => { open.reload(); finished.reload() }} />
      {!s ? (
        <PanelSkeleton panels={2} />
      ) : (
        <>
          <div className="td-cards">
            <Card icon="members" tone="blue" label="Team Members" value={people.length || rows.length} note={hasAccess(me, ACCESS.users) ? 'active people' : 'people with work'} />
            <Card icon="active" tone="azure" label="Active Tasks" value={s.open} note={`${s.due_next_7_days ?? 0} due in 7 days`} onClick={() => openDrawer('all', 'Active tasks')} />
            <Card icon="done" tone="teal" label="Completed Tasks" value={byColumn.done ?? 0} note={`${PERIODS.find(([v]) => v === days)[1].toLowerCase()}${s.reviews_done ? ` · +${s.reviews_done} ${s.reviews_done === 1 ? 'review' : 'reviews'}` : ''}`} />
            <Card icon="overdue" tone="red" label="Overdue Tasks" value={s.overdue} note="past their due day" alert={s.overdue > 0} onClick={() => openDrawer('overdue', 'Overdue tasks')} />
            <Card icon="done" tone="green" label="On-Time Completion" value={percent(went.onTimePct)} note={went.onTimePct === null ? 'nothing with a due day finished' : `of ${went.dated} with a due day`} />
            <Card icon="review" tone="orange" label="Avg. Task Duration" value={went.duration} note={server ? 'started to finished' : 'added to finished'} />
            <Card icon="booked" tone="pink" label="Team Utilization" value={booked === null ? '—' : `${booked}%`} note={booked === null ? (hasAccess(me, ACCESS.capacity) ? 'set up Capacity' : 'no capacity access') : 'booked this month'} />
          </div>

          <div className="td-row r1">
            <section className="td-box">
              <header>
                <h2>Team Workload</h2>
                <div className="td-legend">
                  <span><i className="green" /> {booked === null ? 'On time' : 'Allocated'}</span>
                  {booked === null && <span><i className="blue" /> Completed</span>}
                  {booked !== null && <span><i className="blue" /> Available</span>}
                  <span><i className="red" /> {booked === null ? 'Late' : 'Overloaded'}</span>
                </div>
              </header>
              {rows.length === 0 ? <p className="center-note">Nobody has work yet.</p> : (
                <ul className="td-load">
                  {rows.map((r, i) => {
                    const level = loadLevel(r.booked)
                    return (
                      <li key={r.id}>
                        <button type="button" onClick={() => openDrawer('person', named(r), r.id)} title="See their assigned work">
                          <span className={`td-avatar a${i % 5}`} aria-hidden="true">{initials(named(r))}</span>
                          <span className="td-load-name">
                            <strong>{named(r)}</strong>
                            <small>{r.open} {r.open === 1 ? 'task' : 'tasks'}{r.done + r.reviews ? ` · ${r.done + r.reviews} completed${r.reviews ? ` (${r.reviews} ${r.reviews === 1 ? 'review' : 'reviews'})` : ''}` : ''}{r.now ? ` · Now: ${r.now.title}` : ''}</small>
                          </span>
                          <span className="td-meter" aria-hidden="true">
                            {r.booked !== null ? (
                              <>
                                <span style={{ width: `${Math.min(r.booked, 100)}%`, background: level.key === 'over' ? STATUS_COLOR.blocked : STATUS_COLOR.done }} />
                                <span style={{ width: `${Math.max(0, 100 - r.booked)}%`, background: STATUS_COLOR.in_progress }} />
                              </>
                            ) : (
                              <>
                                <span style={{ width: `${((r.open - r.overdue) / maxOpen) * 100}%`, background: STATUS_COLOR.done }} />
                                <span style={{ width: `${(r.overdue / maxOpen) * 100}%`, background: STATUS_COLOR.blocked }} />
                                <span style={{ width: `${((r.done + r.reviews) / maxOpen) * 100}%`, background: STATUS_COLOR.in_progress }} />
                              </>
                            )}
                          </span>
                          <span className="td-load-pct">{r.booked !== null ? `${Math.round(r.booked)}%` : r.open}</span>
                          {level
                            ? <span className={`td-pill ${level.key}`}>{level.label}</span>
                            : <span className={`td-pill ${r.overdue ? 'over' : r.open || r.done || r.reviews ? 'normal' : 'idle'}`}>{r.overdue ? `${r.overdue} late` : r.open ? 'On time' : r.done || r.reviews ? 'All done' : 'No tasks'}</span>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section className="td-box">
              <header><h2>Task Status Overview</h2></header>
              <Donut total={s.open} parts={donut} />
            </section>

            <section className="td-box">
              <header><h2>Tasks by Priority</h2><span className="td-sub">open now</span></header>
              <PriorityBars counts={s.by_priority} />
            </section>
          </div>

          <div className="td-row r2">
            <section className="td-box">
              <header>
                <h2>Current Work Units / Projects</h2>
                {hasAccess(me, ACCESS.projects) && <Link to="/projects">View All</Link>}
              </header>
              <ErrorBanner error={projects.error} onRetry={projects.reload} />
              {!hasAccess(me, ACCESS.projects) ? <p className="center-note">You can’t see projects.</p> : running.length === 0 ? <p className="center-note">No running projects for this team.</p> : (
                <div className="td-scroll">
                  <table className="td-table">
                    <thead><tr><th>Project / Work Unit</th><th>Client</th><th>Progress</th><th>Due Date</th><th>Health</th></tr></thead>
                    <tbody>
                      {running.map((p) => (
                        <tr key={p.id}>
                          <td><Link to={`/projects/${p.id}`}>{p.name}</Link></td>
                          <td>{p.client ? names.customerName(p.client) : 'Internal'}</td>
                          <td>
                            <span className="td-progress">
                              <span className="td-meter"><span style={{ width: `${Math.round(p.progress_pct)}%`, background: p.health === 'green' ? STATUS_COLOR.done : p.health === 'amber' ? STATUS_COLOR.in_review : STATUS_COLOR.in_progress }} /></span>
                              {Math.round(p.progress_pct)}%{p.ongoing ? ' · This month' : ''}
                            </span>
                          </td>
                          <td>{p.ongoing && !p.planned_end ? 'Ongoing' : p.planned_end ? formatDay(p.planned_end) : '—'}</td>
                          <td><span className={`td-pill health-${p.health}`}>{HEALTH_LABELS[p.health] ?? p.health}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="td-box">
              <header><h2>Workflow Stage Distribution</h2></header>
              {stages.length === 0 ? <p className="center-note">No tasks running on a workflow.</p> : (
                <ul className="td-stages">
                  {stages.map((x, i) => (
                    <li key={x.key}>
                      <span>{x.label}</span>
                      <span className="td-meter"><span style={{ width: `${(x.value / maxStage) * 75}%`, background: STAGE_COLORS[i % STAGE_COLORS.length] }} /></span>
                      <strong>{x.value}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="td-box">
              <header><h2>Team Performance</h2></header>
              <div className="td-perf">
                <Perf tone="green" icon="done" label="On-Time Completion" value={went.onTimePct === null ? null : `${went.onTimePct}%`} />
                <Perf tone="gold" icon="star" label="Quality Rating" value={went.rating === null ? null : `${went.rating} / 5`} />
                <Perf tone="red" icon="loop" label="Rework Rate" value={went.reworkPct === null ? null : `${went.reworkPct}%`} />
                <Perf tone="purple" icon="booked" label="Utilization" value={booked === null ? null : `${booked}%`} />
              </div>
              <p className="td-note">
                “—”: nothing to measure yet.
                {server ? ' Quality rating is the average review rating given in the period.' : ' Quality rating needs access to performance figures, for one team at a time.'}
              </p>
            </section>
          </div>

          <div className="td-row r3">
            <section className="td-box">
              <header>
                <h2>Assigned Work <span className="td-count">{work.length}</span></h2>
                <div className="td-tabs" role="tablist">
                  {[['all', 'All'], ['today', 'Today'], ['late', 'Overdue']].map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={view === key} className={view === key ? 'on' : ''} onClick={() => setView(key)}>{label}</button>
                  ))}
                </div>
              </header>
              {work.length === 0 ? <p className="center-note">{view === 'all' ? 'No work is assigned.' : 'Nothing here.'}</p> : (
                <div className="td-scroll tall">
                  <table className="td-table">
                    <thead><tr><th>#</th><th>Task Name</th><th>Project</th><th>Assignee</th><th>Priority</th><th>Due</th><th>Status</th></tr></thead>
                    <tbody>
                      {work.map((t, i) => (
                        <tr key={t.id} className="clickable" onClick={() => openDrawer('one', t.title, t.id)}>
                          <td>{i + 1}</td>
                          <td>
                            <button type="button" className="td-task" onClick={(e) => { e.stopPropagation(); openDrawer('one', t.title, t.id) }}>{t.title}</button>
                            <small>
                              {t.code}
                              {t.checklist?.length ? ` · ${t.checklist.filter((c) => c.done).length}/${t.checklist.length} steps` : ''}
                            </small>
                          </td>
                          <td>{aboutOf(t)}</td>
                          <td>{names.personName(t.assignee)}</td>
                          <td><span className="td-prio" style={{ color: PRIORITY_COLOR[t.priority], background: `${PRIORITY_COLOR[t.priority]}1f` }} title={TASK_PRIORITY_LABELS[t.priority]}>{t.priority.toUpperCase()}</span></td>
                          <td className={isLate(t) ? 'td-late' : ''}>{t.due_at ? formatDay(t.due_at) : '—'}</td>
                          <td><span className={`td-status s-${columnOf(t)}`}>{TASK_STATUS_LABELS[t.status] ?? OPEN_COLUMNS.find(([k]) => k === columnOf(t))?.[1]}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="td-box">
              <header><h2>Recent Team Activities</h2><Link to="/tasks">View All</Link></header>
              {teamActivity.data ? (
                teamActivity.data.data.length === 0 ? <p className="center-note">Nothing yet.</p> : (
                  <ul className="td-feed">
                    {teamActivity.data.data.map((item, i) => {
                      const who = item.actor ? item.actor.name || names.personName(item.actor) : 'FBOS'
                      return (
                        <li key={item.id}>
                          <Link to={`/tasks/${item.task?.id}`}>
                            <span className={`td-avatar small a${i % 5}`} aria-hidden="true">{initials(who)}</span>
                            <span className="td-feed-text">{activityText(item, (ref) => ref?.name || names.personName(ref), (st) => TASK_STATUS_LABELS[st] ?? st)}</span>
                            <small>{timeAgo(item.at)}</small>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )
              ) : changes.length === 0 ? <p className="center-note">Nothing yet.</p> : (
                <ul className="td-feed">
                  {changes.map((t, i) => {
                    const who = t.assignee ? names.personName(t.assignee) : 'Unassigned'
                    return (
                      <li key={t.id}>
                        <button type="button" onClick={() => openDrawer('one', t.title, t.id)}>
                          <span className={`td-avatar small a${i % 5}`} aria-hidden="true">{initials(who)}</span>
                          <span className="td-feed-text"><strong>{who}</strong> · “{t.title}” is {(TASK_STATUS_LABELS[t.status] ?? t.status).toLowerCase()}</span>
                          <small>{timeAgo(t.updated_at)}</small>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <div className="td-column">
              <section className="td-box td-alerts-box">
                <header>
                  <h2>
                    Alerts &amp; Blockers
                    {alerts.length > 0 && <span className="td-count">{alerts.length}</span>}
                  </h2>
                  {alerts.length > 0 && (
                    <button type="button" className="td-head-link" onClick={() => openDrawer('alerts', 'Alerts & Blockers')}>
                      View all
                    </button>
                  )}
                </header>
                {(s.overdue > 0 || blocked.length > 0 || s.unassigned > 0) && (
                  <div className="td-alert-summary">
                    {blocked.length > 0 && (
                      <button type="button" className="td-alert-pill critical" onClick={() => openDrawer('blocked', 'Blocked tasks')}>
                        {blocked.length} blocked
                      </button>
                    )}
                    {s.overdue > 0 && (
                      <button type="button" className="td-alert-pill critical" onClick={() => openDrawer('overdue', 'Overdue tasks')}>
                        {s.overdue} overdue
                      </button>
                    )}
                    {s.unassigned > 0 && (
                      <button type="button" className="td-alert-pill warn" onClick={() => openDrawer('unassigned', 'Not given to anyone')}>
                        {s.unassigned} unassigned
                      </button>
                    )}
                  </div>
                )}
                <ul className="td-alerts">
                  {alerts.length === 0 ? (
                    <li className="ok"><span>Nothing is stuck in {unitName}.</span></li>
                  ) : (
                    visibleAlerts.map(({ task: t, tone, tag }) => (
                      <li key={t.id} className={tone}>
                        <button type="button" onClick={() => openDrawer('one', t.title, t.id)}>
                          <span className="td-alert-main">
                            <span className="td-alert-title">{t.title}</span>
                            <span className="td-alert-meta">
                              {t.assignee ? names.personName(t.assignee) : 'Unassigned'}
                              {t.due_at ? ` · due ${formatDay(t.due_at)}` : ''}
                            </span>
                          </span>
                          <span className={`td-alert-tag ${tone}`}>{tag}</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
                {alerts.length > ALERT_PREVIEW && (
                  <button
                    type="button"
                    className="td-alerts-more"
                    onClick={() => openDrawer('alerts', 'Alerts & Blockers')}
                  >
                    Show all
                  </button>
                )}
              </section>
              <section className="td-box">
                <header><h2>Quick Actions</h2></header>
                <div className="td-actions">
                  {hasAccess(me, ACCESS.manageTasks) && <Link className="td-action blue" to="/tasks/new"><Icon name="plus" size={24} />Create Task</Link>}
                  {hasAccess(me, ACCESS.manageTasks) && <button type="button" className="td-action green" onClick={() => openDrawer('unassigned', 'Not given to anyone')}><Icon name="assign" size={24} />Assign Task</button>}
                  {hasAccess(me, ACCESS.projects) && <Link className="td-action purple" to="/projects"><Icon name="layers" size={24} />Work Units</Link>}
                  {hasAccess(me, ACCESS.insights) && <Link className="td-action orange" to="/insights"><Icon name="chart" size={24} />Team Reports</Link>}
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      {drawer && (
        <TeamDrawer
          orgId={orgId}
          names={names}
          title={drawer.title}
          reportUserId={drawer.kind === 'person' ? drawer.id : null}
          initialTaskId={drawer.kind === 'one' ? drawer.id : null}
          tasks={drawer.kind === 'one' ? tasks.filter((t) => t.id === drawer.id) : pickTasks(tasks, drawer.kind === 'person' ? { kind: 'person', id: drawer.id } : { kind: drawer.kind })}
          onClose={closeDrawer}
        />
      )}
    </div>
  )
}
