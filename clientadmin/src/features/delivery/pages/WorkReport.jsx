import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '@/features/delivery/work-report.css'
import logo from '@/assets/brand/fillip-logo-name.png'
import { projectsApi, tasksApi, teamApi, timeApi } from '@/features/delivery/api.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { isLate, subtreeIds } from '@/features/delivery/teamDashboard.js'
import { TASK_STATUS_LABELS, OPEN_TASK_STATUSES, formatDay } from '@/features/delivery/utils.js'
import {
  DEFAULT_REPORT_SECTIONS, EARLIEST_DAY, canReportOn, dayLog, dayOfTime, finishedLate, groupWork, isoDay, longDate,
  minutesText, parseDay, parseReportSections, periodFromParams, periodKey, personWeek, pickDay, presetOf,
  reportPeriod, shiftWeek, teamWeek, thisMonthRange, weekOf, weekdayName,
} from '@/features/delivery/workReport.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// The work report people hand in on Friday (the PDF's 12.3 Daily Work Reporting): one sheet per person or
// per team, for this week's Monday to today, last week, this month or any custom days, ready to print or
// save as PDF. Notes and section toggles stay in this browser. Rules in workReport.js.
const STAMP = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const TEAM_PREVIEW = 8

const PRESETS = [
  ['this_week', 'This week'],
  ['last_week', 'Last week'],
  ['this_month', 'This month'],
  ['custom', 'Custom'],
]

const daysBetween = (fromDay, toDay) => Math.round((parseDay(toDay) - parseDay(fromDay)) / 864e5)

function readStored(key) {
  if (!key) return ''
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function useStoredNote(storeKey) {
  const [entry, setEntry] = useState(() => ({ key: storeKey, value: readStored(storeKey) }))
  const value = entry.key === storeKey ? entry.value : readStored(storeKey)

  useEffect(() => {
    setEntry((prev) => (prev.key === storeKey ? prev : { key: storeKey, value: readStored(storeKey) }))
  }, [storeKey])

  const setValue = (next) => {
    setEntry({ key: storeKey, value: next })
    if (!storeKey) return
    try {
      if (next.trim()) localStorage.setItem(storeKey, next)
      else localStorage.removeItem(storeKey)
    } catch {
      // Private windows may refuse storage; the note still shows and prints from state.
    }
  }
  return [value, setValue]
}

function readSections(userId) {
  try {
    return parseReportSections(localStorage.getItem(`fbos_work_report_sections:${userId || 'anon'}`))
  } catch {
    return { ...DEFAULT_REPORT_SECTIONS }
  }
}

function useReportSections(userId) {
  const storageKey = `fbos_work_report_sections:${userId || 'anon'}`
  const [entry, setEntry] = useState(() => ({ key: storageKey, value: readSections(userId) }))
  const sections = entry.key === storageKey ? entry.value : readSections(userId)

  useEffect(() => {
    setEntry((prev) => (prev.key === storageKey ? prev : { key: storageKey, value: readSections(userId) }))
  }, [storageKey, userId])

  const toggle = (name) => {
    setEntry((prev) => {
      const current = prev.key === storageKey ? prev.value : readSections(userId)
      const next = { ...current, [name]: !current[name] }
      try {
        localStorage.setItem(storageKey, JSON.stringify(next))
      } catch {
        // Storage unavailable; selection still applies for this visit.
      }
      return { key: storageKey, value: next }
    })
  }
  return [sections, toggle]
}

export default function WorkReport() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const [params, setParams] = useSearchParams()
  const canTeam = hasAccess(me, ACCESS.teamDashboard)
  const timeSummaryAllowed = hasAccess(me, ACCESS.timeSummary)
  const view = canTeam && params.get('view') === 'team' ? 'team' : 'person'
  const fromParam = params.get('from')
  const toParam = params.get('to')
  const weekParam = params.get('week')
  const today = isoDay(new Date())
  const nowDate = useMemo(() => parseDay(today), [today])
  const week = useMemo(
    () => periodFromParams({ from: fromParam, to: toParam, week: weekParam }, nowDate),
    [fromParam, toParam, weekParam, nowDate],
  )
  const personId = (canTeam && params.get('person')) || me?.id
  const self = view === 'person' && personId === me?.id

  const [chosenPreset, setChosenPreset] = useState(null)
  const monthRange = useMemo(() => thisMonthRange(nowDate), [nowDate])
  const isMonthMatch = week.from === monthRange.from && week.to === monthRange.to
  const autoPreset = presetOf(week, nowDate)
  const activePreset =
    chosenPreset === 'custom'
      ? 'custom'
      : chosenPreset === 'this_month' && isMonthMatch
        ? 'this_month'
        : autoPreset

  const [sections, toggleSection] = useReportSections(me?.id)

  const noteBase = orgId && personId ? `fbos_work_report:${orgId}:${personId}:${periodKey(week)}` : null
  const [challengesText, setChallengesText] = useStoredNote(self && noteBase ? `${noteBase}:challenges` : null)
  const [planText, setPlanText] = useStoredNote(self && noteBase ? `${noteBase}:plan` : null)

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

  const choosePreset = (preset) => {
    if (preset === 'this_week') {
      setChosenPreset(null)
      go({ week: null, from: null, to: null })
    } else if (preset === 'last_week') {
      setChosenPreset(null)
      go({ week: shiftWeek(weekOf(nowDate), -1).from, from: null, to: null })
    } else if (preset === 'this_month') {
      setChosenPreset('this_month')
      go({ week: null, from: monthRange.from, to: monthRange.to })
    } else {
      setChosenPreset('custom')
    }
  }

  const pick = (end, day) => {
    setChosenPreset('custom')
    go({ week: null, ...pickDay(week, end, day) })
  }

  const people = names.people ? [...names.people].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')) : null
  // A whole week is named by its start: the sheet says where it ends, which depends on weekend work.
  const periodText = week.kind === 'week' ? `Week of ${longDate(week.from)}` : reportPeriod(week)
  const showTimeToggle = view === 'person' || timeSummaryAllowed

  return (
    <div className="wr">
      <div className="wr-bar">
        <h1>Work report</h1>
        <button type="button" className="btn" onClick={() => window.print()}>Print or save as PDF</button>
      </div>

      <div className="wr-preset-bar">
        <div className="segmented" role="group" aria-label="Reporting period">
          {PRESETS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={activePreset === key ? 'active' : ''}
              aria-pressed={activePreset === key}
              onClick={() => choosePreset(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {activePreset !== 'custom' && <span className="wr-period-text">{periodText}</span>}
        {activePreset === 'custom' && (
          <div className="wr-custom-dates">
            <DayInput label="From" value={week.from} today={today} onPick={(day) => pick('from', day)} />
            <DayInput label="To" value={week.to} today={today} onPick={(day) => pick('to', day)} />
          </div>
        )}
      </div>

      <div className="wr-layout">
        <div className="wr-main">
          {view === 'team' ? (
            unitId ? (
              <TeamSheet
                orgId={orgId}
                me={me}
                names={names}
                units={units}
                unitId={unitId}
                unit={unitOptions.find((u) => u.id === unitId)}
                week={week}
                sections={sections}
              />
            ) : (
              <p className="wr-empty-page">You don&apos;t belong to a team yet, so there is no team report to show.</p>
            )
          ) : (
            <PersonSheet
              orgId={orgId}
              me={me}
              names={names}
              userId={personId}
              week={week}
              sections={sections}
              challengesText={self ? challengesText : ''}
              planText={self ? planText : ''}
            />
          )}
        </div>

        <aside className="wr-side" aria-label="Report options">
          {canTeam && (
            <section className="wr-side-section">
              <h2>Whose report</h2>
              <div className="segmented" role="group" aria-label="Whose report">
                <button
                  type="button"
                  className={view === 'person' ? 'active' : ''}
                  aria-pressed={view === 'person'}
                  onClick={() => go({ view: null })}
                >
                  Person
                </button>
                <button
                  type="button"
                  className={view === 'team' ? 'active' : ''}
                  aria-pressed={view === 'team'}
                  onClick={() => go({ view: 'team' })}
                >
                  Team
                </button>
              </div>
              {view === 'person' && people && (
                <select aria-label="Person" value={personId} onChange={(e) => go({ person: e.target.value === me?.id ? null : e.target.value })}>
                  <option value={me?.id}>Me</option>
                  {people.filter((p) => p.id !== me?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
              {view === 'team' && unitOptions.length > 0 && (
                <select aria-label="Team" value={unitId ?? ''} onChange={(e) => go({ team: e.target.value })}>
                  {unitOptions.map((u) => <option key={u.id} value={u.id}>{u.name ?? 'Team'}</option>)}
                </select>
              )}
            </section>
          )}

          {self && (
            <section className="wr-side-section">
              <h2>Before you hand it in</h2>
              <div className="wr-side-field">
                <label htmlFor="wr-challenges">Challenges</label>
                <textarea
                  id="wr-challenges"
                  rows={3}
                  value={challengesText}
                  placeholder="What slowed the work down, and what help you need."
                  onChange={(e) => setChallengesText(e.target.value)}
                />
              </div>
              <div className="wr-side-field">
                <label htmlFor="wr-plan-notes">Notes for next week</label>
                <textarea
                  id="wr-plan-notes"
                  rows={3}
                  value={planText}
                  placeholder="Anything to add to the plan that isn't a task yet."
                  onChange={(e) => setPlanText(e.target.value)}
                />
              </div>
              <p className="wr-side-hint">Kept on this computer and printed with the report.</p>
            </section>
          )}

          <section className="wr-side-section">
            <h2>Show in the report</h2>
            <div className="wr-checks">
              {showTimeToggle && (
                <label className="wr-check">
                  <input type="checkbox" checked={sections.time} onChange={() => toggleSection('time')} />
                  <span>Time spent</span>
                </label>
              )}
              <label className="wr-check">
                <input type="checkbox" checked={sections.pending} onChange={() => toggleSection('pending')} />
                <span>Pending work</span>
              </label>
              <label className="wr-check">
                <input type="checkbox" checked={sections.plan} onChange={() => toggleSection('plan')} />
                <span>Next week&rsquo;s plan</span>
              </label>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

// One end of the custom reporting period. Only a valid non-future day is passed on; leaving the box
// restores the last good value.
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

function TickIcon() {
  return (
    <svg className="wr-tick" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 13l4 4L19 7" />
    </svg>
  )
}

// ---------- One person ----------

function PersonSheet({ orgId, me, names, userId, week, sections, challengesText, planText }) {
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
  const hasChallenges = self && Boolean(challengesText.trim())
  const hasPlanNote = self && Boolean(planText.trim())

  return (
    <article className={`wr-sheet${time.refreshing ? ' is-refreshing' : ''}`}>
      <SheetHead facts={[['Reporting period', reportPeriod(week, days)], ['Prepared by', name ?? '—'], teamName ? ['Team', teamName] : null]} />

      <div className="wr-stats" aria-label="Summary">
        <div className="wr-stat">
          <span className="wr-stat-label">Finished</span>
          <span className="wr-stat-value">{report.finished}</span>
        </div>
        <div className="wr-stat">
          <span className="wr-stat-label">Pending</span>
          <span className="wr-stat-value">{report.pending.length}</span>
        </div>
        <div className="wr-stat">
          <span className="wr-stat-label">Late</span>
          <span className={`wr-stat-value${report.lateNow > 0 ? ' wr-late' : ''}`}>{report.lateNow}</span>
        </div>
        {report.minutes !== null && (
          <div className="wr-stat">
            <span className="wr-stat-label">Time logged</span>
            <span className="wr-stat-value">{minutesText(report.minutes)}</span>
          </div>
        )}
      </div>

      {timeNote && <p className="wr-note">{timeNote}</p>}

      {anything ? (
        <ul className="wr-days">
          {days.map((d) => {
            const mins = report.minutesByDay?.[d.day] ?? 0
            return (
              <li key={d.day} className="wr-day">
                <div className="wr-day-head">
                  <h2 className="wr-day-weekday">{weekdayName(d.day)}</h2>
                  <span className="wr-day-date">{longDate(d.day)}</span>
                </div>
                <div className="wr-day-body">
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
                </div>
                <div className="wr-day-time">{mins ? minutesText(mins) : ''}</div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="wr-empty">
          No work was recorded in this period. A task shows here on the day it is finished, or on the day time is logged on it.
        </p>
      )}

      {sections.pending && (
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
      )}

      {sections.plan && (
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
          {hasPlanNote && <p className="wr-note-text">{planText}</p>}
        </section>
      )}

      {!sections.plan && hasPlanNote && (
        <section className="wr-section">
          <h2>Notes for next week</h2>
          <p className="wr-note-text">{planText}</p>
        </section>
      )}

      {sections.time && report.minutes !== null && (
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

      {hasChallenges && (
        <section className="wr-section">
          <h2>Challenges</h2>
          <p className="wr-note-text">{challengesText}</p>
        </section>
      )}

      <SheetFoot by={name} />
    </article>
  )
}

function WorkItem({ task, finished }) {
  const description = (task.description ?? '').trim()
  const several = description.includes('\n')
  const steps = (task.checklist ?? []).filter((step) => step.done)
  return (
    <li className="wr-item">
      <p className="wr-item-row">
        {finished && (
          <span className="wr-item-mark">
            <TickIcon />
            <span className="visually-hidden">Finished</span>
          </span>
        )}
        <span>
          <Link className="wr-item-title" to={`/tasks/${task.id}`}>{task.title}</Link>
          {!finished && <span className="wr-item-state"> · In progress</span>}
          {description && !several && <> – {description}</>}
        </span>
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

function TeamSheet({ orgId, me, names, units, unitId, unit, week, sections }) {
  const enabled = Boolean(orgId && unitId)
  const unitIds = subtreeIds(units, unitId)
  const scope = unitIds.join()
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
  const showTime = timeAllowed && sections.time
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
  const busy = rows.filter((r) => r.report.finished || (sections.pending && r.report.pending.length) || (sections.plan && r.report.plan.length))
  const sum = team.totals
  const personLink = (id) => `/work-report?person=${id}&from=${week.from}&to=${week.to}`
  const teamName = unit?.name ?? names.unitName(unitId)
  const lines = [
    `${sum.finished ? `The team finished ${sum.finished} ${sum.finished === 1 ? 'task' : 'tasks'}${sum.finishedLate ? ` (${sum.finishedLate} after the due time)` : ''}` : 'The team finished nothing in this period'}${showTime && sum.minutes ? ` and logged ${minutesText(sum.minutes)}` : ''}.`,
    sections.pending ? (sum.pending ? `${sum.pending} ${sum.pending === 1 ? 'task' : 'tasks'} pending${sum.lateNow ? `, ${sum.lateNow} of them late` : ''}.` : 'Nothing pending.') : null,
    sections.plan && sum.plan ? `${sum.plan} ${sum.plan === 1 ? 'task' : 'tasks'} planned for next week.` : null,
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
          <div className="wr-table-scroll">
            <table className="wr-table">
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col" className="num">Finished</th>
                  {sections.pending && <th scope="col" className="num">Pending</th>}
                  {sections.pending && <th scope="col" className="num">Late now</th>}
                  {sections.plan && <th scope="col" className="num">Next week</th>}
                  {showTime && <th scope="col" className="num">Time</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.userId}>
                    <td><Link to={personLink(row.userId)}>{nameOf(row.userId)}</Link></td>
                    <td className="num">{row.report.finished}{row.report.finishedLate ? <span className="wr-late"> ({row.report.finishedLate} late)</span> : null}</td>
                    {sections.pending && <td className="num">{row.report.pending.length}</td>}
                    {sections.pending && <td className={`num${row.report.lateNow ? ' wr-late' : ''}`}>{row.report.lateNow}</td>}
                    {sections.plan && <td className="num">{row.report.plan.length}</td>}
                    {showTime && <td className="num">{row.minutes ? minutesText(row.minutes) : '—'}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Team</th>
                  <td className="num">{sum.finished}</td>
                  {sections.pending && <td className="num">{sum.pending}</td>}
                  {sections.pending && <td className="num">{sum.lateNow}</td>}
                  {sections.plan && <td className="num">{sum.plan}</td>}
                  {showTime && <td className="num">{sum.minutes ? minutesText(sum.minutes) : '—'}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {team.queue > 0 && (
          <p className="wr-more">
            {team.queue} unassigned {team.queue === 1 ? 'task waits' : 'tasks wait'} in the team&rsquo;s queue. <Link to="/tasks?view=team&show=queue">Open the queue</Link>
          </p>
        )}
      </section>

      {busy.map((row) => {
        const listCount = 1 + (sections.pending ? 1 : 0) + (sections.plan ? 1 : 0)
        return (
          <section key={row.userId} className="wr-section wr-person">
            <h2><Link to={personLink(row.userId)}>{nameOf(row.userId)}</Link></h2>
            <div className={`wr-columns cols-${listCount}`}>
              <ShortList title="Completed" tasks={row.report.completed.flatMap((g) => g.tasks)} warnOf={(x) => (finishedLate(x) ? 'late' : null)} more={personLink(row.userId)} all />
              {sections.pending && <ShortList title="Pending" tasks={row.report.pending} warnOf={(x) => (isLate(x) ? 'late' : null)} more={personLink(row.userId)} />}
              {sections.plan && <ShortList title="Next week" tasks={row.report.plan} more={personLink(row.userId)} />}
            </div>
          </section>
        )
      })}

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
