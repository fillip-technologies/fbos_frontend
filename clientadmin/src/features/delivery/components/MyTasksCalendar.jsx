import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '@/features/delivery/tasks.css'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { tasksApi } from '@/features/delivery/api.js'
import { OPEN_TASK_STATUSES, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '@/features/delivery/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// My tasks as a calendar — a month grid (the default), a week agenda or a day view. A done task sits on the day
// it was finished, so you can see what you did when; everything still open sits on the day it is due.
// Sundays default to Leave when no tasks are scheduled on them; if someone adds or works a task on Sunday,
// those tasks show normally. Tasks you made for yourself with no date sit in a strip up top.
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const KNOWN_CATS = ['software', 'sales', 'creative', 'operations', 'general']
const CAT_LABELS = {
  software: 'Software',
  sales: 'Sales',
  creative: 'Creative',
  operations: 'Operations',
  general: 'General',
}
const MAX = 100 // the task list caps a page at 100
const UNDATE_PREVIEW = 6
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const parseIsoDate = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

const ChevronLeft = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 18l-6-6 6-6" />
  </svg>
)

const ChevronRight = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18l6-6-6-6" />
  </svg>
)

const CalendarBlankIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="17" rx="3" />
    <path d="M8 2v4M16 2v4M3 9.5h18" />
  </svg>
)

function toneFor(task, startOfToday) {
  if (task.status === 'done') return 'done'
  if (task.status === 'cancelled') return 'cancelled'
  if (task.due_at && OPEN_TASK_STATUSES.includes(task.status) && new Date(task.due_at) < startOfToday) return 'overdue'
  return 'open'
}

// The datetime a task hangs off: when it was finished for a done task, otherwise when it is due.
function whenOf(task) {
  if (task.status === 'done' && task.completed_at) return task.completed_at
  return task.due_at || task.completed_at || null
}
function dayOf(task) {
  const dt = whenOf(task)
  return dt ? iso(new Date(dt)) : null
}
function timeOf(task) {
  const dt = whenOf(task)
  if (!dt) return null
  const d = new Date(dt)
  if (d.getHours() === 0 && d.getMinutes() === 0) return null // stored as a plain day
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
}
function catOf(task) {
  const d = task.task_type?.discipline
  return KNOWN_CATS.includes(d) ? d : 'general'
}
function isHighPriority(task) {
  return task.priority === 'p1' || task.priority === 'p2'
}

// userId: whose assigned work to show. Omit (or null) for the signed-in person's own.
export default function MyTasksCalendar({ orgId, userId = null }) {
  const { user: me } = useAuth()
  const assignee = userId || 'me'
  const canCreate = !userId && hasAccess(me, ACCESS.createTasks)
  const personalOnly = !hasAccess(me, ACCESS.manageTasks)
  const newTaskPath = (dayIso) => `/tasks/new?${personalOnly ? 'personal=1&' : ''}due=${dayIso}`

  const navigate = useNavigate()
  const now = new Date()
  const todayKey = iso(now)
  const startOfToday = useMemo(() => parseIsoDate(todayKey), [todayKey])
  const [anchor, setAnchor] = useState(startOfToday) // the day the view is centred on
  const [view, setView] = useState('month') // 'day' | 'week' | 'month'
  const [selected, setSelected] = useState(null) // iso day whose full list is open
  const [filter, setFilter] = useState('all') // 'all' | 'overdue' | <cat>
  const [showAllUndated, setShowAllUndated] = useState(false)

  // One fetch of my recent tasks (newest first); the view buckets them by day on the client, so
  // moving between weeks or months never refetches. assignee 'me' already covers tasks I made myself.
  const { data, error, loading, refreshing, reload } = useQuery(
    ['tasks', orgId, 'calendar', assignee],
    ({ signal }) => tasksApi.list(orgId, { assignee, limit: MAX }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const tasks = data?.data ?? []
  const capped = Boolean(data?.page?.has_more)

  const presentCats = useMemo(() => {
    const seen = new Set(tasks.map(catOf))
    return KNOWN_CATS.filter((c) => seen.has(c))
  }, [tasks])

  const hasOverdue = useMemo(
    () => tasks.some((t) => toneFor(t, startOfToday) === 'overdue'),
    [tasks, startOfToday]
  )

  const activeFilter = filter === 'overdue' && !hasOverdue
    ? 'all'
    : (filter !== 'all' && filter !== 'overdue' && !presentCats.includes(filter))
      ? 'all'
      : filter

  const visibleTasks = useMemo(() => {
    if (activeFilter === 'all') return tasks
    if (activeFilter === 'overdue') return tasks.filter((t) => toneFor(t, startOfToday) === 'overdue')
    return tasks.filter((t) => catOf(t) === activeFilter)
  }, [tasks, activeFilter, startOfToday])

  const { byDay, undated } = useMemo(() => {
    const map = new Map()
    const open = []
    for (const t of visibleTasks) {
      const key = dayOf(t)
      if (!key) {
        if (OPEN_TASK_STATUSES.includes(t.status)) open.push(t)
        continue
      }
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(t)
    }
    for (const list of map.values()) list.sort((a, b) => new Date(whenOf(a) || 0) - new Date(whenOf(b) || 0))
    return { byDay: map, undated: open }
  }, [visibleTasks])

  const cardClass = (t) => {
    const tone = toneFor(t, startOfToday)
    const st = tone === 'overdue' ? ' is-overdue' : tone === 'done' ? ' is-done' : tone === 'cancelled' ? ' is-cancelled' : ''
    return `cat-${catOf(t)}${st}`
  }

  // This week, Monday first.
  const weekStart = addDays(anchor, -((anchor.getDay() + 6) % 7))
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const anchorKey = iso(anchor)
  const anchorIsSunday = anchor.getDay() === 0
  const dayItems = byDay.get(anchorKey) ?? []

  // This month, as a wall-calendar grid (neighbouring days shown faded, no blank squares).
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
  const gridStart = addDays(first, -((first.getDay() + 6) % 7))
  const monthRows = Math.ceil(((first.getDay() + 6) % 7 + last.getDate()) / 7)
  const cells = Array.from({ length: monthRows * 7 }, (_, i) => addDays(gridStart, i))

  const weekLabel = `${weekStart.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${weekDays[6].toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
  const headLabel = view === 'month'
    ? first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
    : view === 'day'
      ? anchor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
      : weekLabel

  const rangeTasks = useMemo(() => {
    if (view === 'day') return dayItems
    if (view === 'week') {
      const start = iso(weekStart)
      const end = iso(weekDays[6])
      return visibleTasks.filter((t) => {
        const k = dayOf(t)
        return k && k >= start && k <= end
      })
    }
    const ym = iso(first).slice(0, 7)
    return visibleTasks.filter((t) => (dayOf(t) ?? '').slice(0, 7) === ym)
  }, [view, dayItems, visibleTasks, weekStart, weekDays, first])

  const inRange = rangeTasks.length
  const overdueInRange = rangeTasks.filter((t) => toneFor(t, startOfToday) === 'overdue').length
  const doneInRange = rangeTasks.filter((t) => t.status === 'done').length

  const step = (delta) => {
    setSelected(null)
    setAnchor((a) => {
      const d = new Date(a.getFullYear(), a.getMonth(), a.getDate())
      if (view === 'day') d.setDate(d.getDate() + delta)
      else if (view === 'week') d.setDate(d.getDate() + delta * 7)
      else d.setMonth(d.getMonth() + delta)
      return d
    })
  }
  const pickDay = (d) => { setSelected(null); setAnchor(new Date(d.getFullYear(), d.getMonth(), d.getDate())) }
  const goToday = () => { setSelected(null); setAnchor(startOfToday) }
  const toggleFilter = (next) => setFilter((cur) => (cur === next ? 'all' : next))

  const selectedTasks = selected ? (byDay.get(selected) ?? []) : []
  const selectedIsSunday = selected ? parseIsoDate(selected).getDay() === 0 : false
  const selectedLabel = selected
    ? parseIsoDate(selected).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : ''

  const visibleUndated = showAllUndated ? undated : undated.slice(0, UNDATE_PREVIEW)

  const renderCard = (t) => {
    const time = timeOf(t)
    const tone = toneFor(t, startOfToday)
    const urgent = isHighPriority(t)
    return (
      <button
        key={t.id}
        type="button"
        className={`calc ${cardClass(t)}`}
        title={`${t.title} — ${TASK_STATUS_LABELS[t.status] ?? t.status}`}
        onClick={(e) => { e.stopPropagation(); navigate(`/tasks/${t.id}`) }}
      >
        {(time || urgent || tone === 'overdue') && (
          <span className="calc-meta">
            {time && <span className="calc-time">{time}</span>}
            {tone === 'overdue' && <span className="calc-flag">Overdue</span>}
            {urgent && (
              <span
                className={`cal-prio ${t.priority}`}
                title={TASK_PRIORITY_LABELS[t.priority]}
              />
            )}
          </span>
        )}
        <span className="calc-title">{t.title}</span>
        {(t.code || t.status) && (
          <span className="calc-foot">
            {t.code && <span className="calc-code">{t.code}</span>}
            <span>{TASK_STATUS_LABELS[t.status] ?? t.status}</span>
          </span>
        )}
      </button>
    )
  }

  return (
    <section className="cal">
      <div className="cal-head">
        <div className="cal-head-main">
          <h2 className="cal-title">{headLabel}</h2>
          <div className="cal-sub">
            <span className="cal-count">{inRange} task{inRange === 1 ? '' : 's'} this {view}</span>
            {overdueInRange > 0 && <span className="cal-stat-pill is-overdue">{overdueInRange} overdue</span>}
            {doneInRange > 0 && <span className="cal-stat-pill is-done">{doneInRange} done</span>}
            <span className="cal-sub-hint muted small">Done tasks sit on the day finished · Sundays are leave</span>
          </div>
        </div>
        <div className="cal-toolbar">
          <div className="segmented cal-views" role="group" aria-label="Calendar view">
            <button type="button" className={view === 'day' ? 'active' : ''} aria-pressed={view === 'day'} onClick={() => { setSelected(null); setView('day') }}>Day</button>
            <button type="button" className={view === 'week' ? 'active' : ''} aria-pressed={view === 'week'} onClick={() => { setSelected(null); setView('week') }}>Week</button>
            <button type="button" className={view === 'month' ? 'active' : ''} aria-pressed={view === 'month'} onClick={() => { setSelected(null); setView('month') }}>Month</button>
          </div>
          <div className="cal-nav" role="group" aria-label="Navigate calendar">
            <button type="button" className="cal-nav-btn" onClick={() => step(-1)} aria-label={`Previous ${view}`}>
              <ChevronLeft />
            </button>
            <button type="button" className="cal-nav-today" onClick={goToday}>Today</button>
            <button type="button" className="cal-nav-btn" onClick={() => step(1)} aria-label={`Next ${view}`}>
              <ChevronRight />
            </button>
          </div>
        </div>
      </div>

      <ErrorBanner error={error} onRetry={reload} />

      {undated.length > 0 && (
        <div className="cal-undated">
          <div className="cal-undated-head">
            <span className="cal-undated-label">No date yet</span>
            <span className="cal-undated-count">{undated.length}</span>
          </div>
          <div className="cal-undated-items">
            {visibleUndated.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`cal-undated-chip ${cardClass(t)}`}
                title={`${t.title} — ${TASK_STATUS_LABELS[t.status] ?? t.status}`}
                onClick={() => navigate(`/tasks/${t.id}`)}
              >
                <span className="cal-undated-dot" aria-hidden="true" />
                <span className="cal-undated-title">{t.title}</span>
                {isHighPriority(t) && <span className={`cal-prio ${t.priority}`} title={TASK_PRIORITY_LABELS[t.priority]} />}
              </button>
            ))}
            {undated.length > UNDATE_PREVIEW && (
              <button
                type="button"
                className="cal-undated-toggle"
                onClick={() => setShowAllUndated((s) => !s)}
              >
                {showAllUndated ? 'Show fewer' : `+${undated.length - UNDATE_PREVIEW} more`}
              </button>
            )}
          </div>
        </div>
      )}

      {loading && !data ? (
        <div className="cal-surface cal-skeleton" aria-busy="true" aria-label="Loading tasks calendar">
          <div className="cal-grid">
            {WEEKDAYS.map((w) => <div key={w} className="cal-dow">{w}</div>)}
            {Array.from({ length: 35 }, (_, i) => (
              <div key={i} className="cal-cell cal-skel-cell">
                <span className="skeleton cal-skel-num" />
                {i % 3 === 0 && <span className="skeleton cal-skel-bar" />}
                {i % 5 === 1 && <span className="skeleton cal-skel-bar short" />}
              </div>
            ))}
          </div>
        </div>
      ) : view === 'day' ? (
        <div className={`cal-surface cald${refreshing ? ' is-refreshing' : ''}`}>
          <div className="cald-top">
            <div>
              <p className="cald-date">{anchor.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              <h3 className="cald-big">{anchorKey === todayKey ? 'Today' : anchor.toLocaleDateString('en-IN', { weekday: 'long' })}</h3>
            </div>
            <div className="cald-summary">
              {anchorIsSunday && <span className="cal-leave-badge">Sunday leave</span>}
              <span>{dayItems.length} scheduled</span>
              {dayItems.filter((t) => toneFor(t, startOfToday) === 'overdue').length > 0 && (
                <span className="cald-summary-overdue">
                  {dayItems.filter((t) => toneFor(t, startOfToday) === 'overdue').length} overdue
                </span>
              )}
              {canCreate && (
                <button type="button" className="btn secondary small-btn" onClick={() => navigate(newTaskPath(anchorKey))}>
                  + Add task
                </button>
              )}
            </div>
          </div>

          <div className="cald-strip">
            {weekDays.map((d) => {
              const key = iso(d)
              const list = byDay.get(key) ?? []
              const n = list.length
              const isSun = d.getDay() === 0
              const dayOverdue = list.some((t) => toneFor(t, startOfToday) === 'overdue')
              return (
                <button
                  key={key}
                  type="button"
                  className={`cald-day${key === anchorKey ? ' sel' : ''}${key === todayKey ? ' today' : ''}${isSun ? ' sunday' : ''}`}
                  aria-label={`${d.toLocaleDateString('en-IN', { weekday: 'long' })} ${d.getDate()}${isSun && n === 0 ? ', Leave' : `, ${n} task${n === 1 ? '' : 's'}`}`}
                  aria-pressed={key === anchorKey}
                  onClick={() => pickDay(d)}
                >
                  <span className="cald-day-dow">{WEEKDAYS[(d.getDay() + 6) % 7]}</span>
                  <span className="cald-day-num">{d.getDate()}</span>
                  <span className={`cald-day-dot${n ? (dayOverdue ? ' overdue' : ' on') : (isSun ? ' leave' : '')}`} aria-hidden="true" />
                </button>
              )
            })}
          </div>

          {dayItems.length ? (
            <ol className="cald-line">
              {dayItems.map((t) => {
                const time = timeOf(t)
                const cat = catOf(t)
                const tone = toneFor(t, startOfToday)
                return (
                  <li key={t.id} className={`cald-item ${cardClass(t)}`}>
                    <div className="cald-time-col">{time || 'All day'}</div>
                    <div className="cald-rail" aria-hidden="true">
                      <span className="cald-dot" />
                    </div>
                    <button type="button" className="cald-card" onClick={() => navigate(`/tasks/${t.id}`)}>
                      <span className="cald-card-head">
                        <span className="cald-card-title">{t.title}</span>
                        <span className={`cal-badge ${tone}`}>{TASK_STATUS_LABELS[t.status] ?? t.status}</span>
                      </span>
                      <span className="cald-card-sub">
                        {t.code && <span className="calc-code">{t.code}</span>}
                        <span>{CAT_LABELS[cat]}</span>
                        {isHighPriority(t) && <span>· {TASK_PRIORITY_LABELS[t.priority]}</span>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          ) : (
            <div className={`cald-empty${anchorIsSunday ? ' is-leave' : ''}`}>
              <CalendarBlankIcon />
              <p>{anchorIsSunday ? 'Sunday leave — no work scheduled.' : 'Nothing scheduled for this day.'}</p>
              {canCreate && (
                <button type="button" className="btn secondary small-btn" onClick={() => navigate(newTaskPath(anchorKey))}>
                  {anchorIsSunday ? '+ Work on this Sunday' : '+ Add task'}
                </button>
              )}
            </div>
          )}
        </div>
      ) : view === 'week' ? (
        <div className={`calw${refreshing ? ' is-refreshing' : ''}`}>
          {weekDays.map((d) => {
            const key = iso(d)
            const items = byDay.get(key) ?? []
            const isToday = key === todayKey
            const isSun = d.getDay() === 0
            const weekend = isSun || d.getDay() === 6
            return (
              <div key={key} className={`calw-col${isToday ? ' today' : ''}${weekend ? ' weekend' : ''}${isSun ? ' sunday' : ''}`}>
                <button
                  type="button"
                  className="calw-head"
                  aria-label={`${d.toLocaleDateString('en-IN', { weekday: 'long' })} ${d.getDate()}${isSun && items.length === 0 ? ', Leave' : `, ${items.length} task${items.length === 1 ? '' : 's'}`}`}
                  onClick={() => setSelected(key)}
                >
                  <span className="calw-dow">
                    {WEEKDAYS[(d.getDay() + 6) % 7]}
                    {isSun && <span className="cal-leave-inline">Leave</span>}
                  </span>
                  <span className="calw-head-row">
                    <span className={`calw-num${isToday ? ' today' : ''}`}>{d.getDate()}</span>
                    {items.length > 0 && <span className="calw-count">{items.length}</span>}
                  </span>
                </button>
                <div className="calw-body">
                  {items.length ? (
                    items.map(renderCard)
                  ) : isSun ? (
                    <div className="calw-leave-box">
                      <span className="cal-leave-pill">Leave</span>
                      {canCreate && (
                        <button
                          type="button"
                          className="calw-add-link"
                          onClick={() => navigate(newTaskPath(key))}
                        >
                          + Add work
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="calw-empty" aria-hidden="true">No tasks</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className={`cal-surface${refreshing ? ' is-refreshing' : ''}`}>
          <div className="cal-grid">
            {WEEKDAYS.map((w, idx) => (
              <div key={w} className={`cal-dow${idx >= 5 ? ' weekend' : ''}${idx === 6 ? ' sunday' : ''}`}>
                {w}{idx === 6 ? ' · Off' : ''}
              </div>
            ))}
            {cells.map((d) => {
              const key = iso(d)
              const outside = d.getMonth() !== first.getMonth()
              const isSun = d.getDay() === 0
              const weekend = isSun || d.getDay() === 6
              const items = byDay.get(key) ?? []
              const dayNum = d.getDate()
              const firstOfMonth = dayNum === 1 && !outside
              const dayLabel = firstOfMonth
                ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                : String(dayNum)
              return (
                <div
                  key={key}
                  role="button"
                  tabIndex={0}
                  aria-label={`${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${isSun && items.length === 0 ? ', Sunday leave' : `, ${items.length} task${items.length === 1 ? '' : 's'}`}`}
                  className={`cal-cell${key === todayKey ? ' today' : ''}${key === selected ? ' selected' : ''}${outside ? ' outside' : ''}${weekend ? ' weekend' : ''}${isSun ? ' sunday' : ''}`}
                  onClick={() => setSelected(key)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(key) } }}
                >
                  <div className="cal-cell-top">
                    {items.length > 0 && <span className="cal-cell-count">{items.length}</span>}
                    {isSun && items.length > 0 && <span className="cal-leave-tag">Leave</span>}
                    <span className="cal-date">{dayLabel}</span>
                  </div>
                  <div className="cal-events">
                    {items.length === 0 && isSun ? (
                      <span className="cal-leave-pill">Leave</span>
                    ) : (
                      <>
                        {items.slice(0, 3).map((t) => {
                          const time = timeOf(t)
                          return (
                            <button
                              key={t.id}
                              type="button"
                              className={`cal-ev ${cardClass(t)}`}
                              title={`${t.title} — ${TASK_STATUS_LABELS[t.status] ?? t.status}`}
                              onClick={(e) => { e.stopPropagation(); navigate(`/tasks/${t.id}`) }}
                            >
                              {isHighPriority(t) && <span className={`cal-prio ${t.priority}`} aria-hidden="true" />}
                              {time && <span className="cal-ev-time">{time}</span>}
                              <span className="cal-ev-title">{t.title}</span>
                            </button>
                          )
                        })}
                        {items.length > 3 && (
                          <button type="button" className="cal-more" onClick={(e) => { e.stopPropagation(); setSelected(key) }}>
                            +{items.length - 3} more
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {selected && (
        <Dialog title={selectedLabel} onClose={() => setSelected(null)}>
          {selectedIsSunday && (
            <div className="cal-dialog-leave">
              <span className="cal-leave-badge">Sunday leave</span>
              <span className="muted small">
                {selectedTasks.length
                  ? 'Work is scheduled on this Sunday.'
                  : 'Weekly off — add a task below if you are working on this day.'}
              </span>
            </div>
          )}
          {selectedTasks.length ? (
            <ul className="cal-day-list">
              {selectedTasks.map((t) => {
                const tone = toneFor(t, startOfToday)
                const time = timeOf(t)
                const cat = catOf(t)
                return (
                  <li key={t.id}>
                    <button type="button" className={`cal-day-row ${cardClass(t)} ${tone}`} onClick={() => navigate(`/tasks/${t.id}`)}>
                      <span className="cal-day-row-main">
                        <span className="cal-day-row-title">{t.title}</span>
                        <span className="cal-day-row-meta">
                          {[
                            time || 'All day',
                            t.code,
                            CAT_LABELS[cat],
                            isHighPriority(t) ? TASK_PRIORITY_LABELS[t.priority] : null,
                          ].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className={`cal-badge ${tone}`}>{TASK_STATUS_LABELS[t.status] ?? t.status}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              {selectedIsSunday ? 'No tasks scheduled for this Sunday.' : 'Nothing scheduled on this day.'}
            </p>
          )}
          {canCreate && (
            <div className="cal-dialog-foot">
              <button
                type="button"
                className="btn secondary small-btn"
                onClick={() => navigate(newTaskPath(selected))}
              >
                {selectedIsSunday ? '+ Add work on this Sunday' : '+ Add task on this day'}
              </button>
            </div>
          )}
        </Dialog>
      )}

      <div className="cal-foot">
        <div className="cal-legend" role="group" aria-label="Filter calendar by discipline or status">
          {presentCats.length > 1 && (
            <button
              type="button"
              className={`cal-legend-pill${activeFilter === 'all' ? ' active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All
            </button>
          )}
          {presentCats.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`cal-legend-pill cat-${cat}${activeFilter === cat ? ' active' : ''}`}
              aria-pressed={activeFilter === cat}
              onClick={() => toggleFilter(cat)}
            >
              <i className="cal-legend-dot" aria-hidden="true" />
              <span>{CAT_LABELS[cat]}</span>
            </button>
          ))}
          {hasOverdue && (
            <button
              type="button"
              className={`cal-legend-pill is-overdue${activeFilter === 'overdue' ? ' active' : ''}`}
              aria-pressed={activeFilter === 'overdue'}
              onClick={() => toggleFilter('overdue')}
            >
              <i className="cal-legend-dot" aria-hidden="true" />
              <span>Overdue</span>
            </button>
          )}
          <span className="cal-legend-static muted small">Sunday = leave · Strikethrough = done</span>
        </div>
        {capped && <p className="muted small" style={{ margin: 0 }}>Showing your {MAX} most recent tasks.</p>}
      </div>
    </section>
  )
}
