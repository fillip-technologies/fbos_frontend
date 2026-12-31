import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { clockIn, clockOut, getAttendance, getMyJobDescriptions } from '../api.js'
import '../jobDescriptions.css'
import { asUtc, attendanceDay, nextCheck, WORK_LOCATIONS } from '../selfService.js'
import useMyWorker from '../useMyWorker.js'
import { toList } from '../utils.js'

const time = (value) => new Date(asUtc(value)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// Today's check-in and check-out, and the two things people ask for most. On the Dashboard it
// carries the links; the Attendance page shows only the check-in (`links={false}`).
// `quietWithoutRecord`: show nothing, rather than the note, for a login without an employee record (the MIS).
export default function SelfService({ links = true, onChecked, quietWithoutRecord = false }) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const { worker, missing, error: workerError } = useMyWorker()
  const canCheck = hasAccess(user, ACCESS.attendance)
  const canLeave = links && hasAccess(user, ACCESS.leaves)
  const canClaim = links
  const day = attendanceDay()
  const today = useQuery(
    ['my-attendance', worker?.id, day],
    ({ signal }) => getAttendance({ worker_id: worker.id, start_date: day, end_date: day }, { signal }),
    { enabled: canCheck && Boolean(worker) },
  )
  const myJobQuery = useQuery(
    ['my-job-descriptions', orgId, user?.id],
    ({ signal }) => getMyJobDescriptions({ signal }),
    { enabled: links && Boolean(worker && orgId) },
  )
  const needsJobAccept = Boolean((myJobQuery.data?.posts || []).some((p) => p.needs_acceptance))
  const [location, setLocation] = useState('office')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  if (!canCheck && !canLeave && !canClaim) return null
  if (missing && quietWithoutRecord) return null
  if (missing) {
    return (
      <div className="panel" style={{ margin: '16px 0' }}>
        <p className="muted small" style={{ margin: 0 }}>
          Your login has no employee record yet, so check-in, leave application and reimbursement are not available.
          HR can add one under Users and employees.
        </p>
      </div>
    )
  }
  if (!worker) return <ErrorBanner error={workerError} />

  const record = today.data ? toList(today.data).find((r) => r.work_date === day) : undefined
  const step = today.data ? nextCheck(record) : null

  const check = async () => {
    setSaving(true)
    setError(null)
    try {
      if (step === 'in') await clockIn({ worker_id: worker.id, work_location: location })
      else await clockOut({ worker_id: worker.id })
      today.reload()
      onChecked?.()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="panel" style={{ margin: '16px 0' }}>
      <div className="section-head">
        <div>
          <h2>{links ? 'Employee Self-Service' : 'My attendance today'}</h2>
          {canCheck && today.data && (
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              {record?.clock_in_time ? `Checked in at ${time(record.clock_in_time)}.` : 'Not checked in today.'}
              {record?.clock_out_time && ` Checked out at ${time(record.clock_out_time)}.`}
            </p>
          )}
        </div>
        <div className="row-actions">
          {canCheck && step === 'in' && (
            <select aria-label="Working from" value={location} onChange={(e) => setLocation(e.target.value)}>
              {Object.entries(WORK_LOCATIONS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          )}
          {canCheck && step && (
            <button type="button" className="btn" onClick={check} disabled={saving} aria-busy={saving}>
              {step === 'in' ? 'Check-in' : 'Check-out'}
            </button>
          )}
          {canLeave && <Link className="btn secondary" to="/people/leaves?apply=1">Apply for leave</Link>}
          {canClaim && <Link className="btn secondary" to="/people/payroll?claim=1">Reimbursement claim</Link>}
          {links && (
            <Link
              className="btn secondary"
              to="/people/my-job"
              aria-label={needsJobAccept ? 'My job (waiting for you to accept)' : undefined}
            >
              My job{needsJobAccept && <span className="jd-notify-dot" aria-hidden="true" />}
            </Link>
          )}
          {links && <Link className="btn secondary" to="/people/my-payslips">My payslips</Link>}
          {links && <Link className="btn secondary" to="/people/my-salary">My salary</Link>}
        </div>
      </div>
      <ErrorBanner error={error || today.error} />
    </div>
  )
}
