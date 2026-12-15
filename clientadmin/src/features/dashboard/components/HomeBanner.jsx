import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { tasksApi } from '@/features/delivery/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import useMyWorker from '@/features/people/useMyWorker.js'

// A colourful welcome banner at the top of the home: avatar, greeting, a line, role, the date, and a
// row of stat tiles from the person's own task summary. The avatar is a coloured monogram until the
// backend stores a real employee photo.
function initialsOf(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
}
function hueOf(name) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}
function greeting(hour) {
  if (hour < 5) return 'Working late'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}
const LINES = [
  'Small steps every day add up to big results.',
  'Focus on progress, not perfection.',
  'Great things never come from comfort zones.',
  'Do the hard thing first; the rest gets easier.',
  'Clear beats clever. Keep it simple today.',
  'One finished task beats three half-done ones.',
  'Steady wins. Pick the next right thing.',
]
const ICONS = {
  check: <path d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></>,
}
function Icon({ name }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  )
}

export default function HomeBanner({ where }) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const { worker } = useMyWorker()
  const { data: sum } = useQuery(
    ['tasks', orgId, 'my-summary'],
    ({ signal }) => tasksApi.mySummary(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )

  const now = new Date()
  const name = worker?.display_name || [worker?.first_name, worker?.last_name].filter(Boolean).join(' ').trim() || user.name
  const role = worker?.designation || worker?.job_title
  const meta = [role, user.home_unit?.name].filter(Boolean).join(' · ') || where
  const line = LINES[now.getDate() % LINES.length]
  const h = hueOf(name)
  const avatar = { background: `linear-gradient(140deg, hsl(${h} 72% 60%), hsl(${(h + 45) % 360} 66% 44%))` }
  const dateStr = now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

  const stats = [
    { key: 'open', tone: 'blue', icon: 'check', label: 'Open tasks', value: sum?.assigned_open ?? 0 },
    { key: 'today', tone: 'amber', icon: 'clock', label: 'Due today', value: sum?.due_today ?? 0 },
    { key: 'over', tone: 'red', icon: 'alert', label: 'Overdue', value: sum?.overdue ?? 0 },
  ]

  return (
    <section className="hb">
      <div className="hb-main">
        <Link to="/profile" className="hb-avatar" style={avatar} aria-label="Open my profile">{initialsOf(name)}</Link>
        <div className="hb-hello">
          <span className="hb-greet">{greeting(now.getHours())},</span>
          <h1 className="hb-name">{name}</h1>
          <p className="hb-quote">“{line}”</p>
          {meta && <p className="hb-meta">{meta}</p>}
        </div>
        <div className="hb-side">
          <div className="hb-date">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            <div>
              <strong>{dateStr}</strong>
              {user.organization?.name && <span>{user.organization.name}</span>}
            </div>
          </div>
          <div className="hb-actions">
            {hasAccess(user, ACCESS.ceoDashboard) && <Link className="btn" to="/ceo">CEO Command Center</Link>}
            {hasAccess(user, ACCESS.inviteUsers) && <Link className="btn secondary" to="/users/new">Invite a user</Link>}
            <Link className="btn secondary" to="/profile">My profile</Link>
          </div>
        </div>
      </div>
      <div className="hb-stats">
        {stats.map((s) => (
          <Link key={s.key} to="/tasks" className={`hb-stat ${s.tone}`}>
            <span className="hb-stat-icon"><Icon name={s.icon} /></span>
            <span className="hb-stat-text">
              <span className="hb-stat-label">{s.label}</span>
              <strong className="hb-stat-value">{s.value}</strong>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}
