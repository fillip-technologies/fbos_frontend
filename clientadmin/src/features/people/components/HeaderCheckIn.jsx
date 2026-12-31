import { useEffect, useId, useRef, useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { clockIn, clockOut, getAttendance } from '../api.js'
import { asUtc, attendanceDay, nextCheck, WORK_LOCATIONS } from '../selfService.js'
import useMyWorker from '../useMyWorker.js'
import { toList } from '../utils.js'
import '../headerCheckIn.css'

const time = (value) => new Date(asUtc(value)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// Check-in / Check-out in the top bar on the dashboard, at every screen size.
// Reads today's record under the same key as SelfService, so both always agree. The button opens
// a small panel: where you work today (check-in), or a confirm with your check-in time (check-out).
// Nothing shows without attendance access, an employee record, or once the day is checked out.
export default function HeaderCheckIn() {
  const { user } = useAuth()
  const { worker } = useMyWorker()
  const canCheck = hasAccess(user, ACCESS.attendance)
  const day = attendanceDay()
  const today = useQuery(
    ['my-attendance', worker?.id, day],
    ({ signal }) => getAttendance({ worker_id: worker.id, start_date: day, end_date: day }, { signal }),
    { enabled: canCheck && Boolean(worker) },
  )
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const ref = useRef(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      ref.current?.querySelector('button')?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!canCheck || !worker || !today.data) return null
  const record = toList(today.data).find((r) => r.work_date === day)
  const step = nextCheck(record)
  if (!step) return null

  const check = async (location) => {
    setSaving(true)
    setError(null)
    try {
      if (step === 'in') await clockIn({ worker_id: worker.id, work_location: location })
      else await clockOut({ worker_id: worker.id })
      today.reload()
      setOpen(false)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const label = step === 'in' ? 'Check in' : 'Check out'
  return (
    <div className="hdr-check" ref={ref}>
      <button
        type="button"
        className={`btn small-btn hdr-check-btn${step === 'out' ? ' is-out' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => { setError(null); setOpen((o) => !o) }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        {label}
      </button>
      {open && (
        <div className="new-menu-pop hdr-check-pop" id={panelId}>
          {step === 'in' ? (
            <>
              <div className="new-menu-head">Where are you working today?</div>
              <ul>
                {Object.entries(WORK_LOCATIONS).map(([value, text]) => (
                  <li key={value}>
                    <button type="button" disabled={saving} aria-busy={saving} onClick={() => check(value)}>
                      <strong>{text}</strong>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <div className="new-menu-head">
                {record?.clock_in_time ? `Checked in at ${time(record.clock_in_time)}` : 'Checked in today'}
              </div>
              <button type="button" className="btn hdr-check-confirm" disabled={saving} aria-busy={saving} onClick={() => check()}>
                Check out now
              </button>
            </>
          )}
          <ErrorBanner error={error} />
        </div>
      )}
    </div>
  )
}
