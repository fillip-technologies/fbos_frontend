import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import useMyWorker from '@/features/people/useMyWorker.js'

// Profile band: clean info tiles on the left, a big portrait profile card on the right with the name
// and role over it. The backend has no employee photo yet, so a coloured monogram fills the photo;
// swap it for an <img> in the same block when a photo exists. The colour comes from the name.
function initialsOf(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
}
function hueOf(name) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}
function fmtDate(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
function titleCase(value) {
  return String(value).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export default function MyProfileCard() {
  const { user } = useAuth()
  const { worker } = useMyWorker()

  const name = worker?.display_name || [worker?.first_name, worker?.last_name].filter(Boolean).join(' ').trim() || user.name
  const role = worker?.designation || worker?.job_title || 'Team member'
  const h = hueOf(name)
  const photo = { background: `linear-gradient(140deg, hsl(${h} 72% 60%), hsl(${(h + 45) % 360} 66% 44%))` }

  const facts = [
    user.home_unit?.name && { key: 'dept', tone: 'blue', label: 'Department', value: user.home_unit.name },
    worker?.worker_code && { key: 'id', tone: 'violet', label: 'Employee ID', value: worker.worker_code },
    fmtDate(worker?.date_of_joining) && { key: 'joined', tone: 'green', label: 'Joined', value: fmtDate(worker.date_of_joining) },
    worker?.employment_type && { key: 'type', tone: 'amber', label: 'Employment', value: titleCase(worker.employment_type) },
  ].filter(Boolean)

  return (
    <section className="profile-band">
      <div className="pb-left">
        {facts.length > 0 && (
          <div className="pb-facts">
            {facts.map((f) => (
              <div key={f.key} className={`pb-tile ${f.tone}`}>
                <span className="pb-tile-label">{f.label}</span>
                <strong className="pb-tile-value">{f.value}</strong>
              </div>
            ))}
          </div>
        )}
      </div>

      <Link to="/profile" className="pp-card" aria-label={`${name}, ${role} — open my profile`}>
        <div className="pp-photo" style={photo} aria-hidden="true">{initialsOf(name)}</div>
        <span className="pp-open" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 17 17 7M9 7h8v8" />
          </svg>
        </span>
        <div className="pp-overlay">
          <strong className="pp-name">{name}</strong>
          <span className="pp-role">{role}</span>
        </div>
      </Link>
    </section>
  )
}
