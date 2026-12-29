import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '@/features/delivery/work-report.css'
import logo from '@/assets/brand/fillip-logo-name.png'
import { projectsApi, tasksApi, teamApi, timeApi } from '@/features/delivery/api.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { isLate, subtreeIds } from '@/features/delivery/teamDashboard.js'
import { TASK_STATUS_LABELS, OPEN_TASK_STATUSES, formatDay } from '@/features/delivery/utils.js'
import {
  EARLIEST_DAY, canReportOn, dayLog, dayOfTime, finishedLate, groupWork, isoDay, longDate, minutesText, parseDay, periodFromParams, periodKey,
  personWeek, pickDay, reportPeriod, shiftWeek, teamWeek, weekOf, weekdayName,
} from '@/features/delivery/workReport.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// The work report people hand in on Friday (the PDF's 12.3 Daily Work Reporting): one sheet per person or
// per team, for this week's Monday to today or any days picked, ready to print or save as PDF. FBOS fills it from the
// tasks and time already recorded; the person adds their challenges and plan notes, which stay on this
// computer and go into the printout. Rules in workReport.js.
const STAMP = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const TEAM_PREVIEW = 8

const daysBetween = (fromDay, toDay) => Math.round((parseDay(toDay) - parseDay(fromDay)) / 864e5)

export default function WorkReport() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const [params, setParams] = useSearchParams()
  const canTeam = hasAccess(me, ACCESS.teamDashboard)
  const view = canTeam && params.get('view') === 'team' ? 'team' : 'person'
  const fromParam = params.get('from')
  const toParam = params.get('to')
  const weekParam = params.get('week')
  const today = isoDay(new Date())
  const week = useMemo(
    () => periodFromParams({ from: fromParam, to: toParam, week: weekParam }, parseDay(today)),
    [fromParam, toParam, weekParam, today],
  )
  const startWeek = weekOf(parseDay(week.from))
  const personId = (canTeam && params.get('person')) || me?.id

  const own = [me?.home_unit, ...(me?.teams ?? [])].filter(Boolean)
  const units = useMemo(() => (names.units ?? []).filter((u) => u.status !== 'inactive'), [names.units])
  const unitOptions = units.length ? units : own
  const wantedUnit = params.get('team')
  const unitId = unitOptions.some((u) => u.id === wantedUnit)
    ? wantedUnit
    : unitOptions.find((u) => u.id === me?.home_unit?.id)?.id ?? unitOptions[0]?.id

  const go = (patch) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }
  const goWeek = (n) => go({ week: shiftWeek(startWeek, n).from, from: null, to: null })
  const pick = (end, day) => go({ week: null, ...pickDay(week, end, day) })
  const people = names.people ? [...names.people].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')) : null

  return (
    <div className="wr">
      <div className="wr-bar">
        <h1>Work report</h1>
        <div className="wr-controls">
          {canTeam && (
            <div className="segmented" role="group" aria-label="Whose report">
              <button type="button" className={view === 'person' ? 'active' : ''} aria-pressed={view === 'person'} onClick={() => go({ view: null })}>Person</button>
              <button type="button" className={view === 'team' ? 'active' : ''} aria-pressed={view === 'team'} onClick={() => go({ view: 'team' })}>Team</button>
            </div>
          )}
          {view === 'person' && canTeam && people && (
            <select aria-label="Whose report" value={personId} onChange={(e) => go({ person: e.target.value === me?.id ? null : e.target.value })}>
              <option value={me?.id}>Me</option>
              {people.filter((p) => p.id !== me?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          {view === 'team' && unitOptions.length > 0 && (
            <select aria-label="Team" value={unitId ?? ''} onChange={(e) => go({ team: e.target.value })}>
              {unitOptions.map((u) => <option key={u.id} value={u.id}>{u.name ?? 'Team'}</option>)}
            </select>
          )}
          <div className="wr-week" role="group" aria-label="Reporting period">
            <button type="button" className="wr-arrow" aria-label="Week before" onClick={() => goWeek(-1)}>
              <Chevron back />
            </button>
            <DayInput label="From" value={week.from} today={today} onPick={(day) => pick('from', day)} />
            <DayInput label="To" value={week.to} today={today} onPick={(day) => pick('to', day)} />
            <button type="button" className="wr-arrow" aria-label="Week after" disabled={startWeek.to >= today} onClick={() => goWeek(1)}>
              <Chevron />
            </button>
          </div>
          {week.kind !== 'current' && <button type="button" className="link-btn" onClick={() => go({ week: null, from: null, to: null })}>This week</button>}
          <button type="button" className="btn" onClick={() => window.print()}>Print or save as PDF</button>
        </div>
      </div>

      {view === 'team' ? (
        unitId ? (
          <TeamSheet orgId={orgId} me={me} names={names} units={units} unitId={unitId} unit={unitOptions.find((u) => u.id === unitId)} week={week} />
        ) : (
          <p className="wr-empty-page">You don't belong to a team yet, so there is no team report to show.</p>
        )
      ) : (
        <PersonSheet orgId={orgId} me={me} names={names} userId={personId} week={week} />
      )}
    </div>
  )
}

// One end of the reporting period. While a date is being typed it passes through half-written ones (year
// 0002), so only a day a report can take is passed on; leaving the box puts the last good one back.
function DayInput({ label, value, today, onPick }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <label className="wr-date">
      <span>{label}</span>
      <input
        type="date"
        value={draft}
        min={EARLIEST_DAY}
        max={today}
        onChange={(e) => {
          setDraft(e.target.value)
          if (canReportOn(e.target.value)) onPick(e.target.value)
        }}
        onBlur={() => setDraft(value)}
      />
    </label>
  )
}

function Chevron({ back = false }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={back ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
    </svg>
  )
}

// ---------- One person ----------

// One person's period, in the shape Fillip's weekly reports take: the reporting period and who prepared it,
// then each day numbered, its work grouped by project (or customer, lead, other work, meetings), each task
// as its title and the description the person wrote. Then what is pending, next week's plan, time spent
// and challenges.
function PersonSheet({ orgId, me, names, userId, week }) {
  const self = userId === me?.id
  const enabled = Boolean(orgId && userId)
  const tasks = useQuery(['tasks', orgId, { person: userId }], ({ signal }) => tasksApi.allFor(orgId, { assignee: userId }, { signal }), { enabled })
  const timeAllowed = self || hasAccess(me, ACCESS.timeSummary)
  const time = useQuery(
    ['time-entries', orgId, { user: userId, from: week.from, to: week.to }],
    ({ signal }) => timeApi.timesheet(orgId, { date_from: week.from, date_to: week.to, user_id: self ? 'me' : userId }, { signal }),
    { enabled: enabled && timeAllowed, keepPrevious: true },
  )
  const projects = useQuery(['projects', orgId, 'names', 'all'], ({ signal }) => projectsApi.allFor(orgId, {}, { signal }), {
    enabled: enabled && hasAccess(me, ACCESS.projects),
  })
  const projectName = useMemo(() => new Map((projects.data ?? []).map((p) => [p.id, p.name])), [projects.data])
  const entries = timeAllowed && time.data ? time.data : null
  const report = useMemo(() => personWeek(tasks.data ?? [], entries, week), [tasks.data, entries, week])
  const days = useMemo(() => dayLog(tasks.data ?? [], entries, week), [tasks.data, entries, week])

  if (tasks.error) return <ErrorBanner error={tasks.error} onRetry={tasks.reload} />
  if (!tasks.data) return <PanelSkeleton panels={3} />

  const known = self ? me?.name : tasks.data.find((t) => t.assignee?.id === userId)?.assignee?.name || names.personName(userId)
  const name = known && known !== '—' ? known : null
  const counts = new Map()
  for (const t of tasks.data) if (t.owning_unit && !t.personal) counts.set(t.owning_unit.id, (counts.get(t.owning_unit.id) ?? 0) + 1)
  const team = self && me?.home_unit
    ? me.home_unit.name ?? names.unitName(me.home_unit)
    : names.unitName([...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null)
  const teamName = team && team !== '—' ? team : null
  const timeNote = !timeAllowed
    ? "Their time is shown only to people who may read everyone's time."
    : time.error
      ? 'The time logged could not be loaded, so work in progress is left out of the days.'
      : null
  const metaOf = (t) => taskMeta(t, { projectName, minutes: report.minutesByTask.get(t.id) })
  const workName = (work) => {
    if (work.kind === 'meetings') return 'Meetings & coordination'
    if (work.kind === 'project') return projectName.get(work.id) ?? 'A project'
    if (work.kind === 'subject') {
      if (work.label) return work.label
      const customer = work.type === 'revenue.client' ? names.customerName(work.id) : null
      return customer && customer !== '—' ? customer : work.type === 'revenue.lead' ? 'A lead' : 'A customer'
    }
    return 'Other work'
  }
  const anything = days.some((d) => d.items.length)

  return (
    <article className={`wr-sheet${time.refreshing ? ' is-refreshing' : ''}`}>
      <SheetHead facts={[['Reporting period', reportPeriod(week, days)], ['Prepared by', name ?? '—'], teamName ? ['Team', teamName] : null]} />
      {timeNote && <p className="wr-note">{timeNote}</p>}

      {anything ? (
        <ol className="wr-days">
          {days.map((d, i) => (
            <li key={d.day} className="wr-day">
              <h2>
                {i + 1}. {weekdayName(d.day)} – {longDate(d.day)}
                {report.minutesByDay?.[d.day] ? <span className="wr-day-time">{minutesText(report.minutesByDay[d.day])} logged</span> : null}
              </h2>
              {d.items.length === 0 ? (
                <p className="wr-empty">Nothing recorded.</p>
              ) : (
                groupWork(d.items).map((group) => (
                  <div key={group.work.key} className="wr-work">
                    <h3>{workName(group.work)}</h3>
                    <ul className="wr-items">
                      {group.items.map(({ task, finished }) => <WorkItem key={task.id} task={task} finished={finished} />)}
                    </ul>
                  </div>
                ))
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="wr-empty">
          No work was recorded in this period. A task shows here on the day it is finished, or on the day time is logged on it.
        </p>
      )}

      <section className="wr-section">
        <h2>Pending work</h2>
        {report.pending.length === 0 ? (
          <p className="wr-empty">Nothing is pending: no started work, and nothing due by the end of the week.</p>
        ) : (
          <ol className="wr-list">
            {report.pending.map((t) => (
              <TaskLine key={t.id} task={t} meta={[TASK_STATUS_LABELS[t.status] ?? t.status, ...dueMeta(t), ...metaOf(t)]} warn={isLate(t) ? lateText(t) : null} />
            ))}
          </ol>
        )}
      </section>

      <section className="wr-section">
        <h2>Next week&rsquo;s plan</h2>
        {report.plan.length === 0 ? (
          <p className="wr-empty">Nothing is due next week yet.</p>
        ) : (
          <ol className="wr-list">
            {report.plan.map((t) => <TaskLine key={t.id} task={t} meta={[...dueMeta(t), ...metaOf(t)]} />)}
          </ol>
        )}
        {report.later > 0 && (
          <p className="wr-more">
            {report.later === 1 ? '1 more open task is' : `${report.later} more open tasks are`} due later or has no due day.{' '}
            {self && <Link to="/tasks">Open my work</Link>}
          </p>
        )}
        {self && <Note orgId={orgId} userId={userId} week={week} field="plan" label="Notes for next week" hint="Anything to add to the plan that isn't a task yet." />}
      </section>

      {report.minutes !== null && (
        <section className="wr-section">
          <h2>Time spent</h2>
          {report.minutes === 0 ? (
            <p className="wr-empty">No time was logged in this period. Time logged on a task shows here.</p>
          ) : (
            <table className="wr-table">
              <thead><tr><th scope="col">Project</th><th scope="col" className="num">Time</th><th scope="col" className="num">Share</th></tr></thead>
              <tbody>
                {report.byProject.map((row) => (
                  <tr key={row.id ?? 'none'}>
                    <td>{row.id === null ? 'No project' : row.id === 'other' ? 'Tasks held by others now' : projectName.get(row.id) ?? 'A project'}</td>
                    <td className="num">{minutesText(row.minutes)}</td>
                    <td className="num">{Math.round((row.minutes / report.minutes) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row">Total</th><td className="num">{minutesText(report.minutes)}</td><td /></tr></tfoot>
            </table>
          )}
        </section>
      )}

      {self && (
        <section className="wr-section">
          <h2>Challenges</h2>
          <Note orgId={orgId} userId={userId} week={week} field="challenges" label="Challenges in this period" hint="What slowed the work down, and what help you need." />
        </section>
      )}

      <SheetFoot by={name} />
    </article>
  )
}

// One task in the day's log: its title, then what the person wrote about it (on the same line when it is
// one line, below when it runs over several), then the checklist steps they ticked.
function WorkItem({ task, finished }) {
  const description = (task.description ?? '').trim()
  const several = description.includes('\n')
  const steps = (task.checklist ?? []).filter((step) => step.done)
  return (
    <li className="wr-item">
      <p>
        <Link className="wr-item-title" to={`/tasks/${task.id}`}>{task.title}</Link>
        {!finished && <span className="wr-item-state"> (in progress)</span>}
        {description && !several && <> – {description}</>}
      </p>
      {several && <p className="wr-item-desc">{description}</p>}
      {steps.length > 0 && (
        <ul className="wr-steps">
          {steps.map((step) => <li key={step.id}>{step.text}</li>)}
        </ul>
      )}
    </li>
  )
}

// ---------- A team ----------

function TeamSheet({ orgId, me, names, units, unitId, unit, week }) {
  const enabled = Boolean(orgId && unitId)
  const unitIds = subtreeIds(units, unitId)
  const scope = unitIds.join()
  // The same requests (and cache) as the team dashboard: few units are asked for one by one.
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
  const members = useQuery(['team-members', orgId, unitId], ({ signal }) => teamApi.members(orgId, unitId, { signal }), {
    enabled: enabled && hasAccess(me, ACCESS.users),
  })
  const timeAllowed = hasAccess(me, ACCESS.timeSummary)
  const time = useQuery(
    ['time-summary', orgId, 'by-user', week.from, week.to],
    ({ signal }) => timeApi.summary(orgId, { date_from: week.from, date_to: week.to }, { signal }),
    { enabled: enabled && timeAllowed, keepPrevious: true },
  )
  const minutesByUser = useMemo(
    () => (time.data ? new Map((time.data.by_user ?? []).map((row) => [row.user_id, row.minutes])) : null),
    [time.data],
  )
  const memberIds = useMemo(() => (members.data ?? []).map((m) => m.id), [members.data])
  const team = useMemo(
    () => teamWeek([...(open.data ?? []), ...(finished.data ?? [])], memberIds, minutesByUser, week),
    [open.data, finished.data, memberIds, minutesByUser, week],
  )

  const error = open.error || finished.error
  if (error) return <ErrorBanner error={error} onRetry={() => { open.reload(); finished.reload() }} />
  if (!open.data || !finished.data) return <PanelSkeleton panels={3} />

  const nameById = new Map()
  for (const m of members.data ?? []) nameById.set(m.id, m.name)
  for (const t of [...open.data, ...finished.data]) if (t.assignee?.id && t.assignee.name && !nameById.has(t.assignee.id)) nameById.set(t.assignee.id, t.assignee.name)
  const nameOf = (id) => nameById.get(id) || names.personName(id)
  const rows = [...team.rows].sort((a, b) => (nameOf(a.userId) ?? '').localeCompare(nameOf(b.userId) ?? ''))
  const busy = rows.filter((r) => r.report.finished || r.report.pending.length || r.report.plan.length)
  const sum = team.totals
  const personLink = (id) => `/work-report?person=${id}&from=${week.from}&to=${week.to}`
  const teamName = unit?.name ?? names.unitName(unitId)
  const lines = [
    `${sum.finished ? `The team finished ${sum.finished} ${sum.finished === 1 ? 'task' : 'tasks'}${sum.finishedLate ? ` (${sum.finishedLate} after the due time)` : ''}` : 'The team finished nothing in this period'}${sum.minutes ? ` and logged ${minutesText(sum.minutes)}` : ''}.`,
    sum.pending ? `${sum.pending} ${sum.pending === 1 ? 'task' : 'tasks'} pending${sum.lateNow ? `, ${sum.lateNow} of them late` : ''}.` : 'Nothing pending.',
    sum.plan ? `${sum.plan} ${sum.plan === 1 ? 'task' : 'tasks'} planned for next week.` : null,
    team.queue ? `${team.queue} ${team.queue === 1 ? 'task waits' : 'tasks wait'} unassigned in the team's queue.` : null,
  ].filter(Boolean)

  return (
    <article className={`wr-sheet${time.refreshing || open.refreshing ? ' is-refreshing' : ''}`}>
      <SheetHead
        facts={[
          ['Reporting period', reportPeriod(week, dayLog(finished.data, null, week))],
          ['Team', `${teamName && teamName !== '—' ? teamName : 'Team'}${unitIds.length > 1 ? ', with the teams under it' : ''}`],
        ]}
      />
      <div className="wr-summary">{lines.map((line) => <p key={line}>{line}</p>)}</div>
      {!timeAllowed && <p className="wr-note">Time logged shows only for people who may read everyone&rsquo;s time.</p>}

      <section className="wr-section">
        <h2>People</h2>
        {rows.length === 0 ? (
          <p className="wr-empty">No one in this team has tasks yet.</p>
        ) : (
          <table className="wr-table">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col" className="num">Finished</th>
                <th scope="col" className="num">Pending</th>
                <th scope="col" className="num">Late now</th>
                <th scope="col" className="num">Next week</th>
                {timeAllowed && <th scope="col" className="num">Time</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.userId}>
                  <td><Link to={personLink(row.userId)}>{nameOf(row.userId)}</Link></td>
                  <td className="num">{row.report.finished}{row.report.finishedLate ? <span className="wr-late"> ({row.report.finishedLate} late)</span> : null}</td>
                  <td className="num">{row.report.pending.length}</td>
                  <td className={`num${row.report.lateNow ? ' wr-late' : ''}`}>{row.report.lateNow}</td>
                  <td className="num">{row.report.plan.length}</td>
                  {timeAllowed && <td className="num">{row.minutes ? minutesText(row.minutes) : '—'}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Team</th>
                <td className="num">{sum.finished}</td>
                <td className="num">{sum.pending}</td>
                <td className="num">{sum.lateNow}</td>
                <td className="num">{sum.plan}</td>
                {timeAllowed && <td className="num">{sum.minutes ? minutesText(sum.minutes) : '—'}</td>}
              </tr>
            </tfoot>
          </table>
        )}
        {team.queue > 0 && (
          <p className="wr-more">
            {team.queue} unassigned {team.queue === 1 ? 'task waits' : 'tasks wait'} in the team&rsquo;s queue. <Link to="/tasks?view=team&show=queue">Open the queue</Link>
          </p>
        )}
      </section>

      {busy.map((row) => (
        <section key={row.userId} className="wr-section wr-person">
          <h2><Link to={personLink(row.userId)}>{nameOf(row.userId)}</Link></h2>
          <div className="wr-columns">
            <ShortList title="Completed" tasks={row.report.completed.flatMap((g) => g.tasks)} warnOf={(x) => (finishedLate(x) ? 'late' : null)} more={personLink(row.userId)} all />
            <ShortList title="Pending" tasks={row.report.pending} warnOf={(x) => (isLate(x) ? 'late' : null)} more={personLink(row.userId)} />
            <ShortList title="Next week" tasks={row.report.plan} more={personLink(row.userId)} />
          </div>
        </section>
      ))}

      <SheetFoot by={null} team />
    </article>
  )
}

function ShortList({ title, tasks, warnOf = () => null, more, all = false }) {
  const shown = all ? tasks : tasks.slice(0, TEAM_PREVIEW)
  return (
    <div className="wr-short">
      <h3>{title} <span>{tasks.length}</span></h3>
      {tasks.length === 0 ? (
        <p className="wr-empty">None</p>
      ) : (
        <ul>
          {shown.map((t) => (
            <li key={t.id}>
              <Link to={`/tasks/${t.id}`}>{t.title}</Link>
              {warnOf(t) && <span className="wr-late"> {warnOf(t)}</span>}
            </li>
          ))}
        </ul>
      )}
      {shown.length < tasks.length && <Link className="wr-more-link" to={more}>{tasks.length - shown.length} more</Link>}
    </div>
  )
}

// ---------- Shared parts of the sheet ----------

// The sheet's top: the report's name, then its facts (reporting period, who prepared it, the team), as
// Fillip's weekly reports start. Empty facts are left out.
function SheetHead({ facts }) {
  return (
    <header className="wr-head">
      <img className="wr-logo" src={logo} alt="Fillip Technologies" />
      <div className="wr-title">
        <h2>Work report</h2>
        <dl className="wr-facts">
          {facts.filter(Boolean).map(([label, value]) => (
            <div key={label}>
              <dt>{label}:</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  )
}

function SheetFoot({ by, team = false }) {
  return (
    <footer className="wr-foot">
      <p>
        Prepared from Growth Management on {STAMP.format(new Date())}. Saturdays and Sundays show only when there was work on them, and in
        a period longer than two weeks so do other days; pending work and the plan show tasks as they stand now.
      </p>
      <div className="wr-sign" aria-hidden="true">
        <span>{team ? 'Team head' : `Submitted by${by ? `: ${by}` : ''}`}</span>
        <span>Reviewed by</span>
      </div>
    </footer>
  )
}

function TaskLine({ task, meta, warn = null }) {
  return (
    <li className="wr-line">
      <span className="wr-line-main">
        <Link to={`/tasks/${task.id}`}>{task.title}</Link>
        <span className="wr-meta">
          {warn && <span className="wr-late">{warn}</span>}
          {meta.filter(Boolean).map((m) => <span key={m}>{m}</span>)}
        </span>
      </span>
    </li>
  )
}

function taskMeta(task, { projectName, minutes }) {
  return [
    task.work_unit_id ? projectName.get(task.work_unit_id) ?? null : null,
    minutes ? `${minutesText(minutes)} logged in this period` : null,
  ]
}

const dueMeta = (task) => (task.due_at ? [`due ${formatDay(task.due_at)}`] : ['no due day'])

function lateText(task) {
  const days = daysBetween(dayOfTime(task.due_at), dayOfTime(new Date()))
  return days >= 1 ? `late by ${days} ${days === 1 ? 'day' : 'days'}` : 'late'
}

// A note the person adds to their own report (challenges, plan notes). Kept in this browser per period and
// printed with the report; nothing is sent to the server.
function Note({ orgId, userId, week, field, label, hint }) {
  const storeKey = `fbos_work_report:${orgId}:${userId}:${periodKey(week)}:${field}`
  return <NoteBox key={storeKey} storeKey={storeKey} label={label} hint={hint} />
}

function NoteBox({ storeKey, label, hint }) {
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(storeKey) ?? ''
    } catch {
      return ''
    }
  })
  const change = (value) => {
    setText(value)
    try {
      if (value.trim()) localStorage.setItem(storeKey, value)
      else localStorage.removeItem(storeKey)
    } catch {
      // Private windows may refuse storage; the note still prints from what is on screen.
    }
  }
  const id = `wr-note-${storeKey}`
  return (
    <div className={`wr-notes${text.trim() ? '' : ' is-empty'}`}>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={3} value={text} placeholder={hint} onChange={(e) => change(e.target.value)} />
      <p className="wr-hint">Kept on this computer and printed with the report.</p>
      <div className="wr-print-text">{text}</div>
    </div>
  )
}
