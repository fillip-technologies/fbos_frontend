import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { tasksApi } from '@/features/delivery/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import useMyWorker from '@/features/people/useMyWorker.js'
import IdPortrait from '@/features/dashboard/components/IdPortrait.jsx'

// The welcome banner at the top of the home. Left: greeting, name, role, a live clock and the
// person's task counts. Right: their employee ID card, hanging from a strap and swinging slowly.
// The photo is a drawn portrait (IdPortrait) until the backend stores a real employee photo.
function greeting(hour) {
  if (hour < 5) return 'Working late'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}
function fmtDate(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

// Re-renders every `stepMs` so the clock and greeting stay current.
function useNow(stepMs) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), stepMs)
    return () => clearInterval(t)
  }, [stepMs])
  return now
}

function IdCard({ name, role, worker, user }) {
  const rows = [
    ['Employee ID', worker?.worker_code || user.employee_code],
    ['Team', user.home_unit?.name],
    ['Email', worker?.work_email || user.email],
    ['Phone', worker?.phone || user.phone],
    ['Blood group', worker?.blood_group],
    ['Joined', fmtDate(worker?.date_of_joining)],
  ].filter(([, v]) => v)
  const code = worker?.worker_code || user.employee_code || user.id || ''

  return (
    <div className="hx-badge">
      <span className="hx-strap" aria-hidden="true" />
      <span className="hx-clip" aria-hidden="true"><span /></span>
      <Link to="/profile" className="hx-card" aria-label={`${name}, open my profile`}>
        <span className="hx-card-org">{user.organization?.name || 'Employee card'}</span>
        <span className="hx-card-body">
          <span className="hx-card-left">
            <span className="hx-photo"><IdPortrait gender={worker?.gender} /></span>
            <span className="hx-barcode" aria-hidden="true" />
            <span className="hx-code">{String(code).slice(0, 12)}</span>
          </span>
          <span className="hx-card-right">
            <strong className="hx-card-name">{name}</strong>
            {role && <span className="hx-card-role">{role}</span>}
            <dl className="hx-card-rows">
              {rows.map(([k, v]) => (
                <span key={k} className="hx-card-row"><dt>{k}</dt><dd>{v}</dd></span>
              ))}
            </dl>
          </span>
        </span>
      </Link>
    </div>
  )
}

export default function HomeBanner() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const { worker } = useMyWorker()
  const { data: sum } = useQuery(
    ['tasks', orgId, 'my-summary'],
    ({ signal }) => tasksApi.mySummary(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const now = useNow(15000)

  const name = worker?.display_name || [worker?.first_name, worker?.last_name].filter(Boolean).join(' ').trim() || user.name
  const firstName = name.split(/\s+/)[0]
  const role = worker?.designation || worker?.job_title
  const unit = user.home_unit?.name
  const roleLine = role && unit ? `${role}, ${unit}` : role || unit
  const time = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()
  const date = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  const overdue = sum?.overdue ?? 0
  const stats = [
    { key: 'open', label: 'open tasks', value: sum?.assigned_open ?? 0 },
    { key: 'today', label: 'due today', value: sum?.due_today ?? 0 },
    { key: 'over', label: 'overdue', value: overdue, alert: overdue > 0 },
  ]

  return (
    <section className="hx">
      <div className="hx-left">
        <p className="hx-greet">{greeting(now.getHours())}, {firstName}</p>
        <h1 className="hx-name">{name}</h1>
        {roleLine && <p className="hx-role">{roleLine}</p>}

        <p className="hx-clock">
          <time dateTime={now.toISOString()}>{time}</time>
          <span>{date}</span>
        </p>

        <div className="hx-stats">
          {stats.map((s) => (
            <Link key={s.key} to="/tasks" className={`hx-stat${s.alert ? ' is-alert' : ''}`}>
              <strong>{s.value}</strong>
              <span>{s.label}</span>
            </Link>
          ))}
        </div>

        <div className="hx-actions">
          {hasAccess(user, ACCESS.ceoDashboard) && <Link className="btn" to="/ceo">CEO Command Center</Link>}
          {hasAccess(user, ACCESS.inviteUsers) && <Link className="btn secondary" to="/users/new">Invite a user</Link>}
          <Link className="btn secondary" to="/profile">My profile</Link>
        </div>
      </div>

      <IdCard name={name} role={role} worker={worker} user={user} />
    </section>
  )
}
