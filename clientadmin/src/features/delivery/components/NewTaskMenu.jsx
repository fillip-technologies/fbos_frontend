import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import './new-task-menu.css'

// One button for every way to start work, asking who it is for: yourself, your team, or another team.
export default function NewTaskMenu() {
  const { user: me } = useAuth()
  const [open, setOpen] = useState(false)
  const choices = [
    hasAccess(me, ACCESS.personalTasks) && { to: '/tasks/new?personal=1', title: 'For me', text: 'A task only you do' },
    hasAccess(me, ACCESS.manageTasks) && { to: '/tasks/new', title: 'For my team', text: 'Give work to someone in a team' },
    hasAccess(me, ACCESS.requestWork) && { to: '/requests/new', title: 'Ask another team', text: 'Request work from a team that is not yours' },
  ].filter(Boolean)
  if (!choices.length) return null

  return (
    <div className="new-task-menu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <button type="button" className="btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        + New task ▾
      </button>
      {open && (
        <div className="new-task-menu-list" role="menu" aria-label="Who is the task for?">
          <div className="new-task-menu-head">Who is it for?</div>
          {choices.map((c) => (
            <Link key={c.to} to={c.to} role="menuitem" className="new-task-menu-item" onClick={() => setOpen(false)}>
              <strong>{c.title}</strong>
              <span className="muted small">{c.text}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
