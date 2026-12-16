import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/delivery/team-dashboard.css'
import { projectsApi, tasksApi, teamApi } from '@/features/delivery/api.js'
import TeamDrawer from '@/features/delivery/components/TeamDrawer.jsx'
import MyTasksCalendar from '@/features/delivery/components/MyTasksCalendar.jsx'
import { Card, Donut, PRIORITY_COLOR, PriorityBars, STATUS_COLOR } from '@/features/delivery/components/DashboardParts.jsx'
import { reviewCounts } from '@/features/delivery/reviewTasks.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { assignedWork, columnOf, isLate, recentChanges, timeAgo } from '@/features/delivery/teamDashboard.js'
import {
  activityText, cardGroups, compare, finishedSince, fromMeasures, fromPerformance, hoursText, measures, openTasks, periodDates, priorityCounts, statusParts,
  tookHours, weeklyCounts,
} from '@/features/delivery/personReport.js'
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, formatDay } from '@/features/delivery/utils.js'
import { useInsightQueries } from '@/features/insights/data.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// One person's performance report, laid out like the team dashboard: what they are on now, the work
// given to them, and how finished work went, beside their team's average. Not a ranking. How finished work
// went comes from delivery's /tasks/performance (credited to whoever finished each task) when the viewer may
// ask for it (their own, or anyone's with delivery.performance.read); otherwise it is worked out from the
// tasks delivery lets the viewer read.
const PERIODS = [[30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last 12 months']]
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dayShort = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })

// Their own report is anyone's; someone else's is for people who run work (the team dashboard's rule).
export const canSeeReport = (me, userId) => userId === me?.id || hasAccess(me, ACCESS.teamDashboard)

// What each card opens in the side panel: its title, a line on what the list is, and what each row is counted for.
const finishedOn = (t) => `finished ${formatDay(t.completed_at)}`
const CARD_LISTS = {
  open: { title: 'Open tasks' },
  completed: { title: 'Completed', note: (period) => `Finished in the ${period}.`, detail: finishedOn },
  reviews: { title: 'Reviews done', note: (period) => `Reviews finished in the ${period}.`, detail: finishedOn },
  rating: {
    title: 'Checked tasks',
    note: (period) => `Finished in the ${period} and checked by a reviewer. Open a task to see its rating in its history.`,
    detail: finishedOn,
  },
  on_time: { title: 'On-time completion', note: (period) => `Finished in the ${period} with a due day.`, detail: (t) => `due ${formatDay(t.due_at)} · ${finishedOn(t)}` },
  duration: {
    title: 'Task duration',
    note: (period) => `Finished in the ${period}, timed from when each task was added to when it was finished.`,
    detail: (t) => `took ${hoursText(tookHours(t))} · ${finishedOn(t)}`,
  },
  rework: {
    title: 'Rework',
    note: (period) => `Finished in the ${period}. A task is rework when its reviewer sent it back at least once.`,
    detail: (t) => (t.review_round > 0 ? `sent back ${t.review_round === 1 ? 'once' : `${t.review_round} times`} · ${finishedOn(t)}` : finishedOn(t)),
  },
}

export default function PersonReport({ userId, unitId: givenUnit = null }) {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const [days, setDays] = useState(30)
  const [openId, setOpenId] = useState(null)
  const [card, setCard] = useState(null) // the card whose tasks the side panel lists
  const closeDrawer = useCallback(() => {
    setOpenId(null)
    setCard(null)
  }, [])
  const allowed = canSeeReport(me, userId)
  const enabled = Boolean(orgId && userId) && allowed

  const mine = useQuery(['tasks', orgId, { person: userId }], ({ signal }) => tasksApi.allFor(orgId, { assignee: userId }, { signal }), { enabled })
  const tasks = mine.data ?? []
  // Tasks they are the named reviewer of: waiting on their review, though held by someone else.
  const toReview = useQuery(['tasks', orgId, { reviewer: userId }], ({ signal }) => tasksApi.allFor(orgId, { reviewer: userId }, { signal }), { enabled })
  // Their team: the one given, else the team most of their tasks belong to.
  const perUnit = new Map()
  for (const t of tasks) if (t.owning_unit) perUnit.set(t.owning_unit.id, (perUnit.get(t.owning_unit.id) ?? 0) + 1)
  const unitId = givenUnit ?? [...perUnit].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  const compares = hasAccess(me, ACCESS.teamDashboard)
  const self = userId === me?.id
  const seesOthers = hasAccess(me, ACCESS.performance)
  const fromDelivery = self || seesOthers
  const range = periodDates(days)
  const perf = useQuery(
    ['task-performance', orgId, { person: userId, ...range }],
    ({ signal }) => tasksApi.performance(orgId, { assignee: self ? 'me' : userId, from: range.from, to: range.to }, { signal }),
    { enabled: enabled && fromDelivery, keepPrevious: true },
  )
  // The team's per-person average: for its members, or anyone with delivery.performance.read.
  const memberOf = [me?.home_unit?.id, ...(me?.teams ?? []).map((t) => t?.id)].filter(Boolean)
  const averageAllowed = Boolean(unitId) && (memberOf.includes(unitId) || seesOthers)
  const teamAverage = useQuery(
    ['task-team-average', orgId, { unitId, ...range }],
    ({ signal }) => tasksApi.teamAverage(orgId, { owning_unit_id: unitId, from: range.from, to: range.to, compare: 'none' }, { signal }),
    { enabled: enabled && averageAllowed, keepPrevious: true },
  )
  const activity = useQuery(
    ['task-activity', orgId, { person: userId }],
    ({ signal }) => tasksApi.activity(orgId, { assignee: self ? 'me' : userId, limit: 8 }, { signal }),
    { enabled: enabled && fromDelivery },
  )
  // When the average can't be asked for, the team's figure is worked out from its finished tasks.
  const team = useQuery(
    ['tasks', orgId, { team: unitId, done: true }],
    ({ signal }) => tasksApi.allFor(orgId, { owning_unit_id: unitId, status: ['done'] }, { signal }),
    { enabled: enabled && compares && Boolean(unitId) && (!averageAllowed || Boolean(teamAverage.error)) },
  )
  const today = new Date()
  const from = new Date(today)
  from.setDate(from.getDate() - (days - 1))
  const time = useQuery(
    ['time-summary', orgId, userId, days],
    ({ signal }) => teamApi.time(orgId, { userId, from: iso(from), to: iso(today) }, { signal }),
    { enabled: enabled && hasAccess(me, ACCESS.timeSummary), keepPrevious: true },
  )
  const projects = useQuery(['projects', orgId, 'names'], ({ signal }) => projectsApi.list(orgId, { limit: 100 }, { signal }), {
    enabled: enabled && hasAccess(me, ACCESS.projects),
  })
  const { kpis } = useInsightQueries(orgId, {
    need: { units: false, tasks: false, projects: false, time: false, budgets: false, workforce: false, kpis: enabled },
  })

  if (!allowed) return <div className="panel center-note">You can only see your own report.</div>
  if (mine.error) return <ErrorBanner error={mine.error} onRetry={mine.reload} />
  if (!mine.data) return <PanelSkeleton panels={2} />

  const done = finishedSince(tasks, days)
  const m = (perf.data && fromPerformance(perf.data)) || fromMeasures(measures(done))
  const before = perf.data?.previous ? fromPerformance(perf.data.previous) : null
  const teamFigures = teamAverage.data
    ? fromPerformance(teamAverage.data)
    : team.data ? fromMeasures(measures(finishedSince(team.data, days))) : null
  const finishedCount = m.done ?? done.length
  // Their reviews are review tasks of theirs (one per round they checked), counted among the finished.
  const reviewed = reviewCounts(done)
  const open = openTasks(tasks)
  const late = open.filter((t) => isLate(t))
  const now = assignedWork(open, 'all').filter((t) => columnOf(t) === 'in_progress')
  const work = assignedWork(open, 'all')
  const projectName = new Map((projects.data?.data ?? []).map((p) => [p.id, p.name]))
  const aboutOf = (t) => (t.subject ? projectName.get(t.subject.id) ?? t.subject.label ?? '—' : '—')
  const byAbout = new Map()
  for (const t of [...open, ...done]) {
    const name = aboutOf(t)
    if (name === '—') continue
    const row = byAbout.get(name) ?? { name, open: 0, done: 0 }
    if (t.status === 'done') row.done += 1
    else row.open += 1
    byAbout.set(name, row)
  }
  const weeks = weeklyCounts(tasks)
  const maxWeek = Math.max(1, ...weeks.flatMap((w) => [w.added, w.finished]))
  const results = (kpis.data?.results ?? []).filter((r) => r.scope?.user_id === userId)
  const teamName = names.units?.find((u) => u.id === unitId)?.name ?? 'team'
  const periodLabel = PERIODS.find(([v]) => v === days)[1].toLowerCase()
  const pct = (v) => (v === null ? '—' : `${v}%`)
  // "team 82%" beside a figure, else the period before ("before 75%"), green when theirs is the better one.
  const against = (key, format, higherIsBetter = true) => {
    const theirs = teamFigures?.tooFewPeople ? null : teamFigures?.[key]
    if (theirs !== null && theirs !== undefined) return { note: `team ${format(theirs)}`, compared: compare(m[key], theirs, higherIsBetter) }
    const earlier = before?.[key]
    if (earlier !== null && earlier !== undefined) return { note: `before ${format(earlier)}`, compared: compare(m[key], earlier, higherIsBetter) }
    return { note: periodLabel }
  }
  const rated = (v) => (v === null || v === undefined ? '—' : `${v} / 5`)
  const hours = time.data ? Math.round((time.data.minutes / 60) * 10) / 10 : null
  // A card opens the tasks behind its figure; a task in the list opens right there in the panel.
  const opens = (key) => ({ onClick: () => setCard(key), title: 'See these tasks' })
  const list = card ? CARD_LISTS[card] : null
  const listNote = list?.note
    ? [list.note(periodLabel), perf.data && card !== 'reviews' ? 'Delivery counts each task for whoever finished it, so the card can differ a little from this list.' : null]
        .filter(Boolean)
        .join(' ')
    : null

  return (
    <div className="team-dash person-report">
      <div className="td-report-tools">
        <span className="td-sub">{finishedCount} finished · {open.length} open · counts only the tasks you are allowed to see</span>
        <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>

      <div className="td-cards">
        <Card icon="active" tone="azure" label="Open Tasks" value={open.length} note={`${late.length} overdue`} alert={late.length > 0} {...opens('open')} />
        <Card
          icon="done"
          tone="teal"
          label="Completed"
          value={finishedCount}
          {...(teamFigures?.perPerson !== null && teamFigures?.perPerson !== undefined ? { note: `team ${teamFigures.perPerson} each` } : { note: periodLabel })}
          {...opens('completed')}
        />
        <Card
          icon="done"
          tone="purple"
          label="Reviews Done"
          value={reviewed.total}
          note={reviewed.total ? `${reviewed.sentBack} sent back · ${periodLabel}` : periodLabel}
          {...opens('reviews')}
        />
        <Card
          icon="star"
          tone="gold"
          label="Quality Rating"
          value={rated(m.rating)}
          {...(m.rating === null ? { note: perf.data ? 'no reviews rated' : 'not available' } : against('rating', rated))}
          {...opens('rating')}
        />
        <Card icon="booked" tone="green" label="On-Time Completion" value={pct(m.onTimePct)} {...against('onTimePct', pct)} {...opens('on_time')} />
        <Card icon="review" tone="orange" label="Avg. Task Duration" value={hoursText(m.avgHours)} {...against('avgHours', hoursText, false)} {...opens('duration')} />
        <Card icon="loop" tone="pink" label="Rework Rate" value={pct(m.reworkPct)} {...against('reworkPct', pct, false)} {...opens('rework')} />
        <Card
          icon="queue"
          tone="blue"
          label="Hours Logged"
          value={hours === null ? '—' : `${hours} h`}
          note={hours === null ? 'no time access' : periodLabel}
          {...(self || hours !== null ? { to: self ? '/tasks?view=time' : `/tasks?view=time&person=${userId}`, title: 'Open the timesheet' } : {})}
        />
      </div>
      {teamFigures?.tooFewPeople ? (
        <p className="td-note td-compare">Not enough people finished work in {teamName} to compare.</p>
      ) : teamAverage.data ? (
        <p className="td-note td-compare">“team” is the average per person in {teamName} over the same period.</p>
      ) : team.data ? (
        <p className="td-note td-compare">“team” is the figure for everyone in {teamName} over the same period.</p>
      ) : null}
      {m.onTimeOriginalPct !== null && m.onTimeOriginalPct !== m.onTimePct && (
        <p className="td-note td-compare">Against the first due day each task was given: {pct(m.onTimeOriginalPct)} on time.</p>
      )}

      <div className="td-row r1">
        <section className="td-box">
          <header><h2>Working On Now</h2></header>
          {now.length === 0 ? <p className="center-note">Nothing is in progress.</p> : (
            <ul className="td-now">
              {now.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setOpenId(t.id)}>
                    <i style={{ background: PRIORITY_COLOR[t.priority] }} title={TASK_PRIORITY_LABELS[t.priority]} />
                    <strong>{t.title}</strong>
                    <small>
                      {aboutOf(t) !== '—' ? `${aboutOf(t)} · ` : ''}
                      {t.due_at ? <span className={isLate(t) ? 'td-late' : ''}>due {formatDay(t.due_at)}</span> : 'no due day'}
                      {t.checklist?.length ? ` · ${t.checklist.filter((c) => c.done).length}/${t.checklist.length} steps` : ''}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="td-box">
          <header><h2>Task Status</h2></header>
          {(() => {
            const parts = statusParts(tasks, done, toReview.data ?? [])
            const active = parts.filter((p) => p.key !== 'done').reduce((n, p) => n + p.value, 0)
            return <Donut total={active} parts={parts} />
          })()}
        </section>
        <section className="td-box">
          <header><h2>Tasks by Priority</h2><span className="td-sub">open now</span></header>
          <PriorityBars counts={priorityCounts(tasks)} />
        </section>
      </div>

      <section className="td-box td-wide">
        <header>
          <h2>Assigned Work <span className="td-count">{work.length}</span></h2>
          <span className="td-sub">done on the day finished, the rest on the day due</span>
        </header>
        <MyTasksCalendar orgId={orgId} userId={userId} />
      </section>

      <div className="td-row r2">
        <section className="td-box">
          <header><h2>Week by Week</h2><div className="td-legend"><span><i className="blue" /> Added</span><span><i className="green" /> Finished</span></div></header>
          <div className="td-weeks">
            {weeks.map((w) => (
              <div key={w.start.toISOString()} title={`Week of ${dayShort.format(w.start)}: ${w.added} added, ${w.finished} finished`}>
                <div>
                  <span style={{ height: `${(w.added / maxWeek) * 100}%`, background: STATUS_COLOR.in_progress }}><b>{w.added || ''}</b></span>
                  <span style={{ height: `${(w.finished / maxWeek) * 100}%`, background: STATUS_COLOR.done }}><b>{w.finished || ''}</b></span>
                </div>
                <small>{dayShort.format(w.start)}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="td-box">
          <header><h2>Projects &amp; Records</h2></header>
          {byAbout.size === 0 ? <p className="center-note">No work linked to a project.</p> : (
            <div className="td-scroll">
              <table className="td-table">
                <thead><tr><th>Name</th><th>Open</th><th>Done</th></tr></thead>
                <tbody>
                  {[...byAbout.values()].sort((a, b) => b.open - a.open).map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.open}</td><td>{r.done}</td></tr>)}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="td-box">
          <header><h2>Recent Activity</h2></header>
          {activity.data ? (
            activity.data.data.length === 0 ? <p className="center-note">Nothing yet.</p> : (
              <ul className="td-feed">
                {activity.data.data.map((item) => (
                  <li key={item.id}>
                    <Link to={`/tasks/${item.task?.id}`}>
                      <i style={{ background: STATUS_COLOR[item.kind === 'completed' ? 'done' : item.kind === 'sent_back' ? 'blocked' : 'in_progress'] }} />
                      <span className="td-feed-text">{activityText(item, (ref) => ref?.name || names.personName(ref), (s) => TASK_STATUS_LABELS[s] ?? s)}</span>
                      <small>{timeAgo(item.at)}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : tasks.length === 0 ? <p className="center-note">Nothing yet.</p> : (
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

      {results.length > 0 && (
        <section className="td-box td-wide">
          <header><h2>KPIs</h2><span className="td-sub">{kpis.data.period?.name}</span></header>
          <table className="td-table">
            <thead><tr><th>KPI</th><th>Actual</th><th>Target</th><th>Achieved</th></tr></thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.id ?? r.kpi?.name}>
                  <td>{r.kpi?.name}</td><td>{r.actual_value ?? '—'}</td><td>{r.target_value ?? '—'}</td>
                  <td>{r.achievement_pct === null || r.achievement_pct === undefined ? '—' : `${Math.round(r.achievement_pct)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {openId && (
        <TeamDrawer
          orgId={orgId}
          names={names}
          title={tasks.find((t) => t.id === openId)?.title ?? 'Task'}
          initialTaskId={openId}
          tasks={tasks.filter((t) => t.id === openId)}
          onClose={closeDrawer}
        />
      )}
      {list && (
        <TeamDrawer
          orgId={orgId}
          names={names}
          title={list.title}
          tasks={card === 'open' ? open : []}
          groups={cardGroups(card, { done })}
          detail={list.detail ?? null}
          note={listNote}
          onClose={closeDrawer}
        />
      )}
    </div>
  )
}
