import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import useMyWorker from '@/features/people/useMyWorker.js'

// A profile band for the signed-in person: a profile card on the left, and a few info tiles on the
// right built only from what we already know about them (department, employee ID, joining date,
// employment type). The backend has no employee photo yet, so a coloured monogram fills the photo
// block; swap it for an <img> in the same block when a photo exists.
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
  const org = user.organization?.name
  const h = hueOf(name)
  const photo = { background: `linear-gradient(135deg, hsl(${h} 72% 58%), hsl(${(h + 40) % 360} 68% 46%))` }

  const facts = [
    user.home_unit?.name && { key: 'dept', tone: 'blue', label: 'Department', value: user.home_unit.name },
    worker?.worker_code && { key: 'id', tone: 'violet', label: 'Employee ID', value: worker.worker_code },
    fmtDate(worker?.date_of_joining) && { key: 'joined', tone: 'green', label: 'Joined', value: fmtDate(worker.date_of_joining) },
    worker?.employment_type && { key: 'type', tone: 'amber', label: 'Employment', value: titleCase(worker.employment_type) },
  ].filter(Boolean)

  return (
    <section className="profile-band">
      <div className="pb-card">
        <div className="pb-photo" style={photo} aria-hidden="true">{initialsOf(name)}</div>
        <div className="pb-main">
          <h2 className="pb-name">{name}</h2>
          <p className="pb-role">{role}</p>
          {org && <p className="pb-org muted small">{org}</p>}
          <div className="pb-actions">
            <Link to="/profile" className="btn secondary small-btn">My profile</Link>
            <Link to="/people/my-job" className="btn secondary small-btn">My job</Link>
          </div>
        </div>
      </div>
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
    </section>
  )
}
