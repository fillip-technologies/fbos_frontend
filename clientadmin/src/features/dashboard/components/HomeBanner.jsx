import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { tasksApi } from '@/features/delivery/api.js'
import { MY_TASK_LINKS } from '@/features/delivery/taskLinks.js'
import { useQuery } from '@/shared/api/useQuery.js'
import useMyWorker from '@/features/people/useMyWorker.js'
import { getMyPhoto } from '@/features/people/api.js'
import IdPortrait from '@/features/dashboard/components/IdPortrait.jsx'
import fillipLogo from '@/assets/brand/fillip-logo-name.png'

// The welcome banner at the top of the home. Left: greeting, name, role, a live clock and the
// person's task counts. Right: their employee ID card, hanging still from a strap (Swing on hover sets it moving).
// The photo is the passport photo on the person's employee file, else a portrait by gender (IdPortrait).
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

// An on/off choice kept in this browser (localStorage); falls back to `false` where storage is blocked.
function useStoredFlag(key) {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  })
  const toggle = () => {
    setOn((was) => {
      try {
        localStorage.setItem(key, was ? '0' : '1')
      } catch {
        // Storage blocked: the choice lasts until the page reloads.
      }
      return !was
    })
  }
  return [on, toggle]
}

const ICONS_SMALL = {
  pause: <path d="M9 5v14M15 5v14" />,
  play: <path d="M8 5.5v13l10-6.5z" />,
  eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.6 3.2M6.2 7.6C4.1 9.1 3 12 3 12s4 6 9 6c1.3 0 2.5-.3 3.6-.8" /><path d="M9.9 10a3 3 0 0 0 4.1 4.1" /></>,
  eye: <><path d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6z" /><circle cx="12" cy="12" r="2.8" /></>,
}
function SmallIcon({ name }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS_SMALL[name]}
    </svg>
  )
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

// A fabric lanyard: two straps from the top edge meeting in a V at a knurled crimp, a swivel and a
// flat J-hook through the slot punched in the card (the usual office badge fitting).
function Lanyard() {
  return (
    <svg className="hx-lanyard" viewBox="0 28 140 80" aria-hidden="true">
      <defs>
        <linearGradient id="hx-strap-l" x1="0" x2="1">
          <stop offset="0" stopColor="#01306f" />
          <stop offset="0.55" stopColor="#0242a2" />
          <stop offset="1" stopColor="#0a56c4" />
        </linearGradient>
        <linearGradient id="hx-strap-r" x1="1" x2="0">
          <stop offset="0" stopColor="#01306f" />
          <stop offset="0.55" stopColor="#0242a2" />
          <stop offset="1" stopColor="#0a56c4" />
        </linearGradient>
        <linearGradient id="hx-metal" x1="0" x2="1">
          <stop offset="0" stopColor="#8d9aab" />
          <stop offset="0.35" stopColor="#eef2f6" />
          <stop offset="0.7" stopColor="#b3bfcc" />
          <stop offset="1" stopColor="#7d8a9b" />
        </linearGradient>
        <pattern id="hx-weave" width="4" height="4" patternUnits="userSpaceOnUse">
          <rect width="4" height="1.2" fill="rgba(255,255,255,0.09)" />
        </pattern>
      </defs>

      {/* Straps, back one first */}
      <path d="M92 0h20L80 70H66z" fill="url(#hx-strap-r)" />
      <path d="M92 0h20L80 70H66z" fill="url(#hx-weave)" />
      <path d="M28 0h20l26 70H60z" fill="url(#hx-strap-l)" />
      <path d="M28 0h20l26 70H60z" fill="url(#hx-weave)" />
      <path d="M31 0l31.5 68M45 0l26 68" stroke="rgba(255,255,255,0.28)" strokeWidth="0.8" strokeDasharray="2.5 2" fill="none" />
      <path d="M109 0L77.5 68M95 0L69 68" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" strokeDasharray="2.5 2" fill="none" />

      {/* Crimp over the sewn fold where the straps meet, knurled */}
      <rect x="56" y="60" width="28" height="16" rx="2.5" fill="url(#hx-metal)" stroke="#5f6b7b" strokeWidth="0.6" />
      <path d="M59 64h22M59 67h22M59 70h22M59 73h22" stroke="rgba(70,82,98,0.45)" strokeWidth="0.6" />

      {/* Swivel: a small barrel that lets the badge turn */}
      <rect x="66.5" y="76" width="7" height="3" fill="#7d8a9b" />
      <rect x="64" y="79" width="12" height="10" rx="3" fill="url(#hx-metal)" stroke="#5f6b7b" strokeWidth="0.6" />
      <path d="M64.5 84h11" stroke="#6b7889" strokeWidth="0.8" />

      {/* Flat J-hook, its tip going through the card's slot */}
      <path d="M66.5 89h7l0.5 2v12.5h-8V91z" fill="url(#hx-metal)" stroke="#5f6b7b" strokeWidth="0.6" />
      <path d="M68.6 91.5v11" stroke="rgba(255,255,255,0.75)" strokeWidth="0.9" strokeLinecap="round" />
      {/* Where the hook passes into the slot: its shadow on the hole's far edge */}
      <rect x="65" y="103" width="10" height="2.6" rx="1" fill="rgba(1,24,60,0.55)" />
    </svg>
  )
}

function IdCard({ name, role, worker, user }) {
  // The passport photo on the person's file; without one (404) the portrait falls back.
  const { data: photo } = useQuery(
    ['my-photo', user.organization?.id, user.id],
    ({ signal }) => getMyPhoto({ signal, background: true }),
    { enabled: Boolean(worker) },
  )
  // Both choices are the person's own and kept in this browser.
  const [swinging, toggleSwinging] = useStoredFlag('fbos_badge_swing')
  const [photoHidden, togglePhotoHidden] = useStoredFlag('fbos_badge_photo_hidden')
  const rows = [
    ['Team', user.home_unit?.name],
    ['Email', worker?.work_email || user.email],
    ['Phone', worker?.phone || user.phone],
    ['Blood group', worker?.blood_group],
    ['Joined', fmtDate(worker?.date_of_joining)],
  ].filter(([, v]) => v)
  const code = worker?.worker_code || user.employee_code || user.id || ''

  const hasPhoto = Boolean(photo?.url)

  return (
    <div className={`hx-badge${swinging ? ' is-swinging' : ''}`}>
      <Lanyard />
      <div className="hx-card">
        <Link to="/profile" className="hx-card-link" aria-label={`${name}, open my profile`} />
        <button
          type="button"
          className="hx-card-btn hx-motion"
          onClick={toggleSwinging}
          aria-pressed={swinging}
          title={swinging ? 'Hold the card still' : 'Let the card swing'}
        >
          <SmallIcon name={swinging ? 'pause' : 'play'} />
          <span>{swinging ? 'Hold still' : 'Swing'}</span>
        </button>
        <span className="hx-slot" aria-hidden="true" />
        <span className="hx-card-org">
          <img src={fillipLogo} alt="Fillip Technologies" />
        </span>
        <span className="hx-card-body">
          <span className="hx-card-left">
            <span className="hx-photo">
              <IdPortrait photoUrl={photoHidden ? null : photo?.url} gender={worker?.gender} name={name} />
              {hasPhoto && (
                <button
                  type="button"
                  className="hx-card-btn hx-photo-btn"
                  onClick={togglePhotoHidden}
                  aria-pressed={photoHidden}
                  title={photoHidden ? 'Show my photo on the card' : 'Show the picture instead of my photo'}
                >
                  <SmallIcon name={photoHidden ? 'eye' : 'eyeOff'} />
                  <span>{photoHidden ? 'Show photo' : 'Hide photo'}</span>
                </button>
              )}
            </span>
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
      </div>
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
  const role = worker?.designation || worker?.job_title
  const unit = user.home_unit?.name
  const roleLine = role && unit ? `${role}, ${unit}` : role || unit
  const time = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()
  const date = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  const overdue = sum?.overdue ?? 0
  const stats = [
    { key: 'open', label: 'open tasks', value: sum?.assigned_open ?? 0 },
    { key: 'today', label: 'due today', value: sum?.due_today ?? 0 },
    { key: 'overdue', label: 'overdue', value: overdue, alert: overdue > 0 },
  ]

  return (
    <section className="hx">
      <div className="hx-left">
        <p className="hx-greet">{greeting(now.getHours())},</p>
        <h1 className="hx-name"><Link to="/profile" title="Open my profile">{name}</Link></h1>
        {roleLine && <p className="hx-role">{roleLine}</p>}

        <p className="hx-clock">
          <time dateTime={now.toISOString()}>{time}</time>
          <span>{date}</span>
        </p>

        <div className="hx-stats">
          {stats.map((s) => (
            <Link key={s.key} to={MY_TASK_LINKS[s.key]} className={`hx-stat${s.alert ? ' is-alert' : ''}`} title={`Open my ${s.label}`}>
              <strong>{s.value}</strong>
              <span>{s.label}</span>
            </Link>
          ))}
        </div>

      </div>

      <IdCard name={name} role={role} worker={worker} user={user} />
    </section>
  )
}
