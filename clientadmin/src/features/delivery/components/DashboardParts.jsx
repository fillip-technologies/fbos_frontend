// The pieces the team dashboard and a person's report are both drawn with (styles: team-dashboard.css).
import { Link } from 'react-router-dom'
import { TASK_PRIORITY_LABELS } from '@/features/delivery/utils.js'

export const STATUS_COLOR = { done: '#22b45e', in_progress: '#2f80ed', todo: '#8e99ab', in_review: '#f59e0b', blocked: '#e5484d' }
export const PRIORITY_COLOR = { p1: '#f4525a', p2: '#f9a13a', p3: '#2f8ff0', p4: '#94a3b8' }

const ICONS = {
  members: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><circle cx="17" cy="9" r="2.6" /><path d="M16 14.5a5 5 0 0 1 5.5 5" /></>,
  active: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 3h6v3H9zM9 11h6M9 15h6" /></>,
  done: <><circle cx="12" cy="12" r="8.5" /><path d="M8 12.5l2.8 2.8L16.5 9" /></>,
  attendance: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4M9 15l2 2 4-4" /></>,
  overdue: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" /></>,
  review: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  queue: <path d="M4 17l5-5 4 4 7-8M15 8h5v5" />,
  booked: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  assign: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M18 8v6M15 11h6" /></>,
  layers: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></>,
  chart: <path d="M5 20V10M12 20V4M19 20v-7" />,
  star: <path d="M12 3.5l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 17l-5.3 2.8 1.1-5.9-4.4-4.1 6-.8z" />,
  loop: <><path d="M4 12a8 8 0 0 1 13.5-5.8L20 8" /><path d="M20 3v5h-5M20 12a8 8 0 0 1-13.5 5.8L4 16" /><path d="M4 21v-5h5" /></>,
}
export const Icon = ({ name, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
)
export const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

// A figure; with `onClick` it opens what it counts, with `to` it goes to the page that lists it.
export function Card({ icon, tone, label, value, note, alert, compared, onClick, to, title }) {
  const body = (
    <>
      <span className={`td-card-icon ${tone}`}><Icon name={icon} size={24} /></span>
      <span className="td-card-text">
        <span className="td-card-label">{label}</span>
        <strong>{value}</strong>
        <small className={alert || compared === 'worse' ? 'bad' : compared === 'better' ? 'good' : ''}>{note}</small>
      </span>
    </>
  )
  if (to) return <Link className="td-card" to={to} title={title}>{body}</Link>
  return onClick ? <button type="button" className="td-card" onClick={onClick} title={title}>{body}</button> : <div className="td-card">{body}</div>
}

export function Perf({ tone, icon, label, value = null, to = null, title }) {
  const body = (
    <>
      <span className={`td-perf-icon ${tone}`}><Icon name={icon} size={22} /></span>
      <span>
        <strong>{value ?? '—'}</strong>
        <small>{label}</small>
      </span>
    </>
  )
  return to ? <Link className="td-perf-tile" to={to} title={title}>{body}</Link> : <div className="td-perf-tile">{body}</div>
}

// `linkOf(priority)`: where each bar leads (its tasks), if anywhere.
export function PriorityBars({ counts, linkOf = null }) {
  const rows = ['p1', 'p2', 'p3', 'p4'].map((p) => ({ p, value: counts.find((b) => b.key === p)?.count ?? 0 }))
  const max = Math.max(1, ...rows.map((r) => r.value))
  const top = Math.max(4, Math.ceil(max / 4) * 4)
  return (
    <div className="td-chart">
      <div className="td-axis" aria-hidden="true">{[4, 3, 2, 1, 0].map((i) => <span key={i}>{(top / 4) * i}</span>)}</div>
      <div className="td-bars">
        {rows.map((r) => {
          const body = (
            <>
              <div className="td-bar-area">
                <strong>{r.value}</strong>
                <span style={{ height: `${(r.value / top) * 85}%`, background: PRIORITY_COLOR[r.p] }} />
              </div>
              <small><b>{r.p.toUpperCase()}</b>{TASK_PRIORITY_LABELS[r.p]}</small>
            </>
          )
          return linkOf
            ? <Link key={r.p} to={linkOf(r.p)} title={`See the ${TASK_PRIORITY_LABELS[r.p]?.toLowerCase() ?? r.p} tasks`}>{body}</Link>
            : <div key={r.p}>{body}</div>
        })}
      </div>
    </div>
  )
}

// `linkOf(part)`: where each part of the legend leads; `centerTo`: where the total leads.
export function Donut({ parts, total, linkOf = null, centerTo = null }) {
  const sum = parts.reduce((n, p) => n + p.value, 0)
  const R = 54
  const C = 2 * Math.PI * R
  let offset = 0
  const chart = (
    <svg viewBox="0 0 140 140" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(', ')}>
      <circle cx="70" cy="70" r={R} fill="none" stroke="#eef2f7" strokeWidth="22" />
      {sum > 0 && parts.filter((p) => p.value > 0).map((p) => {
        const len = (p.value / sum) * C
        const arc = <circle key={p.key} cx="70" cy="70" r={R} fill="none" stroke={STATUS_COLOR[p.key]} strokeWidth="22" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />
        offset += len
        return arc
      })}
      <text x="70" y="70" textAnchor="middle" className="td-donut-total">{total}</text>
      <text x="70" y="86" textAnchor="middle" className="td-donut-caption">Active Tasks</text>
    </svg>
  )
  return (
    <div className="td-donut">
      {centerTo ? <Link className="td-donut-center" to={centerTo} title="See these tasks">{chart}</Link> : chart}
      <ul>
        {parts.map((p) => {
          const body = (
            <>
              <i style={{ background: STATUS_COLOR[p.key] }} aria-hidden="true" />
              {p.label}
              <strong>{p.value}</strong>
              <small>({sum ? Math.round((p.value / sum) * 100) : 0}%)</small>
            </>
          )
          const to = linkOf?.(p)
          return <li key={p.key}>{to ? <Link to={to} title={`See the tasks: ${p.label}`}>{body}</Link> : body}</li>
        })}
      </ul>
    </div>
  )
}
