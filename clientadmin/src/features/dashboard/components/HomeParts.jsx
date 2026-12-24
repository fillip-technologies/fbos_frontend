import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { NAV_ITEMS, navSections } from '@/app/navigation.jsx'
import { preloadPage } from '@/app/pages.js'
import { hasAccess } from '@/features/auth/access.js'
import useProspecting from '@/features/prospects/useProspecting.js'
import { navItemOpen } from '@/features/prospects/access.js'
import '@/features/dashboard/dashboard.css'

function partOfDay(hour) {
  if (hour < 5) return 'Working late'
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

// The top of the home page: who, where, and the time.
export function HomeHero({ eyebrow, name, title, sub, children }) {
  const now = useNow()
  const first = name?.trim().split(/\s+/)[0]
  return (
    <header className="home-hero">
      <div className="home-hero-main">
        {eyebrow && <div className="home-eyebrow">{eyebrow}</div>}
        <h1 className="home-title">
          {title ?? (
            <>
              {partOfDay(now.getHours())}
              {first ? <>, <em>{first}</em></> : ''}
            </>
          )}
        </h1>
        {sub && <p className="home-sub">{sub}</p>}
      </div>
      <div className="home-hero-side">
        <div className="home-clock" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          <div>
            <strong>{clockFormat.format(now)}</strong>
            <small>{dayFormat.format(now)}</small>
          </div>
        </div>
        {children}
      </div>
    </header>
  )
}

const arrow = (
  <svg className="place-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
)

// Every area the person may open, in the sidebar's sections.
const HOME_ONLY = ['/']

export function Workspace({ user, exclude = HOME_ONLY }) {
  const { available: prospecting } = useProspecting()
  const sections = useMemo(
    () => navSections(NAV_ITEMS.filter((item) => !exclude.includes(item.to) && navItemOpen(item, user, { prospecting }))),
    [user, exclude, prospecting],
  )
  if (sections.length === 0) return null
  const total = sections.reduce((n, s) => n + s.items.length, 0)
  // Sections the person has no working part in (their `openFor` permission is missing) are folded
  // away under "More places"; every page stays one click away, and in the search.
  const mine = sections.filter((s) => !s.openFor || hasAccess(user, s.openFor))
  const more = sections.filter((s) => s.openFor && !hasAccess(user, s.openFor))
  const groups = (list) =>
    list.map((section) => (
      <div key={section.id} className="directory-group">
        <h3>
          {section.label}
          <span>{section.items.length}</span>
        </h3>
        <ul>
          {section.items.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="directory-link" title={item.description || undefined} onMouseEnter={() => preloadPage(item.to)} onFocus={() => preloadPage(item.to)}>
                <span className="place-icon">{item.icon}</span>
                <span className="place-label">{item.label}</span>
                {arrow}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    ))
  // One directory: the sections flow into balanced columns, so no row is left half empty.
  return (
    <section className="home-section">
      <div className="home-section-head">
        <h2>Go to</h2>
        <span>
          {total} {total === 1 ? 'place' : 'places'} you can open · press / to search them
        </span>
      </div>
      {mine.length > 0 && (
        <nav className="panel directory" aria-label="Places you can open">
          {groups(mine)}
        </nav>
      )}
      {more.length > 0 && (
        <details className="more-places" style={{ marginTop: 12 }}>
          <summary className="muted small" style={{ cursor: 'pointer' }}>
            More places you can open ({more.reduce((n, s) => n + s.items.length, 0)})
          </summary>
          <nav className="panel directory" aria-label="More places you can open" style={{ marginTop: 8 }}>
            {groups(more)}
          </nav>
        </details>
      )}
    </section>
  )
}

// A thin bar: how much of something is used. `value` and `max` are numbers; nothing shows without a max.
export function Meter({ value, max, label }) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return null
  const share = Math.max(0, Math.min(1, value / max))
  const tone = share >= 1 ? ' over' : share >= 0.85 ? ' warn' : ''
  return (
    <div className={`meter${tone}`} role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
      <span style={{ width: `${share * 100}%` }} />
    </div>
  )
}

const WELCOME_KEY = 'fbos_welcome_done'

function welcomeDone() {
  try {
    return localStorage.getItem(WELCOME_KEY) === '1'
  } catch {
    return false
  }
}

// For someone new: three things that make the rest easy to find. Gone for good once dismissed.
export function WelcomeCard({ canCreate }) {
  const [done, setDone] = useState(welcomeDone)
  if (done) return null
  const dismiss = () => {
    try {
      localStorage.setItem(WELCOME_KEY, '1')
    } catch {
      // Shown again next visit; nothing else to do.
    }
    setDone(true)
  }
  return (
    <section className="welcome panel" aria-labelledby="welcome-title">
      <div className="welcome-text">
        <h2 id="welcome-title">New here? Three things to know</h2>
        <ol>
          <li>
            <strong>Everything is connected.</strong> A sale moves from enquiry to opportunity, contract, project, invoice and
            payment; each record shows where it stands and what to do next.
          </li>
          <li>
            <strong>Find anything by typing.</strong> Press <kbd>/</kbd> and type what you want: “invoice”, “leave”, “salary”.
          </li>
          {canCreate && (
            <li>
              <strong>Start from anywhere.</strong> The <b>New</b> button at the top creates a lead, task, invoice and more.
            </li>
          )}
        </ol>
      </div>
      <div className="welcome-actions">
        <button type="button" className="btn secondary" onClick={dismiss}>I know my way around</button>
      </div>
    </section>
  )
}
