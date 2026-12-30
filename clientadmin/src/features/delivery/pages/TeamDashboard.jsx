import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '@/features/delivery/team-dashboard.css'
import { projectsApi, tasksApi, teamApi } from '@/features/delivery/api.js'
import DepartmentTimeLimits from '@/features/delivery/components/DepartmentTimeLimits.jsx'
import TeamDrawer from '@/features/delivery/components/TeamDrawer.jsx'
import TeamDashboardOverview from '@/features/delivery/components/TeamDashboardOverview.jsx'
import DepartmentKpis from '@/features/management/components/DepartmentKpis.jsx'
import { Card, PRIORITY_COLOR, Perf, STATUS_COLOR, initials } from '@/features/delivery/components/DashboardParts.jsx'
import {
  DEPARTMENT_PERIODS,
  DEPARTMENT_TABS,
  loadLevel,
  periodRange,
  rollupWorkloadByChild,
  subtreeIds,
  workloadRowsFromStats,
} from '@/features/delivery/departmentDashboard.js'
import { activityText, fromPerformance, hoursText } from '@/features/delivery/personReport.js'
import { timeAgo } from '@/features/delivery/teamDashboard.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { HEALTH_LABELS, OPEN_TASK_STATUSES, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, formatDay } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { BarList, ChartCard, ColumnChart, SERIES, StackedRows } from '@/shared/components/Charts.jsx'
import { Row, Section } from '@/shared/components/DashboardGrid.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

const COLUMN_COLORS = {
  todo: SERIES[0],
  in_progress: SERIES[1],
  in_review: SERIES[3],
  blocked: '#d03b3b',
  on_hold: '#94a3b8',
}
const WORK_KEYS = [
  { key: 'in_progress', label: 'In progress', color: COLUMN_COLORS.in_progress },
  { key: 'todo', label: 'To do', color: COLUMN_COLORS.todo },
  { key: 'in_review', label: 'In review', color: COLUMN_COLORS.in_review },
  { key: 'blocked', label: 'Blocked', color: COLUMN_COLORS.blocked },
  { key: 'on_hold', label: 'On hold', color: COLUMN_COLORS.on_hold },
]
const OVERVIEW_TAB = { key: 'overview', label: 'Overview' }
const dayShort = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })

export default function TeamDashboard() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const [params, setParams] = useSearchParams()
  const [periodKey, setPeriodKey] = useState('this_month')
  const [customRange, setCustomRange] = useState(() => {
    const base = periodRange('this_month')
    return { from: base.from, to: base.to }
  })

  const own = [me?.home_unit, ...(me?.teams ?? [])].filter(Boolean)
  const units = useMemo(() => (names.units ?? []).filter((u) => u.status !== 'inactive'), [names.units])
  const options = units.length ? units : own
  const wanted = params.get('unit') || params.get('team')
  const unitId = options.some((u) => u.id === wanted)
    ? wanted
    : options.find((u) => u.id === me?.home_unit?.id)?.id ?? options[0]?.id
  const unit = options.find((u) => u.id === unitId)
  const unitName = unit?.name ?? 'Department'
  const parentName = unit?.parent_id ? units.find((u) => u.id === unit.parent_id)?.name : null

  const canReadKpis = hasAccess(me, ACCESS.kpiResults)
  // Overview (the team dashboard: every task of the unit, linked to its pages) opens first; Workload,
  // Time limits and KPIs read delivery's and management's own totals.
  const visibleTabs = useMemo(
    () => [OVERVIEW_TAB, ...DEPARTMENT_TABS, ...(canReadKpis ? [{ key: 'kpis', label: 'KPIs' }] : [])],
    [canReadKpis],
  )
  const requestedTab = params.get('tab')
  const tab = visibleTabs.some((t) => t.key === requestedTab) ? requestedTab : OVERVIEW_TAB.key
  const range = useMemo(() => periodRange(periodKey, customRange), [periodKey, customRange])
  const periodLabel = DEPARTMENT_PERIODS.find((p) => p.key === periodKey)?.label ?? 'This month'

  const updateParams = useCallback(
    (patch) => {
      const next = new URLSearchParams(params)
      next.delete('team')
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v)
        else next.delete(k)
      }
      setParams(next, { replace: true })
    },
    [params, setParams],
  )

  const [drawer, setDrawer] = useState(null) // { title, query?, initialTaskId?, reportUserId? }
  const closeDrawer = useCallback(() => setDrawer(null), [])
  const enabled = Boolean(orgId && unitId)

  const unitIds = useMemo(() => (unitId ? subtreeIds(units, unitId) : []), [units, unitId])
  const unitIdSet = useMemo(() => new Set(unitIds), [unitIds])

  const taskStats = useQuery(
    ['tasks', orgId, 'stats', { unitId, doneDays: range.doneDays, weeks: range.weeks }],
    ({ signal }) =>
      tasksApi.stats(orgId, range.weeks, {
        unitId,
        includeSubUnits: true,
        doneDays: range.doneDays,
        signal,
      }),
    { enabled: enabled && tab === 'workload', keepPrevious: true },
  )
  const canPerf = hasAccess(me, ACCESS.performance)
  const teamPerf = useQuery(
    ['task-performance', orgId, { unit: unitId, subUnits: true, from: range.from, to: range.to }],
    ({ signal }) =>
      tasksApi.performance(
        orgId,
        { owning_unit_id: unitId, include_sub_units: true, from: range.from, to: range.to },
        { signal },
      ),
    { enabled: enabled && tab === 'workload' && canPerf, keepPrevious: true },
  )
  const members = useQuery(
    ['team-members', orgId, unitId],
    ({ signal }) => teamApi.members(orgId, unitId, { signal }),
    { enabled: enabled && (tab === 'workload' || tab === 'kpis') && hasAccess(me, ACCESS.users) },
  )
  const utilization = useQuery(
    ['team-utilization', orgId, unitId, range.from, range.to],
    ({ signal }) => teamApi.utilization(orgId, { unitId, from: range.from, to: range.to }, { signal }),
    { enabled: enabled && tab === 'workload' && hasAccess(me, ACCESS.capacity), keepPrevious: true },
  )
  const projectStats = useQuery(
    ['work-units-stats', orgId],
    ({ signal }) => projectsApi.stats(orgId, { signal }),
    { enabled: enabled && tab === 'workload' && hasAccess(me, ACCESS.projects) },
  )
  const teamActivity = useQuery(
    ['task-activity', orgId, { unit: unitId }],
    ({ signal }) => tasksApi.activity(orgId, { owning_unit_id: unitId, limit: 8 }, { signal }),
    { enabled: enabled && tab === 'workload' && canPerf },
  )
  const timeLimits = useQuery(
    ['tasks', orgId, 'time-limits', { unitId, from: range.from, to: range.to }],
    ({ signal }) =>
      tasksApi.timeLimits(
        orgId,
        { owning_unit_id: unitId, include_sub_units: true, from: range.from, to: range.to },
        { signal },
      ),
    { enabled: enabled && tab === 'time-limits', keepPrevious: true },
  )

  const reloadStats = taskStats.reload
  useEffect(() => {
    if (tab !== 'workload') return undefined
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reloadStats()
    }, 60000)
    return () => clearInterval(timer)
  }, [tab, reloadStats])

  if (!unitId) {
    return (
      <div className="panel center-note">
        {names.units === null && hasAccess(me, ACCESS.orgUnits)
          ? <PanelSkeleton />
          : 'You are not in any team yet. Ask an administrator to add you to one.'}
      </div>
    )
  }

  const s = taskStats.data
  const people = members.data ?? []
  const personRows = s ? workloadRowsFromStats(people, s.people ?? [], utilization.data?.data ?? []) : []
  const named = (row) => row.name || names.personName({ id: row.id })
  const childRows = s ? rollupWorkloadByChild(units, unitId, unitName, s.units ?? []) : []
  const server = teamPerf.data ? fromPerformance(teamPerf.data) : null
  const bookedTotal = utilization.data?.totals?.planned_pct
  const booked = bookedTotal === null || bookedTotal === undefined ? null : Math.round(bookedTotal)
  const runningProjects = (projectStats.data?.running_projects ?? []).filter((p) => unitIdSet.has(p.owning_unit_id))
  const byColumn = Object.fromEntries((s?.by_column ?? []).map((b) => [b.key, b.count]))
  const percent = (v) => (v === null || v === undefined ? '—' : `${v}%`)

  const weeklyCategories = (s?.weekly ?? []).map((w) => {
    const d = new Date(`${w.week_start}T00:00:00`)
    return { key: w.week_start, label: dayShort.format(d), title: `Week of ${dayShort.format(d)}` }
  })
  const weeklySeries = [
    { label: 'Created', color: SERIES[0], values: (s?.weekly ?? []).map((w) => w.created) },
    { label: 'Completed', color: SERIES[2], values: (s?.weekly ?? []).map((w) => w.completed) },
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
          <h1>Department Dashboard</h1>
          <p>
            {unitName}
            {unitIds.length > 1 ? ` and ${unitIds.length - 1} ${unitIds.length === 2 ? 'unit' : 'units'} under it` : ''}
            {tab !== 'kpis' && (
              <>
                <span>|</span> {periodLabel} ({range.from} to {range.to})
              </>
            )}
          </p>
        </div>
        <div className="td-head-tools">
          <OrgSwitcher />
          {options.length > 1 && (
            <select aria-label="Department or team" id="team-pick" value={unitId} onChange={(e) => updateParams({ unit: e.target.value })}>
              {options.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          {tab !== 'kpis' && (
            <>
              <select aria-label="Period" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)}>
                {DEPARTMENT_PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              {periodKey === 'custom' && (
                <>
                  <input
                    type="date"
                    aria-label="From date"
                    value={customRange.from}
                    max={customRange.to}
                    onChange={(e) => setCustomRange((prev) => ({ ...prev, from: e.target.value }))}
                  />
                  <input
                    type="date"
                    aria-label="To date"
                    value={customRange.to}
                    min={customRange.from}
                    onChange={(e) => setCustomRange((prev) => ({ ...prev, to: e.target.value }))}
                  />
                </>
              )}
            </>
          )}
        </div>
      </div>

      <div className="td-page-tabs">
        <div className="version-tabs" role="tablist" aria-label="Dashboard sections">
          {visibleTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={tab === t.key ? 'version-tab active' : 'version-tab'}
              onClick={() => updateParams({ tab: t.key === OVERVIEW_TAB.key ? null : t.key })}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'workload' && s && s.unassigned > 0 && (
          <button
            type="button"
            className="btn secondary small-btn"
            onClick={() =>
              setDrawer({
                title: 'Unassigned tasks',
                query: { owning_unit_id: unitId, include_sub_units: true, unassigned: true, status: OPEN_TASK_STATUSES },
              })
            }
          >
            {s.unassigned} unassigned
          </button>
        )}
      </div>

      {tab === OVERVIEW_TAB.key ? (
        <TeamDashboardOverview
          orgId={orgId}
          me={me}
          names={names}
          units={units}
          unitId={unitId}
          unitName={unitName}
          range={range}
          periodLabel={periodLabel}
        />
      ) : tab === 'kpis' ? (
        <DepartmentKpis
          orgId={orgId}
          units={units}
          unitId={unitId}
          unitName={unitName}
          unitIdSet={unitIdSet}
          membersQuery={members}
          range={range}
          onSelectUnit={(id) => updateParams({ unit: id, tab: 'kpis' })}
        />
      ) : tab === 'time-limits' ? (
        <DepartmentTimeLimits
          query={timeLimits}
          units={units}
          unitId={unitId}
          unitName={unitName}
          names={names}
          onSelectUnit={(id) => updateParams({ unit: id, tab: 'time-limits' })}
        />
      ) : (
        <>
          <ErrorBanner error={taskStats.error} onRetry={taskStats.reload} />
          {!s ? (
            <PanelSkeleton panels={2} />
          ) : (
            <>
              <div className="td-cards">
                <Card
                  icon="members"
                  tone="blue"
                  label="Members"
                  value={people.length || personRows.length}
                  note={hasAccess(me, ACCESS.users) ? 'active people' : 'people with work'}
                />
                <Card
                  icon="active"
                  tone="azure"
                  label="Active Tasks"
                  value={s.open}
                  note={`${s.due_next_7_days ?? 0} due in 7 days`}
                  onClick={() =>
                    setDrawer({
                      title: `Active tasks · ${unitName}`,
                      query: { owning_unit_id: unitId, include_sub_units: true, status: OPEN_TASK_STATUSES },
                    })
                  }
                />
                <Card
                  icon="done"
                  tone="teal"
                  label="Completed"
                  value={s.completed ?? byColumn.done ?? 0}
                  note={range.endsToday ? periodLabel.toLowerCase() : `${formatDay(range.from)} to today`}
                />
                <Card
                  icon="overdue"
                  tone="red"
                  label="Overdue"
                  value={s.overdue}
                  note="past their due day"
                  alert={s.overdue > 0}
                  onClick={() =>
                    setDrawer({
                      title: `Overdue tasks · ${unitName}`,
                      query: { owning_unit_id: unitId, include_sub_units: true, overdue: true, status: OPEN_TASK_STATUSES },
                    })
                  }
                />
                <Card
                  icon="done"
                  tone="green"
                  label="On-Time Completion"
                  value={percent(server?.onTimePct)}
                  note={
                    !canPerf
                      ? 'needs performance access'
                      : server?.onTimePct === null || server?.onTimePct === undefined
                        ? 'nothing with a due day finished'
                        : `of ${teamPerf.data?.completed_with_due_date ?? 0} with a due day`
                  }
                />
                <Card
                  icon="review"
                  tone="orange"
                  label="Avg. Task Duration"
                  value={server ? hoursText(server.avgHours) : '—'}
                  note={canPerf ? 'started to finished' : 'needs performance access'}
                />
                <Card
                  icon="booked"
                  tone="pink"
                  label="Utilization"
                  value={booked === null ? '—' : `${booked}%`}
                  note={booked === null ? (hasAccess(me, ACCESS.capacity) ? 'set up Capacity' : 'no capacity access') : 'booked in period'}
                />
              </div>

              <Section>
                <Row spans={[7, 5]}>
                  <ChartCard
                    title="Workload by person"
                    subtitle="Click a person to open their tasks"
                    legend={WORK_KEYS}
                    table={{
                      columns: ['Person', 'Open', 'Overdue', 'Done', 'Working on now', 'Booked'],
                      rows: personRows.map((r) => [
                        named(r),
                        r.open,
                        r.overdue,
                        r.done,
                        r.now ? `${r.now.code}: ${r.now.title}` : '—',
                        r.booked === null ? '—' : `${Math.round(r.booked)}%`,
                      ]),
                    }}
                  >
                    <StackedRows
                      keys={WORK_KEYS}
                      rows={personRows.map((r, i) => ({
                        key: r.id,
                        id: r.id,
                        label: named(r),
                        avatar: <span className={`td-avatar a${i % 5}`} aria-hidden="true">{initials(named(r))}</span>,
                        parts: {
                          in_progress: r.inProgress,
                          todo: r.todo,
                          in_review: r.inReview,
                          blocked: r.blocked,
                          on_hold: r.onHold,
                        },
                        overdue: r.overdue,
                        done: r.done,
                        booked: r.booked,
                      }))}
                      aside={[
                        { label: 'Late', render: (r) => (r.overdue ? <span className="td-late">{r.overdue}</span> : <span className="muted">—</span>) },
                        { label: 'Done', render: (r) => (r.done ? r.done : <span className="muted">—</span>) },
                        {
                          label: 'Load',
                          render: (r) => {
                            const lvl = loadLevel(r.booked)
                            return lvl ? <span className={`td-pill ${lvl.key}`}>{Math.round(r.booked)}%</span> : <span className="muted">—</span>
                          },
                        },
                      ]}
                      onRowClick={(r) =>
                        setDrawer({
                          title: r.label,
                          reportUserId: r.id,
                          query: { owning_unit_id: unitId, include_sub_units: true, assignee: r.id, status: OPEN_TASK_STATUSES },
                        })
                      }
                    />
                  </ChartCard>

                  <ChartCard
                    title="Open work by status"
                    subtitle={`${s.open} open · ${s.unassigned} unassigned`}
                    table={{
                      columns: ['Status', 'Tasks'],
                      rows: (s.by_column ?? []).map((b) => [b.label || b.key, b.count]),
                    }}
                  >
                    <BarList
                      fill
                      rows={WORK_KEYS.map((k) => ({
                        key: k.key,
                        label: k.label,
                        value: byColumn[k.key] ?? 0,
                        color: k.color,
                      }))}
                    />
                  </ChartCard>
                </Row>

                <Row spans={[7, 5]}>
                  <ChartCard
                    title="Created vs completed"
                    subtitle="Weekly task flow"
                    legend={[
                      { label: 'Created', color: SERIES[0] },
                      { label: 'Completed', color: SERIES[2] },
                    ]}
                    table={{
                      columns: ['Week', 'Created', 'Completed'],
                      rows: (s.weekly ?? []).map((w) => [w.week_start, w.created, w.completed]),
                    }}
                  >
                    <ColumnChart categories={weeklyCategories} series={weeklySeries} height="fill" />
                  </ChartCard>

                  <ChartCard
                    title="Tasks by priority"
                    subtitle="Open tasks now"
                    table={{
                      columns: ['Priority', 'Open'],
                      rows: ['p1', 'p2', 'p3', 'p4'].map((p) => [
                        TASK_PRIORITY_LABELS[p],
                        (s.by_priority ?? []).find((b) => b.key === p)?.count ?? 0,
                      ]),
                    }}
                  >
                    <BarList
                      fill
                      rows={['p1', 'p2', 'p3', 'p4'].map((p) => ({
                        key: p,
                        label: `${p.toUpperCase()} · ${TASK_PRIORITY_LABELS[p]}`,
                        value: (s.by_priority ?? []).find((b) => b.key === p)?.count ?? 0,
                        color: PRIORITY_COLOR[p],
                      }))}
                    />
                  </ChartCard>
                </Row>

                <Row spans={[7, 5]}>
                  <ChartCard
                    title="Workload by unit"
                    subtitle="Grouped to direct units under this department"
                    legend={WORK_KEYS}
                    table={{
                      columns: ['Unit', 'Open', 'Overdue', 'Done'],
                      rows: childRows.map((u) => [u.name, u.open, u.overdue, u.done_recent]),
                    }}
                  >
                    <StackedRows
                      keys={WORK_KEYS}
                      rows={childRows.map((u) => ({
                        key: u.id,
                        id: u.id,
                        isDirect: u.isDirect,
                        label: u.name,
                        parts: {
                          in_progress: u.in_progress,
                          todo: u.todo,
                          in_review: u.in_review,
                          blocked: u.blocked,
                          on_hold: u.on_hold,
                        },
                        overdue: u.overdue,
                        done: u.done_recent,
                      }))}
                      aside={[
                        { label: 'Late', render: (r) => (r.overdue ? <span className="td-late">{r.overdue}</span> : <span className="muted">—</span>) },
                        { label: 'Done', render: (r) => (r.done ? r.done : <span className="muted">—</span>) },
                        {
                          label: 'Open',
                          render: (r) =>
                            r.isDirect ? (
                              <span className="muted">—</span>
                            ) : (
                              <button
                                type="button"
                                className="td-unit-link"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  updateParams({ unit: r.id })
                                }}
                              >
                                Drill down
                              </button>
                            ),
                        },
                      ]}
                      onRowClick={(r) =>
                        setDrawer({
                          title: r.label,
                          query: {
                            owning_unit_id: r.id,
                            include_sub_units: !r.isDirect,
                            status: OPEN_TASK_STATUSES,
                          },
                        })
                      }
                    />
                  </ChartCard>

                  <ChartCard
                    title="Workflow stages"
                    subtitle="Open tasks in a workflow"
                    table={{
                      columns: ['Stage', 'Open'],
                      rows: (s.by_stage ?? []).map((st) => [st.stage_name, st.count]),
                    }}
                  >
                    <BarList
                      fill
                      emptyText="No tasks running on a workflow."
                      rows={(s.by_stage ?? []).map((st, i) => ({
                        key: st.stage_name,
                        label: st.stage_name,
                        value: st.count,
                        color: SERIES[i % SERIES.length],
                      }))}
                    />
                  </ChartCard>
                </Row>

                <Row spans={[7, 5]}>
                  <section className="panel chart-card">
                    <header className="chart-head">
                      <div>
                        <h3>Running projects</h3>
                        <p className="chart-sub">Projects owned by {unitName} and its sub-units</p>
                      </div>
                      {hasAccess(me, ACCESS.projects) && <Link to="/projects">View all</Link>}
                    </header>
                    <div className="chart-body">
                      <ErrorBanner error={projectStats.error} onRetry={projectStats.reload} />
                      {!hasAccess(me, ACCESS.projects) ? (
                        <p className="chart-empty">You can’t see projects.</p>
                      ) : projectStats.loading && !projectStats.data ? (
                        <PanelSkeleton />
                      ) : runningProjects.length === 0 ? (
                        <p className="chart-empty">No running projects for this unit.</p>
                      ) : (
                        <div className="td-scroll">
                          <table className="td-table">
                            <thead>
                              <tr>
                                <th>Project</th>
                                <th>Progress</th>
                                <th>Due</th>
                                <th>Health</th>
                              </tr>
                            </thead>
                            <tbody>
                              {runningProjects.map((p) => (
                                <tr key={p.id}>
                                  <td><Link to={`/projects/${p.id}`}>{p.name}</Link></td>
                                  <td>
                                    <span className="td-progress">
                                      <span className="td-meter">
                                        <span
                                          style={{
                                            width: `${Math.round(p.progress_pct)}%`,
                                            background: p.health === 'green' ? STATUS_COLOR.done : p.health === 'amber' ? STATUS_COLOR.in_review : STATUS_COLOR.in_progress,
                                          }}
                                        />
                                      </span>
                                      {Math.round(p.progress_pct)}%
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
                    </div>
                  </section>

                  <section className="panel chart-card">
                    <header className="chart-head">
                      <div>
                        <h3>Performance &amp; recent activity</h3>
                        <p className="chart-sub">{canPerf ? `Finished in ${periodLabel.toLowerCase()}` : 'Needs performance access'}</p>
                      </div>
                      <Link to="/tasks">All tasks</Link>
                    </header>
                    <div className="chart-body">
                      <div className="td-perf" style={{ marginBottom: 12 }}>
                        <Perf tone="green" icon="done" label="On-Time" value={server?.onTimePct === null || server?.onTimePct === undefined ? null : `${server.onTimePct}%`} />
                        <Perf tone="gold" icon="star" label="Quality Rating" value={server?.rating === null || server?.rating === undefined ? null : `${server.rating} / 5`} />
                        <Perf tone="red" icon="loop" label="Rework Rate" value={server?.reworkPct === null || server?.reworkPct === undefined ? null : `${server.reworkPct}%`} />
                        <Perf tone="purple" icon="booked" label="Utilization" value={booked === null ? null : `${booked}%`} />
                      </div>
                      {!canPerf ? (
                        <p className="muted small">Recent activity and performance figures need performance read access.</p>
                      ) : teamActivity.data?.data?.length ? (
                        <ul className="td-feed">
                          {teamActivity.data.data.map((item, i) => {
                            const who = item.actor ? item.actor.name || names.personName(item.actor) : 'Growth Management'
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
                      ) : (
                        <p className="muted small">No recent activity for this unit yet.</p>
                      )}
                    </div>
                  </section>
                </Row>
              </Section>
            </>
          )}
        </>
      )}

      {drawer && (
        <TeamDrawer
          orgId={orgId}
          names={names}
          title={drawer.title}
          reportUserId={drawer.reportUserId ?? null}
          initialTaskId={drawer.initialTaskId ?? null}
          query={drawer.query ?? null}
          onClose={closeDrawer}
        />
      )}
    </div>
  )
}
