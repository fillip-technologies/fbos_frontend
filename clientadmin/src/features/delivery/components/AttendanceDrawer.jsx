import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { WORK_LOCATIONS, asUtc } from '@/features/people/selfService.js'

// The team's attendance today in a side panel, in the same frame as the task panel (TeamDrawer): who is
// in, on leave, absent or not marked yet (teamToday's groups). People who manage attendance can open
// each person's month and the whole day register from here.
const time = (value) => (value ? new Date(asUtc(value)).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : null)
const STATUS_TEXT = { present: 'Present', half_day: 'Half day', on_leave: 'On leave', absent: 'Absent', holiday: 'Holiday', weekly_off: 'Weekly off' }
const statusText = (status) => STATUS_TEXT[status] ?? String(status).replace(/_/g, ' ')

function lineOf(row) {
  const r = row.record
  if (!r) return 'No check-in yet'
  const inAt = time(r.clock_in_time)
  const outAt = time(r.clock_out_time)
  return [
    row.status === 'present' && inAt ? null : statusText(row.status),
    inAt && `In ${inAt}`,
    outAt && `Out ${outAt}`,
    WORK_LOCATIONS[r.work_location],
  ].filter(Boolean).join(' · ')
}

export default function AttendanceDrawer({ title, today, nameOf, note = null, canManage = false, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="td-drawer-wrap" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="td-drawer-shade" aria-label="Close" onClick={onClose} />
      <aside className="td-drawer">
        <div className="td-drawer-head">
          <h2>{title} <span className="muted">· {today.in} of {today.total} in</span></h2>
          <button type="button" className="btn secondary small-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="td-drawer-body">
          {canManage && <p><Link className="btn small-btn" to="/people/attendance?view=day">Open the day register →</Link></p>}
          {note && <p className="muted small">{note}</p>}
          {today.groups.map(({ key, label, rows }) => (
            <details key={key} className="td-acc" open>
              <summary>{label} <span className="td-count">{rows.length}</span></summary>
              <ul className="td-list">
                {rows.map((row) => {
                  const body = (
                    <>
                      <span className="td-list-title">{nameOf(row.worker)}</span>
                      <span className="muted small">{lineOf(row)}</span>
                    </>
                  )
                  return (
                    <li key={row.worker.id}>
                      {canManage
                        ? <Link to={`/people/attendance?view=employee&worker=${row.worker.id}`} title="See their month">{body}</Link>
                        : <div className="td-list-row">{body}</div>}
                    </li>
                  )
                })}
              </ul>
            </details>
          ))}
        </div>
      </aside>
    </div>
  )
}
