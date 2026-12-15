import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '@/features/delivery/tasks.css'
import { tasksApi } from '@/features/delivery/api.js'
import { OPEN_TASK_STATUSES, TASK_STATUS_LABELS } from '@/features/delivery/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// My tasks as a calendar — a week agenda (the default) or a month grid. A done task sits on the day
// it was finished, so you can see what you did when; everything still open sits on the day it is due.
// Cards are tinted by the kind of work; overdue turns red, done is faded and struck through. Tasks you
// made for yourself with no date can't sit on a day, so they show in a strip up top.
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const KNOWN_CATS = ['software', 'sales', 'creative', 'operations', 'general']
const MAX = 100 // the task list caps a page at 100
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }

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

// userId: whose assigned work to show. Omit (or null) for the signed-in person's own.
export default function MyTasksCalendar({ orgId, userId = null }) {
  const assignee = userId || 'me'
  const navigate = useNavigate()
  const today = new Date()
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const todayKey = iso(today)
  const [anchor, setAnchor] = useState(startOfToday) // the day the view is centred on
  const [view, setView] = useState('week') // 'day' | 'week' | 'month'
  const [selected, setSelected] = useState(null) // iso day whose full list is open

  // One fetch of my recent tasks (newest first); the view buckets them by day on the client, so
  // moving between weeks or months never refetches. assignee 'me' already covers tasks I made myself.
  const { data, error, loading, refreshing, reload } = useQuery(
    ['tasks', orgId, 'calendar', assignee],
    ({ signal }) => tasksApi.list(orgId, { assignee, limit: MAX }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const tasks = data?.data ?? []
  const capped = Boolean(data?.page?.has_more)

  const { byDay, undated } = useMemo(() => {
    const map = new Map()
    const open = []
    for (const t of tasks) {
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
  }, [tasks])

  const cardClass = (t) => {
    const tone = toneFor(t, startOfToday)
    const st = tone === 'overdue' ? ' is-overdue' : tone === 'done' ? ' is-done' : tone === 'cancelled' ? ' is-cancelled' : ''
    return `cat-${catOf(t)}${st}`
  }

  // This week, Monday first.
  const weekStart = addDays(anchor, -((anchor.getDay() + 6) % 7))
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const anchorKey = iso(anchor)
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
    : weekLabel
  const inRange = view === 'day'
    ? dayItems.length
    : view === 'week'
      ? tasks.filter((t) => { const k = dayOf(t); return k && k >= iso(weekStart) && k <= iso(weekDays[6]) }).length
      : tasks.filter((t) => (dayOf(t) ?? '').slice(0, 7) === iso(first).slice(0, 7)).length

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

  const selectedTasks = selected ? (byDay.get(selected) ?? []) : []
  const selectedLabel = selected
    ? (([y, m, d]) => new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))(selected.split('-').map(Number))
    : ''

  const renderCard = (t) => {
    const time = timeOf(t)
    return (
      <button
        key={t.id}
        type="button"
        className={`calc ${cardClass(t)}`}
        title={`${t.title} — ${TASK_STATUS_LABELS[t.status] ?? t.status}`}
        onClick={(e) => { e.stopPropagation(); navigate(`/tasks/${t.id}`) }}
      >
        {time && <span className="calc-time">{time}</span>}
        <span className="calc-title">{t.title}</span>
      </button>
    )
  }

  return (
    <section className="cal">
      <div className="cal-head">
        <div>
          <h2 className="cal-title">{headLabel}</h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            {inRange} task{inRange === 1 ? '' : 's'} this {view} — done ones on the day you finished them
          </p>
        </div>
        <div className="cal-toolbar">
          <div className="segmented" role="group" aria-label="Calendar view">
            <button type="button" className={view === 'day' ? 'active' : ''} aria-pressed={view === 'day'} onClick={() => { setSelected(null); setView('day') }}>Day</button>
            <button type="button" className={view === 'week' ? 'active' : ''} aria-pressed={view === 'week'} onClick={() => { setSelected(null); setView('week') }}>Week</button>
            <button type="button" className={view === 'month' ? 'active' : ''} aria-pressed={view === 'month'} onClick={() => { setSelected(null); setView('month') }}>Month</button>
          </div>
          <div className="cal-nav">
            <button type="button" className="btn secondary small-btn" onClick={() => step(-1)} aria-label={`Previous ${view}`}>←</button>
            <button type="button" className="btn secondary small-btn" onClick={goToday}>Today</button>
            <button type="button" className="btn secondary small-btn" onClick={() => step(1)} aria-label={`Next ${view}`}>→</button>
          </div>
        </div>
      </div>

      <ErrorBanner error={error} onRetry={reload} />

      {undated.length > 0 && (
        <div className="cal-undated">
          <span className="cal-undated-label">No date yet</span>
          <div className="cal-undated-items">
            {undated.map((t) => (
              <button key={t.id} type="button" className={`calc ${cardClass(t)}`} title={t.title} onClick={() => navigate(`/tasks/${t.id}`)}>
                <span className="calc-title">{t.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {view === 'day' ? (
        <div className={`cald${refreshing || loading ? ' is-refreshing' : ''}`}>
          <div className="cald-top">
            <p className="cald-date">{anchor.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
            <h3 className="cald-big">{anchorKey === todayKey ? 'Today' : anchor.toLocaleDateString('en-IN', { weekday: 'long' })}</h3>
          </div>
          <div className="cald-strip">
            {weekDays.map((d) => {
              const key = iso(d)
              const n = (byDay.get(key) ?? []).length
              return (
                <button
                  key={key}
                  type="button"
                  className={`cald-day${key === anchorKey ? ' sel' : ''}${key === todayKey ? ' today' : ''}`}
                  aria-label={`${d.toLocaleDateString('en-IN', { weekday: 'long' })} ${d.getDate()}, ${n} task${n === 1 ? '' : 's'}`}
                  aria-pressed={key === anchorKey}
                  onClick={() => pickDay(d)}
                >
                  <span className="cald-day-dow">{WEEKDAYS[(d.getDay() + 6) % 7]}</span>
                  <span className="cald-day-num">{d.getDate()}</span>
                  <span className={`cald-day-dot${n ? ' on' : ''}`} aria-hidden="true" />
                </button>
              )
            })}
          </div>
          {dayItems.length ? (
            <ol className="cald-line">
              {dayItems.map((t) => {
                const time = timeOf(t)
                return (
                  <li key={t.id} className={`cald-item ${cardClass(t)}`}>
                    <span className="cald-dot" aria-hidden="true" />
                    <button type="button" className="cald-card" onClick={() => navigate(`/tasks/${t.id}`)}>
                      <span className="cald-card-head">
                        <span className="cald-card-title">{t.title}</span>
                        <span className="cald-time">{time || 'All day'}</span>
                      </span>
                      <span className="cald-card-sub">{[TASK_STATUS_LABELS[t.status] ?? t.status, t.code].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="muted small cald-empty-msg">Nothing on this day.</p>
          )}
        </div>
      ) : view === 'week' ? (
        <div className={`calw${refreshing || loading ? ' is-refreshing' : ''}`}>
          {weekDays.map((d) => {
            const key = iso(d)
            const items = byDay.get(key) ?? []
            const isToday = key === todayKey
            const weekend = d.getDay() === 0 || d.getDay() === 6
            return (
              <div key={key} className={`calw-col${isToday ? ' today' : ''}${weekend ? ' weekend' : ''}`}>
                <button
                  type="button"
                  className="calw-head"
                  aria-label={`${d.toLocaleDateString('en-IN', { weekday: 'long' })} ${d.getDate()}, ${items.length} task${items.length === 1 ? '' : 's'}`}
                  onClick={() => setSelected(key)}
                >
                  <span className="calw-dow">{WEEKDAYS[(d.getDay() + 6) % 7]}</span>
                  <span className={`calw-num${isToday ? ' today' : ''}`}>{d.getDate()}</span>
                </button>
                <div className="calw-body">
                  {items.length ? items.map(renderCard) : <span className="calw-empty" aria-hidden="true">·</span>}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className={`cal-grid${refreshing || loading ? ' is-refreshing' : ''}`}>
          {WEEKDAYS.map((w) => <div key={w} className="cal-dow">{w}</div>)}
          {cells.map((d) => {
            const key = iso(d)
            const outside = d.getMonth() !== first.getMonth()
            const weekend = d.getDay() === 0 || d.getDay() === 6
            const items = byDay.get(key) ?? []
            return (
              <div
                key={key}
                role="button"
                tabIndex={0}
                aria-label={`${d.getDate()}, ${items.length} task${items.length === 1 ? '' : 's'}`}
                className={`cal-cell${key === todayKey ? ' today' : ''}${key === selected ? ' selected' : ''}${outside ? ' outside' : ''}${weekend ? ' weekend' : ''}`}
                onClick={() => setSelected(key)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(key) } }}
              >
                <span className="cal-date">{d.getDate()}</span>
                <div className="cal-events">
                  {items.slice(0, 3).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`cal-ev ${cardClass(t)}`}
                      title={`${t.title} — ${TASK_STATUS_LABELS[t.status] ?? t.status}`}
                      onClick={(e) => { e.stopPropagation(); navigate(`/tasks/${t.id}`) }}
                    >
                      {t.title}
                    </button>
                  ))}
                  {items.length > 3 && (
                    <button type="button" className="cal-more" onClick={(e) => { e.stopPropagation(); setSelected(key) }}>
                      +{items.length - 3} more
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {selected && (
        <Dialog title={selectedLabel} onClose={() => setSelected(null)}>
          {selectedTasks.length ? (
            <ul className="cal-day-list">
              {selectedTasks.map((t) => {
                const tone = toneFor(t, startOfToday)
                const time = timeOf(t)
                return (
                  <li key={t.id}>
                    <button type="button" className={`cal-day-row ${tone}`} onClick={() => navigate(`/tasks/${t.id}`)}>
                      <span className="cal-day-row-main">
                        <span className="cal-day-row-title">{t.title}</span>
                        <span className="cal-day-row-meta">{[time, t.code].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className={`cal-badge ${tone}`}>{TASK_STATUS_LABELS[t.status] ?? t.status}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>Nothing on this day.</p>
          )}
        </Dialog>
      )}

      <div className="cal-foot">
        <p className="cal-legend-note muted small">Colour shows the kind of work · <b className="is-overdue-key">red</b> is overdue · faded is done</p>
        {capped && <p className="muted small" style={{ margin: 0 }}>Showing your {MAX} most recent tasks.</p>}
      </div>
    </section>
  )
}
