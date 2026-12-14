import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import useMyWorker from '@/features/people/useMyWorker.js'

// An ID-card style profile at the top of the signed-in person's home: a big photo, their name and
// role, and their department and employee code — like a work badge. The backend has no employee photo
// yet, so a coloured monogram fills the photo block; when a photo exists, swap it for an <img> in the
// same block. The colour is derived from the name, so it is the same for a person without any stored value.
function initialsOf(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
}
function hueOf(name) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

export default function MyProfileCard() {
  const { user } = useAuth()
  const { worker } = useMyWorker()

  const name = worker?.display_name || [worker?.first_name, worker?.last_name].filter(Boolean).join(' ').trim() || user.name
  const role = worker?.designation || worker?.job_title || 'Team member'
  const org = user.organization?.name
  const meta = [user.home_unit?.name, worker?.worker_code].filter(Boolean).join('   ·   ')
  const h = hueOf(name)
  const photo = { background: `linear-gradient(135deg, hsl(${h} 72% 58%), hsl(${(h + 40) % 360} 68% 46%))` }

  return (
    <section className="id-card">
      <div className="id-card-band" aria-hidden="true" />
      <div className="id-card-body">
        <div className="id-photo" style={photo} aria-hidden="true">{initialsOf(name)}</div>
        <div className="id-info">
          {org && <span className="id-org">{org}</span>}
          <h2 className="id-name">{name}</h2>
          <p className="id-role">{role}</p>
          {meta && <p className="id-meta">{meta}</p>}
          <div className="id-actions">
            <Link to="/profile" className="btn secondary small-btn">My profile</Link>
            <Link to="/people/my-job" className="btn secondary small-btn">My job</Link>
          </div>
        </div>
      </div>
    </section>
  )
}
