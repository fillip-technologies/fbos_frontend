import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import Scorecard from '@/features/management/pages/Scorecard.jsx'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import {
  BudgetBar,
  count,
  hours,
  KpiChip,
  money,
  pct,
  ProgressBar,
  RAG,
  Scoreboard,
  Stat,
  WORK_STAGES,
  WorkBar,
} from '@/features/insights/components.jsx'
import {
  add,
  avgProgress,
  budgetUse,
  kpiRag,
  kpiScore,
  LEVELS,
  RANGES,
  rollupByLevel,
  unitTree,
  useInsightQueries,
} from '@/features/insights/data.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { BarList, ChartCard, ColumnChart, LineChart, Ring, SERIES, StackedRows, STATUS } from '@/shared/components/Charts.jsx'
import '@/features/insights/insights.css'
import { Row, Section } from '@/shared/components/DashboardGrid.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

const monthShort = new Intl.DateTimeFormat(undefined, { month: 'short' })
const monthLong = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })
const dayShort = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const monthOf = (key) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1)

// Everything grouped by branch, department, team or person: who has what work, how far the
// projects are, how much budget each unit has used, how its KPIs stand and how much it put out.
export default function Insights() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const canScorecard = hasAccess(user, ACCESS.scorecard)
  const tab = canScorecard && params.get('tab') === 'scorecard' ? 'scorecard' : 'performance'
  const setTab = (next) => setParams(next === 'performance' ? {} : { tab: next }, { replace: true })

  const [level, setLevel] = useState('department')
  const [range, setRange] = useState('quarter')
  const q = useInsightQueries(orgId, {
    range,
    need: tab === 'scorecard'
      ? { units: false, tasks: false, projects: false, time: false, budgets: false, workforce: false, kpis: false }
      : {},
  })
  const names = useDeliveryNames(orgId)
  const tree = useMemo(() => unitTree(q.units.data ?? []), [q.units.data])
  const hasUnits = (q.units.data ?? []).length > 0
  const shownLevel = hasUnits ? level : 'person'
  const levelInfo = LEVELS.find((l) => l.key === shownLevel)

  const rows = useMemo(() => buildRows(shownLevel, q, tree, names), [shownLevel, q, tree, names])
  const parts = q
  const loadingFirst = [parts.tasks, parts.projects, parts.time, parts.budgets, parts.workforce].some((x) => x.loading) && rows.length === 0
  const parts_ = [['work', parts.tasks], ['projects', parts.projects], ['hours', parts.time], ['budgets', parts.budgets], ['people', parts.workforce], ['KPIs', parts.kpis], ['company structure', parts.units]]
  const failedParts = parts_.filter(([, x]) => x.error && !x.data)
  const failed = failedParts[0]?.[1]
  const currency = parts.budgets.data?.currency || 'INR'
  const isUnit = shownLevel !== 'person'
  const maxOpen = Math.max(1, ...rows.map((r) => r.work?.open ?? 0))

  const columns = [
    {
      key: 'name',
      label: levelInfo.label,
      sort: (r) => r.label.toLowerCase(),
      render: (r) =>
        r.link ? (
          <Link to={r.link} className="ins-name">
            <span className={`mini-avatar${r.id ? '' : ' none'}`}>{r.badge}</span>
            {r.label}
          </Link>
        ) : (
          <span className="ins-name muted">
            <span className="mini-avatar none">–</span>
            {r.label}
          </span>
        ),
    },
    isUnit && parts.workforce.data && { key: 'people', label: 'People', align: 'right', sort: (r) => r.people, render: (r) => (r.people ? count(r.people) : <span className="muted">—</span>) },
    parts.tasks.data && { key: 'open', label: 'Open work', sort: (r) => r.work?.open ?? 0, render: (r) => <WorkBar work={r.work} max={maxOpen} /> },
    parts.tasks.data && { key: 'done', label: `Done · ${parts.range.days} d`, align: 'right', sort: (r) => r.work?.done_recent ?? 0, render: (r) => (r.work?.done_recent ? <span className="flag good">✓ {count(r.work.done_recent)}</span> : <span className="muted">—</span>) },
    parts.tasks.data && { key: 'late', label: 'Late', align: 'right', sort: (r) => r.work?.overdue ?? 0, render: (r) => (r.work?.overdue ? <span className="flag bad">▲ {count(r.work.overdue)}</span> : <span className="muted">—</span>) },
    parts.projects.data && {
      key: 'projects',
      label: isUnit ? 'Project completion' : 'Projects they run',
      sort: (r) => avgProgress(r.projects),
      render: (r) =>
        r.projects?.running ? (
          <span className="ins-proj">
            <ProgressBar value={avgProgress(r.projects)} label="Average completion" />
            <span className="muted small">{count(r.projects.running)} running{r.projects.late ? ` · ${count(r.projects.late)} late` : ''}</span>
          </span>
        ) : (
          <span className="muted">—</span>
        ),
    },
    isUnit && parts.budgets.data && { key: 'budget', label: 'Budget used', sort: (r) => budgetUse(r.budget), render: (r) => (r.budget?.count ? <BudgetBar actual={r.budget.actual} approved={r.budget.approved} currency={currency} /> : <span className="muted">—</span>) },
    parts.kpis.data && { key: 'kpi', label: 'KPIs', sort: (r) => kpiScore(r.kpi), render: (r) => <KpiChip score={kpiScore(r.kpi)} count={r.kpi?.count} /> },
    parts.time.data && { key: 'hours', label: 'Hours', align: 'right', sort: (r) => r.time?.minutes ?? 0, render: (r) => (r.time?.minutes ? <span title={`${hours(r.time.billable)} billable`}>{hours(r.time.minutes)}</span> : <span className="muted">—</span>) },
  ].filter(Boolean)

  const top = (fn, k = 10) => [...rows].filter(fn).slice(0, k)

  return (
    <div className="insights">
      <div className="page-head">
        <div>
          <h1>Insights</h1>
          <p className="muted small">Work, projects, budgets, KPIs and output — by branch, department, team and person.</p>
        </div>
        {tab === 'scorecard' && <div className="row-actions"><OrgSwitcher /></div>}
      </div>

      {canScorecard && (
        <div className="version-tabs" role="tablist" aria-label="Insights views" style={{ marginBottom: 16 }}>
          <button type="button" role="tab" aria-selected={tab === 'performance'} className={`version-tab${tab === 'performance' ? ' active' : ''}`} onClick={() => setTab('performance')}>
            Performance
          </button>
          <button type="button" role="tab" aria-selected={tab === 'scorecard'} className={`version-tab${tab === 'scorecard' ? ' active' : ''}`} onClick={() => setTab('scorecard')}>
            Scorecard
          </button>
        </div>
      )}

      {tab === 'scorecard' ? (
        <Scorecard embedded />
      ) : (
        <>
          <div className="overview-filters">
        <OrgSwitcher />
        <div className="segmented" role="group" aria-label="Group by">
          {LEVELS.map((l) => (
            <button
              key={l.key}
              type="button"
              className={shownLevel === l.key ? 'active' : ''}
              aria-pressed={shownLevel === l.key}
              disabled={!hasUnits && l.key !== 'person'}
              onClick={() => setLevel(l.key)}
            >
              {l.plural}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button key={r.key} type="button" className={range === r.key ? 'active' : ''} aria-pressed={range === r.key} onClick={() => setRange(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      {!hasUnits && !parts.units.loading && <div className="alert info">The company structure isn’t available to you, so everything is shown per person.</div>}
      {failedParts.length > 0 && (
        <div className="alert warn ins-failed" role="status" title={failed.error?.message}>
          <span>
            <strong>Some figures couldn’t be loaded:</strong> {failedParts.map(([name]) => name).join(', ')}. The rest is shown below.
          </span>
          <button type="button" className="btn secondary small-btn" onClick={() => failedParts.forEach(([, x]) => x.reload())}>Try again</button>
        </div>
      )}

      <Health q={parts} currency={currency} />

      <Attention rows={rows} levelInfo={levelInfo} currency={currency} />

      {isUnit && parts.budgets.data && (
        <Section
          title="Budget"
          sub={`${parts.budgets.data.fiscal_year_code} · ${money(parts.budgets.data.actual, currency)} spent of ${money(parts.budgets.data.approved, currency)} approved`}
        >
          <BudgetCards data={parts.budgets.data} rows={rows} levelInfo={levelInfo} />
        </Section>
      )}

      {parts.kpis.data && (
        <Section title="KPIs" sub={parts.kpis.data.period ? `${parts.kpis.data.period.name} · ${count(parts.kpis.data.results.length)} results` : 'No planning period covers today'}>
          <KpiCards data={parts.kpis.data} rows={rows} levelInfo={levelInfo} tree={tree} names={names} />
        </Section>
      )}

      {parts.projects.data && (
        <Section title="Projects" sub={`${count(parts.projects.data.running)} running · ${pct(parts.projects.data.average_progress_pct)} done on average · ${count(parts.projects.data.late)} late`}>
          <Row spans={[5, 7]}>
            <ChartCard
              key="completion"
              title={`Completion by ${levelInfo.label.toLowerCase()}`}
              subtitle="Average completion of their running projects"
              table={{ columns: [levelInfo.label, 'Running', 'Completion', 'Late'], rows: top((r) => r.projects?.running, 50).map((r) => [r.label, count(r.projects.running), pct(avgProgress(r.projects)), count(r.projects.late)]) }}
            >
              <BarList
                fill
                format={pct}
                rows={top((r) => r.projects?.running).sort((a, b) => avgProgress(b.projects) - avgProgress(a.projects)).map((r) => ({ key: r.key, label: r.label, value: avgProgress(r.projects), sub: `${count(r.projects.running)} running`, tipLabel: 'Average completion' }))}
                emptyText="No running projects."
              />
            </ChartCard>
            <ProjectList key="list" data={parts.projects.data} tree={tree} names={names} />
          </Row>
        </Section>
      )}

      {(parts.time.data || parts.tasks.data) && (
        <Section title="Output" sub={`Hours recorded and work finished · ${RANGES.find((r) => r.key === range)?.label.toLowerCase()}`}>
          <Row>
            {parts.time.data && (
              <ChartCard
                key="hours"
                title={`Hours by ${levelInfo.label.toLowerCase()}`}
                subtitle={`${hours(parts.time.data.minutes)} recorded · ${pct(parts.time.data.minutes ? (parts.time.data.billable_minutes / parts.time.data.minutes) * 100 : null)} billable`}
                legend={[{ label: 'Billable', color: SERIES[0] }, { label: 'Not billable', color: SERIES[1] }]}
                table={{ columns: [levelInfo.label, 'Hours', 'Billable'], rows: top((r) => r.time?.minutes, 50).map((r) => [r.label, hours(r.time.minutes), hours(r.time.billable)]) }}
              >
                <StackedRows
                  format={hours}
                  keys={[{ key: 'billable', label: 'Billable', color: SERIES[0] }, { key: 'other', label: 'Not billable', color: SERIES[1] }]}
                  rows={top((r) => r.time?.minutes)
                    .sort((a, b) => b.time.minutes - a.time.minutes)
                    .map((r) => ({ key: r.key, label: r.label, parts: { billable: r.time.billable, other: r.time.minutes - r.time.billable } }))}
                />
              </ChartCard>
            )}
            {parts.tasks.data && (
              <ChartCard
                key="done"
                title={`Work finished by ${levelInfo.label.toLowerCase()}`}
                subtitle={`Tasks done in the last ${parts.range.days} days, with what is still open`}
                table={{ columns: [levelInfo.label, 'Done', 'Open', 'Late'], rows: top((r) => r.work, 50).map((r) => [r.label, count(r.work.done_recent), count(r.work.open), count(r.work.overdue)]) }}
              >
                <BarList
                  fill
                  format={count}
                  rows={top((r) => r.work?.done_recent).sort((a, b) => b.work.done_recent - a.work.done_recent).map((r) => ({ key: r.key, label: r.label, value: r.work.done_recent, sub: `${count(r.work.open)} open`, tipLabel: 'Tasks done' }))}
                  emptyText="Nothing finished in this period."
                />
              </ChartCard>
            )}
          </Row>
          <Row>
            {parts.tasks.data && (
              <ChartCard
                key="flow"
                title="Created and completed each week"
                subtitle="When completed stays under created, the backlog grows"
                legend={[{ label: 'Created', color: SERIES[0], shape: 'line' }, { label: 'Completed', color: SERIES[1], shape: 'line' }]}
                table={{ columns: ['Week', 'Created', 'Completed'], rows: parts.tasks.data.weekly.map((w) => [dayShort.format(new Date(`${w.week_start}T00:00:00`)), count(w.created), count(w.completed)]) }}
              >
                <LineChart
                  height="fill"
                  format={count}
                  categories={parts.tasks.data.weekly.map((w) => ({ key: w.week_start, label: dayShort.format(new Date(`${w.week_start}T00:00:00`)), title: `Week of ${dayShort.format(new Date(`${w.week_start}T00:00:00`))}` }))}
                  series={[
                    { key: 'created', label: 'Created', color: SERIES[0], values: parts.tasks.data.weekly.map((w) => w.created) },
                    { key: 'completed', label: 'Completed', color: SERIES[1], values: parts.tasks.data.weekly.map((w) => w.completed) },
                  ]}
                />
              </ChartCard>
            )}
            {parts.time.data && (
              <ChartCard
                key="weekly-hours"
                title="Hours recorded each week"
                subtitle={`${hours(parts.time.data.minutes)} in the period`}
                table={{ columns: ['Week', 'Hours', 'Billable'], rows: parts.time.data.by_week.map((w) => [dayShort.format(new Date(`${w.week_start}T00:00:00`)), hours(w.minutes), hours(w.billable_minutes)]) }}
              >
                <ColumnChart
                  height="fill"
                  format={hours}
                  axisFormat={(v) => `${Math.round(v / 60)} h`}
                  categories={parts.time.data.by_week.map((w) => ({ key: w.week_start, label: dayShort.format(new Date(`${w.week_start}T00:00:00`)), title: `Week of ${dayShort.format(new Date(`${w.week_start}T00:00:00`))}` }))}
                  series={[{ key: 'h', label: 'Hours', color: SERIES[0], values: parts.time.data.by_week.map((w) => w.minutes) }]}
                />
              </ChartCard>
            )}
          </Row>
        </Section>
      )}


      <section className="panel ins-board-panel">
        <div className="chart-head">
          <div>
            <h3>{levelInfo.plural} at a glance</h3>
            <p className="chart-sub">
              Open work by stage ({WORK_STAGES.map((s) => s.label.toLowerCase()).join(', ')}), work finished in the period, project completion
              {isUnit ? ', budget spent against approved' : ''}, KPI achievement and hours recorded. Select a name to open its page.
            </p>
          </div>
        </div>
        {loadingFirst ? <PanelSkeleton lines={5} /> : <Scoreboard rows={rows} columns={columns} initialSort={{ key: columns.find((c) => c.key === 'open') ? 'open' : 'name', dir: -1 }} />}
      </section>
        </>
      )}
    </div>
  )
}

// ---------- Rows of the scoreboard ----------
function buildRows(level, q, tree, names) {
  const tasks = q.tasks.data
  const projects = q.projects.data
  const time = q.time.data
  const budgets = q.budgets.data
  const workforce = q.workforce.data
  const kpiResults = q.kpis.data?.results ?? []

  if (level === 'person') {
    const ids = new Set()
    for (const p of tasks?.people ?? []) if (p.user_id) ids.add(p.user_id)
    for (const t of time?.by_user ?? []) if (t.user_id) ids.add(t.user_id)
    for (const r of kpiResults) if (r.scope?.user_id) ids.add(r.scope.user_id)
    for (const p of projects?.running_projects ?? []) if (p.manager_user_id) ids.add(p.manager_user_id)
    let unnamed = 0
    return [...ids].map((id) => {
      const known = names.personName(id)
      const label = known && known !== '—' ? known : `Person ${++unnamed}`
      const managed = (projects?.running_projects ?? []).filter((p) => p.manager_user_id === id)
      return {
        key: id,
        id,
        label,
        badge: label[0],
        link: `/users/${id}`,
        work: tasks?.people.find((p) => p.user_id === id),
        time: add.time(undefined, time?.by_user.find((t) => t.user_id === id)),
        kpi: kpiResults.filter((r) => r.scope?.user_id === id).reduce((acc, r) => add.kpi(acc, r), add.kpi()),
        projects: managed.length
          ? {
              running: managed.length,
              progressSum: managed.reduce((s, p) => s + p.progress_pct, 0),
              late: managed.filter((p) => !p.ongoing && p.planned_end && new Date(`${p.planned_end}T00:00:00`) < new Date()).length,
            }
          : null,
      }
    })
  }

  const work = rollupByLevel(tasks?.units ?? [], (r) => r.unit_id, level, tree, add.work)
  const proj = rollupByLevel(projects?.units ?? [], (r) => r.unit_id, level, tree, add.projects)
  const budget = rollupByLevel((budgets?.budgets ?? []).filter((b) => b.scope_unit_id), (b) => b.scope_unit_id, level, tree, add.budget)
  const hrs = rollupByLevel(time?.by_unit ?? [], (r) => r.unit_id, level, tree, add.time)
  const people = rollupByLevel(workforce?.by_unit ?? [], (r) => r.unit_id, level, tree, add.people)
  const kpi = rollupByLevel(kpiResults.filter((r) => r.scope?.unit_id), (r) => r.scope.unit_id, level, tree, add.kpi)

  const keys = new Set([...tree.byId.values()].filter((u) => u.unit_type === level && u.status !== 'deleted').map((u) => u.id))
  for (const map of [work, proj, budget, hrs, people, kpi]) for (const k of map.keys()) keys.add(k)
  const levelLabel = LEVELS.find((l) => l.key === level).label.toLowerCase()
  return [...keys]
    .map((id) => ({
      key: id ?? 'none',
      id,
      label: id ? tree.name(id) || 'Unit' : `Not in any ${levelLabel}`,
      badge: id ? (tree.name(id) || '?')[0] : '–',
      link: id ? `/org-units/${id}` : null,
      work: work.get(id),
      projects: proj.get(id),
      budget: budget.get(id),
      time: hrs.get(id),
      people: people.get(id) ?? 0,
      kpi: kpi.get(id),
    }))
    .filter((r) => r.id || r.work?.open || r.work?.done_recent || r.projects?.total || r.budget?.count || r.time?.minutes || r.people || r.kpi?.count)
}

// ---------- The first look: four gauges ----------
// What a head of the company asks first: is the money on plan, are the targets met, are the
// projects moving and is the work on time. People and hours sit beside them as plain figures.
const GAUGE = { good: STATUS.good, warn: STATUS.warning, bad: STATUS.critical, blue: SERIES[0] }

function Gauge({ gauge }) {
  if (gauge.missing) {
    return (
      <div className="ins-gauge is-missing">
        <span className="ins-gauge-ring">
          <Ring value={0} max={100} size={72} color={GAUGE.blue} label={`${gauge.label}: not available`} />
          <strong>—</strong>
        </span>
        <span className="ins-gauge-text">
          <b>{gauge.label}</b>
          <small>{gauge.missing}</small>
        </span>
      </div>
    )
  }
  const body = (
    <>
      <span className="ins-gauge-ring">
        <Ring value={Math.min(100, gauge.value)} max={100} size={72} color={GAUGE[gauge.tone]} label={`${gauge.label}: ${Math.round(gauge.value)}%`} />
        <strong>{Math.round(gauge.value)}%</strong>
      </span>
      <span className="ins-gauge-text">
        <b>{gauge.label}</b>
        <small className={gauge.tone === 'bad' || gauge.tone === 'warn' ? gauge.tone : ''}>{gauge.sub}</small>
      </span>
    </>
  )
  return gauge.to ? <Link to={gauge.to} className="ins-gauge">{body}</Link> : <div className="ins-gauge">{body}</div>
}

function Health({ q, currency }) {
  const tasks = q.tasks.data
  const projects = q.projects.data
  const budgets = q.budgets.data
  const time = q.time.data
  const people = q.workforce.data
  const kpis = q.kpis.data
  const score = kpis ? kpiScore(kpis.results.reduce((acc, r) => add.kpi(acc, r), add.kpi())) : null
  const used = budgets ? budgetUse({ approved: budgets.approved, actual: budgets.actual }) : null
  const onTime = tasks && tasks.open > 0 ? Math.max(0, 100 - (tasks.overdue / tasks.open) * 100) : null
  // Why a figure is missing: could not load, or nothing to measure yet.
  const gap = (part, none) => (part.error && !part.data ? 'Couldn’t be loaded' : part.loading ? 'Loading…' : none)
  const gauges = [
    used === null && !budgets && { key: 'budget', label: 'Budget used', missing: gap(q.budgets, 'Not available to you') },
    score === null && !kpis && { key: 'kpi', label: 'KPI achievement', missing: gap(q.kpis, 'Not available to you') },
    used !== null && {
      key: 'budget', label: `Budget used · ${budgets.fiscal_year_code}`, value: used, tone: used > 100 ? 'bad' : used > 85 ? 'warn' : 'blue',
      sub: `${money(budgets.actual, currency)} of ${money(budgets.approved, currency)} approved`, to: '/budgets',
    },
    score !== null && {
      key: 'kpi', label: 'KPI achievement', value: score, tone: { green: 'good', amber: 'warn', red: 'bad' }[kpiRag(score)],
      sub: `${RAG[kpiRag(score)].label} · ${count(kpis.results.length)} results`, to: '/insights?tab=scorecard',
    },
    projects && projects.average_progress_pct !== null && projects.average_progress_pct !== undefined && {
      key: 'projects', label: 'Project completion', value: projects.average_progress_pct, tone: projects.late ? 'warn' : 'blue',
      sub: `${count(projects.running)} running · ${count(projects.late)} late`, to: '/projects',
    },
    onTime !== null && {
      key: 'ontime', label: 'Work on time', value: onTime, tone: onTime < 70 ? 'bad' : onTime < 90 ? 'warn' : 'good',
      sub: `${count(tasks.overdue)} late of ${count(tasks.open)} open`, to: '/tasks',
    },
  ].filter(Boolean)
  const stats = [
    people && <Stat key="p" label="People" value={count(people.headcount)} sub={`${people.by_unit.length} units`} to="/users" />,
    time && <Stat key="h" label="Hours recorded" value={hours(time.minutes)} sub={`${hours(time.billable_minutes)} billable`} />,
  ].filter(Boolean)
  if (!gauges.length && !stats.length) return null
  return (
    <section className="ins-health" aria-label="The company at a glance">
      <div className="ins-gauges">
        {gauges.map((g) => <Gauge key={g.key} gauge={g} />)}
        {stats}
      </div>
    </section>
  )
}

// ---------- Needs attention: the units to look at first ----------
function Attention({ rows, levelInfo, currency }) {
  const level = levelInfo.label.toLowerCase()
  const late = rows.filter((r) => r.work?.overdue > 0).sort((a, b) => b.work.overdue - a.work.overdue).slice(0, 5)
  const budget = rows.filter((r) => budgetUse(r.budget) >= 85).sort((a, b) => budgetUse(b.budget) - budgetUse(a.budget)).slice(0, 5)
  const kpi = rows.filter((r) => kpiScore(r.kpi) !== null && kpiScore(r.kpi) < 90).sort((a, b) => kpiScore(a.kpi) - kpiScore(b.kpi)).slice(0, 5)
  if (!late.length && !budget.length && !kpi.length) return null
  return (
    <Section title="Needs attention" sub={`The ${level}s to look at first`}>
      <Row spans={[4, 4, 4]}>
        {late.length > 0 && (
          <ChartCard key="late" title="Most late work" subtitle="Open tasks past their due date">
            <BarList fill color={STATUS.critical} format={count} rows={late.map((r) => ({ key: r.key, label: r.label, value: r.work.overdue, sub: `of ${count(r.work.open)} open`, tipLabel: 'Late tasks' }))} />
          </ChartCard>
        )}
        {budget.length > 0 && (
          <ChartCard key="budget" title="Budget nearly or fully used" subtitle="Spent as a share of approved; over 100% is over budget">
            <BarList fill color={STATUS.warning} format={pct} rows={budget.map((r) => ({ key: r.key, label: `${budgetUse(r.budget) > 100 ? '▲ ' : ''}${r.label}`, value: budgetUse(r.budget), sub: `${money(r.budget.actual, currency)} of ${money(r.budget.approved, currency)}`, tipLabel: 'Of the approved budget' }))} />
          </ChartCard>
        )}
        {kpi.length > 0 && (
          <ChartCard key="kpi" title="KPIs furthest from target" subtitle="Average achievement; green from 90%">
            <BarList fill color={STATUS.serious} format={pct} rows={kpi.map((r) => ({ key: r.key, label: r.label, value: kpiScore(r.kpi), sub: `${count(r.kpi.count)} results`, tipLabel: 'Average achievement' }))} />
          </ChartCard>
        )}
      </Row>
    </Section>
  )
}

// ---------- Budgets ----------
function BudgetCards({ data, rows, levelInfo }) {
  const cur = data.currency
  const withBudget = rows.filter((r) => r.budget?.count).sort((a, b) => b.budget.approved - a.budget.approved).slice(0, 10)
  const used = withBudget.filter((r) => r.budget.approved > 0).sort((a, b) => budgetUse(b.budget) - budgetUse(a.budget))
  const companyWide = data.budgets.filter((b) => !b.scope_unit_id)
  const level = levelInfo.label.toLowerCase()
  return (
    <>
      <Row spans={[7, 5]}>
        <ChartCard
          key="by-unit"
          title={`Approved and spent by ${level}`}
          subtitle={`${data.mixed_currencies ? 'Some budgets use other currencies and are added as they are · ' : ''}${companyWide.length ? `${companyWide.length} company-wide budget${companyWide.length === 1 ? '' : 's'} not tied to a unit` : 'Budgets of each unit and the units under it'}`}
          legend={[{ label: 'Approved', color: SERIES[0] }, { label: 'Spent', color: SERIES[1] }]}
          table={{
            columns: [levelInfo.label, 'Planned', 'Approved', 'Spent', 'Used'],
            rows: withBudget.map((r) => [r.label, money(r.budget.planned, cur, false), money(r.budget.approved, cur, false), money(r.budget.actual, cur, false), pct(budgetUse(r.budget))]),
          }}
        >
          {withBudget.length ? (
            <ColumnChart
              height="fill"
              format={(v) => money(v, cur)}
              categories={withBudget.map((r) => ({ key: r.key, label: r.label.length > 12 ? `${r.label.slice(0, 11)}…` : r.label, title: r.label }))}
              series={[
                { key: 'approved', label: 'Approved', color: SERIES[0], values: withBudget.map((r) => r.budget.approved) },
                { key: 'spent', label: 'Spent', color: SERIES[1], values: withBudget.map((r) => r.budget.actual) },
              ]}
            />
          ) : (
            <p className="chart-empty">No budget is set for a {level} in {data.fiscal_year_code}.</p>
          )}
        </ChartCard>
        <ChartCard
          key="use"
          title={`Budget used by ${level}`}
          subtitle="Spent as a share of what was approved; over 100% is over budget"
          table={{ columns: [levelInfo.label, 'Used', 'Spent', 'Approved'], rows: used.map((r) => [r.label, pct(budgetUse(r.budget)), money(r.budget.actual, cur, false), money(r.budget.approved, cur, false)]) }}
        >
          <BarList
            fill
            format={pct}
            rows={used.map((r) => ({ key: r.key, label: `${budgetUse(r.budget) > 100 ? '▲ ' : ''}${r.label}`, value: budgetUse(r.budget), sub: `${money(r.budget.actual, cur)} of ${money(r.budget.approved, cur)}`, tipLabel: 'Of the approved budget' }))}
            emptyText="No approved budget yet."
          />
        </ChartCard>
      </Row>
      <Row spans={[7, 5]}>
        <ChartCard
          key="months"
          title="Spent per month"
          subtitle={`Every month of ${data.fiscal_year_code}`}
          table={{ columns: ['Month', 'Spent'], rows: data.actual_by_month.map((m) => [monthLong.format(monthOf(m.month)), money(m.actual, cur, false)]) }}
        >
          <ColumnChart
            height="fill"
            format={(v) => money(v, cur)}
            categories={data.actual_by_month.map((m) => ({ key: m.month, label: monthShort.format(monthOf(m.month)), title: monthLong.format(monthOf(m.month)) }))}
            series={[{ key: 'spent', label: 'Spent', color: SERIES[1], values: data.actual_by_month.map((m) => m.actual) }]}
          />
        </ChartCard>
        <ChartCard
          key="categories"
          title="Where the money goes"
          subtitle="Spent per category, against what it was approved"
          action={<Link className="link-btn" to="/budgets">Budgets</Link>}
          table={{
            columns: ['Category', 'Planned', 'Approved', 'Spent'],
            rows: data.by_category.map((c) => [c.category, money(c.planned, cur, false), money(c.approved, cur, false), money(c.actual, cur, false)]),
          }}
        >
          <BarList fill format={(v) => money(v, cur)} rows={data.by_category.slice(0, 7).map((c) => ({ key: c.category, label: c.category, value: c.actual, sub: `of ${money(c.approved, cur)}`, tipLabel: 'Spent' }))} emptyText="Nothing spent yet." />
        </ChartCard>
      </Row>
    </>
  )
}

// ---------- Projects ----------
function ProjectList({ data, tree, names }) {
  const list = data.running_projects.slice(0, 6)
  return (
    <ChartCard
      title="Running projects"
      subtitle={`Least complete first${data.running_projects.length > list.length ? ` · ${list.length} of ${data.running_projects.length}` : ''}`}
      action={<Link className="link-btn" to="/projects">Projects</Link>}
      table={{
        columns: ['Project', 'Unit', 'Health', 'Done'],
        rows: data.running_projects.map((p) => [p.name, p.owning_unit_id ? tree.name(p.owning_unit_id) || '—' : '—', RAG[p.health]?.label || 'Not assessed', pct(p.progress_pct)]),
      }}
    >
      {list.length ? (
        <ul className="ins-projects fill">
          {list.map((p) => {
            const rag = RAG[p.health]
            const manager = names.personName(p.manager_user_id)
            return (
              <li key={p.id}>
                <div>
                  <Link to={`/projects/${p.id}`}>{p.name}</Link>
                  <div className="muted small">
                    {rag && <span style={{ color: rag.color }} aria-hidden="true">{rag.icon} </span>}
                    {rag?.label || 'Not assessed'}
                    {p.owning_unit_id && tree.name(p.owning_unit_id) ? ` · ${tree.name(p.owning_unit_id)}` : ''}
                    {manager && manager !== '—' ? ` · ${manager}` : ''}
                  </div>
                </div>
                <ProgressBar value={p.progress_pct} label={`${p.name}: completion`} />
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="chart-empty">No running projects.</p>
      )}
    </ChartCard>
  )
}

// ---------- KPIs ----------
function KpiCards({ data, rows, levelInfo, tree, names }) {
  const scored = rows.filter((r) => kpiScore(r.kpi) !== null).sort((a, b) => kpiScore(b.kpi) - kpiScore(a.kpi))
  const lowest = [...data.results].filter((r) => r.achievement_pct !== null && r.achievement_pct !== undefined).sort((a, b) => a.achievement_pct - b.achievement_pct).slice(0, 6)
  const scopeName = (s) => (s?.user_id ? names.personName(s.user_id) : s?.unit_id ? tree.name(s.unit_id) : null) || 'Company'
  const level = levelInfo.label.toLowerCase()
  return (
    <Row spans={[5, 7]}>
      <ChartCard
        key="by-unit"
        title={`Achievement by ${level}`}
        subtitle="Average achievement of their KPI results; green from 90%, amber from 70%"
        action={<Link className="link-btn" to="/insights?tab=scorecard">Scorecard</Link>}
        table={{ columns: [levelInfo.label, 'Results', 'Achievement'], rows: scored.map((r) => [r.label, count(r.kpi.count), pct(kpiScore(r.kpi))]) }}
      >
        {scored.length ? (
          <BarList fill format={pct} rows={scored.slice(0, 8).map((r) => ({ key: r.key, label: r.label, value: kpiScore(r.kpi), sub: `${RAG[kpiRag(kpiScore(r.kpi))].icon} ${RAG[kpiRag(kpiScore(r.kpi))].label}`, tipLabel: 'Average achievement' }))} />
        ) : (
          <p className="chart-empty">No KPI results for a {level} in this period.</p>
        )}
      </ChartCard>
      <ChartCard
        key="lowest"
        title="Furthest from target"
        subtitle="The KPI results that need attention first"
        table={{
          columns: ['KPI', 'For', 'Actual', 'Target', 'Achieved'],
          rows: data.results.map((r) => [r.kpi?.name || r.kpi?.code, scopeName(r.scope), r.actual_value ?? '—', r.target_value ?? '—', pct(r.achievement_pct)]),
        }}
      >
        {lowest.length ? (
          <ul className="ins-projects fill">
            {lowest.map((r) => {
              const rag = RAG[kpiRag(r.achievement_pct)]
              return (
                <li key={r.id}>
                  <div>
                    <strong>{r.kpi?.name || r.kpi?.code}</strong>
                    <div className="muted small">
                      <span style={{ color: rag.color }} aria-hidden="true">{rag.icon} </span>
                      {rag.label} · {r.actual_value ?? '—'} of {r.target_value ?? '—'} · {scopeName(r.scope)}
                    </div>
                  </div>
                  <ProgressBar value={r.achievement_pct} label="Achievement" />
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="chart-empty">No KPI results in this period.</p>
        )}
      </ChartCard>
    </Row>
  )
}
