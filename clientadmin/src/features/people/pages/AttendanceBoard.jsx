import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { allPages, getAttendance, recordAttendance, getWorkers, getWorkerImports } from '../api.js'
import { formatDate, formatDateTime, statusLabel, toList, todayISO } from '../utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/features/people/people.css'
import FormDialog from '../components/FormDialog.jsx'
import Field from '../components/Field.jsx'
import SelfService from '../components/SelfService.jsx'
import AttendanceImportModal from '../components/AttendanceImportModal.jsx'
import useMyWorker from '../useMyWorker.js'
import { asUtc, attendanceDay, WORK_LOCATIONS } from '../selfService.js'
import {
  NOT_MARKED, dayRegister, monthDays, monthOf, monthRange, monthSummary, shiftDay, shiftMonth, statusCounts, workedText,
} from '../attendanceViews.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { searchRows } from '@/shared/utils/search.js'

const newForm = () => ({
  worker_id: '',
  work_date: todayISO(),
  clock_in_time: '',
  clock_out_time: '',
  status: 'present',
  work_location: '',
  notes: '',
})

const workerLabel = (w) => `${w.worker_code ? `${w.worker_code} - ` : ''}${w.first_name ?? ''} ${w.last_name ?? ''}`.trim()

// Your own month for everyone; HR also sees everyone on one day, or one employee's month.
const VIEWS = [
  ['mine', 'My attendance'],
  ['day', 'Day register'],
  ['employee', 'By employee'],
]

// People keeps times in UTC without a zone; shown in the viewer's own time.
const timeText = (value) =>
  value ? new Date(asUtc(value)).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '—'
const monthName = (month) => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const weekday = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' })

// A step back or forward (a month, a day).
function Arrow({ back = false, label, onClick, disabled = false }) {
  return (
    <button type="button" className="btn secondary att-arrow" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={back ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
      </svg>
    </button>
  )
}

export default function AttendanceBoard() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageAttendance)
  const [params, setParams] = useSearchParams()
  const asked = params.get('view')
  const view = canManage && VIEWS.some(([key]) => key === asked) ? asked : 'mine'
  const pickedWorker = params.get('worker') ?? ''
  const go = (next, worker = '') => setParams(next === 'mine' ? {} : { view: next, ...(worker ? { worker } : {}) }, { replace: true })

  const [modalOpen, setModalOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [form, setForm] = useState(newForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const workersQuery = useQuery(['workers', orgId, 'active-all'], ({ signal }) => allPages(getWorkers, { status: 'active', limit: 100 }, { signal }), {
    enabled: Boolean(orgId) && canManage,
  })
  const workers = workersQuery.data ?? []
  const imports = useQuery(['attendance-imports', orgId], ({ signal }) => getWorkerImports({ kind: 'attendance', limit: 10 }, { signal }).then(toList), {
    enabled: Boolean(orgId) && canManage,
  })
  const pastImports = imports.data ?? []
  const refresh = () => {
    invalidate(['attendance', orgId])
    invalidate(['attendance-imports', orgId])
    invalidate(['my-attendance'])
  }

  const openForm = () => {
    setForm(newForm())
    setError(null)
    setModalOpen(true)
  }

  const handleRecord = async (e) => {
    e.preventDefault()
    if (form.clock_in_time && form.clock_out_time && form.clock_out_time <= form.clock_in_time) {
      setError(new Error('Clock out must be after clock in.'))
      return
    }
    try {
      setSaving(true)
      setError(null)
      await recordAttendance({
        ...form,
        // The typed times are local; People keeps UTC.
        clock_in_time: form.clock_in_time ? new Date(`${form.work_date}T${form.clock_in_time}`).toISOString() : null,
        clock_out_time: form.clock_out_time ? new Date(`${form.work_date}T${form.clock_out_time}`).toISOString() : null,
        work_location: form.work_location || null,
        notes: form.notes.trim() || null,
      })
      setModalOpen(false)
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Attendance</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Daily attendance, check-in and check-out.
          </p>
        </div>
        {canManage && (
          <div className="row-actions wrap">
            <button type="button" className="btn secondary" onClick={() => setImportOpen(true)}>
              Import from machine
            </button>
            <button type="button" className="btn" onClick={openForm}>
              + Add attendance
            </button>
          </div>
        )}
      </div>

      <SelfService links={false} onChecked={refresh} />

      {canManage && (
        <div className="version-tabs att-tabs" role="tablist" aria-label="Attendance views">
          {VIEWS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              className={`version-tab${view === key ? ' active' : ''}`}
              onClick={() => go(key, key === 'employee' ? pickedWorker : '')}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {view === 'mine' && <MyAttendance orgId={orgId} />}
      {view === 'day' && (
        <DayRegister
          orgId={orgId}
          workers={workers}
          workersError={workersQuery.error}
          workersLoading={workersQuery.loading}
          onOpenEmployee={(id) => go('employee', id)}
        />
      )}
      {view === 'employee' && (
        <ByEmployee orgId={orgId} workers={workers} workerId={pickedWorker} onPick={(id) => go('employee', id)} />
      )}

      {modalOpen && (
        <FormDialog
          title="Add attendance"
          intro="Enter a day by hand, for example when importing past attendance. Times are saved for the chosen date."
          onClose={() => setModalOpen(false)}
          onSubmit={handleRecord}
          submitLabel="Save record"
          saving={saving}
          error={error}
        >
          <Field label="Employee" required error={fieldErrors.worker_id}>
            <select value={form.worker_id} onChange={(e) => setForm({ ...form, worker_id: e.target.value })}>
              <option value="">Select an employee</option>
              {workers.map((w) => (
                <option key={w.id} value={w.id}>{workerLabel(w)}</option>
              ))}
            </select>
          </Field>
          <div className="grid-2">
            <Field label="Date" required error={fieldErrors.work_date}>
              <input
                type="date"
                max={todayISO()}
                value={form.work_date}
                onChange={(e) => setForm({ ...form, work_date: e.target.value })}
              />
            </Field>
            <Field label="Status" error={fieldErrors.status}>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="present">Present</option>
                <option value="half_day">Half day</option>
                <option value="absent">Absent</option>
                <option value="holiday">Holiday</option>
                <option value="weekly_off">Weekly off</option>
                <option value="on_leave">On leave</option>
              </select>
            </Field>
            <Field label="Where" error={fieldErrors.work_location}>
              <select value={form.work_location} onChange={(e) => setForm({ ...form, work_location: e.target.value })}>
                <option value="">Not said</option>
                {Object.entries(WORK_LOCATIONS).map(([value, text]) => (
                  <option key={value} value={value}>{text}</option>
                ))}
              </select>
            </Field>
            <Field label="Clock in" error={fieldErrors.clock_in_time}>
              <input
                type="time"
                value={form.clock_in_time}
                onChange={(e) => setForm({ ...form, clock_in_time: e.target.value })}
              />
            </Field>
            <Field label="Clock out" error={fieldErrors.clock_out_time}>
              <input
                type="time"
                value={form.clock_out_time}
                onChange={(e) => setForm({ ...form, clock_out_time: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Notes" error={fieldErrors.notes}>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="e.g. Biometric sync"
            />
          </Field>
        </FormDialog>
      )}

      {canManage && pastImports.length > 0 && (
        <div className="panel" style={{ marginTop: 18 }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>Past attendance imports</h2>
          <div style={{ overflowX: 'auto' }}>
            <table className="table-plain">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Month</th>
                  <th>Status</th>
                  <th>Employees</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {pastImports.map((job) => (
                  <tr key={job.id}>
                    <td>{job.file_name}</td>
                    <td className="mono">
                      {job.options?.month && job.options?.year
                        ? `${String(job.options.month).padStart(2, '0')}-${job.options.year}`
                        : '—'}
                    </td>
                    <td>
                      <StatusBadge
                        status={job.status === 'checking' ? 'draft' : job.status === 'imported' ? 'done' : 'failed'}
                        label={job.status === 'checking' ? 'Checked' : job.status === 'imported' ? 'Imported' : 'Failed'}
                      />
                    </td>
                    <td className="small">
                      {job.created} created · {job.updated} updated · {job.skipped} skipped
                    </td>
                    <td>{formatDateTime(asUtc(job.started_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {importOpen && (
        <AttendanceImportModal
          workers={workers}
          onClose={() => setImportOpen(false)}
          onImported={refresh}
        />
      )}
    </div>
  )
}

// The signed-in person's own attendance, a month at a time.
function MyAttendance({ orgId }) {
  const { worker, missing, error } = useMyWorker()
  if (missing) {
    return <div className="panel center-note">Your login has no employee record, so there is no attendance of yours to show.</div>
  }
  if (error) return <ErrorBanner error={error} />
  if (!worker) return <PanelSkeleton />
  return <MonthView orgId={orgId} workerId={worker.id} nobody="You have no attendance recorded" />
}

// One employee's month: their days in order and what they add up to.
function MonthView({ orgId, workerId, nobody }) {
  const thisMonth = monthOf(attendanceDay())
  const [month, setMonth] = useState(thisMonth)
  const { start, end } = monthRange(month)
  const query = useQuery(
    ['attendance', orgId, { worker: workerId, month }],
    ({ signal }) => allPages(getAttendance, { worker_id: workerId, start_date: start, end_date: end }, { signal }),
    { enabled: Boolean(orgId && workerId), keepPrevious: true },
  )
  const days = monthDays(query.data ?? [])
  const sum = monthSummary(days)

  return (
    <>
      <div className="att-bar">
        <div className="att-step" aria-label="Month">
          <Arrow back label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} />
          <strong>{monthName(month)}</strong>
          <Arrow label="Next month" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))} />
        </div>
        {query.data && days.length > 0 && (
          <div className="hr-summary att-summary">
            <span className="hr-summary-total"><strong>{sum.present}</strong> {sum.present === 1 ? 'day' : 'days'} present</span>
            {sum.halfDay > 0 && <span className="hr-summary-item"><StatusBadge status="half_day" label="half day" /> {sum.halfDay}</span>}
            {sum.absent > 0 && <span className="hr-summary-item"><StatusBadge status="absent" label="absent" /> {sum.absent}</span>}
            {sum.onLeave > 0 && <span className="hr-summary-item"><StatusBadge status="on_leave" label="on leave" /> {sum.onLeave}</span>}
            <span className="hr-summary-item">Worked <strong>{workedText(sum.minutes)}</strong></span>
          </div>
        )}
      </div>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      <div className={`panel${query.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table-plain">
          <thead>
            <tr>
              <th>Date</th>
              <th>Check-in</th>
              <th>Check-out</th>
              <th>Worked</th>
              <th>Status</th>
              <th>Where</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={7} />
            ) : days.length === 0 ? (
              <tr><td colSpan={7} className="center-note">{nobody} in {monthName(month)}.</td></tr>
            ) : (
              days.map((r) => (
                <tr key={r.id}>
                  <td className="mono"><span className="att-weekday">{weekday(r.work_date)}</span> {formatDate(r.work_date)}</td>
                  <td>{timeText(r.clock_in_time)}</td>
                  <td>{timeText(r.clock_out_time)}</td>
                  <td>{workedText(r.working_minutes)}</td>
                  <td><StatusBadge status={r.status} label={statusLabel(r.status)} /></td>
                  <td>{WORK_LOCATIONS[r.work_location] || <span className="muted">—</span>}</td>
                  <td className="muted small">{r.notes || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}

// Everyone on one day, each person once: who is in, who is away, and who has no record yet.
function DayRegister({ orgId, workers, workersError, workersLoading, onOpenEmployee }) {
  const today = attendanceDay()
  const [day, setDay] = useState(today)
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const records = useQuery(
    ['attendance', orgId, { day }],
    ({ signal }) => allPages(getAttendance, { start_date: day, end_date: day }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const nameOf = (w) => (w.first_name || w.last_name || w.worker_code ? workerLabel(w) : '')
  const rows = dayRegister(workers, records.data ?? [], nameOf)
  const counts = statusCounts(rows)
  const filtered = status ? rows.filter((r) => r.status === status) : rows
  const shown = searchRows(filtered, q, (r) => [nameOf(r.worker), statusLabel(r.status), WORK_LOCATIONS[r.record?.work_location], r.record?.notes])
  const paged = usePageSlice(shown, 50)
  const loading = records.loading || workersLoading

  return (
    <>
      <div className="att-bar">
        <div className="att-step" aria-label="Day">
          <Arrow back label="Previous day" onClick={() => setDay(shiftDay(day, -1))} />
          <input type="date" aria-label="Day" max={today} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <Arrow label="Next day" disabled={day >= today} onClick={() => setDay(shiftDay(day, 1))} />
          {day !== today && <button type="button" className="btn secondary small-btn" onClick={() => setDay(today)}>Today</button>}
        </div>
        <SearchBox value={q} placeholder="Search employee, status or notes" immediate onChange={setQ} />
      </div>

      {!loading && rows.length > 0 && (
        <div className="att-chips" role="group" aria-label="Show">
          <button type="button" className={`att-chip${status ? '' : ' is-on'}`} aria-pressed={!status} onClick={() => setStatus('')}>
            Everyone <strong>{rows.length}</strong>
          </button>
          {counts.map(({ status: s, count }) => (
            <button
              key={s}
              type="button"
              className={`att-chip${status === s ? ' is-on' : ''}${s === NOT_MARKED ? ' is-missing' : ''}`}
              aria-pressed={status === s}
              onClick={() => setStatus(status === s ? '' : s)}
            >
              {s === NOT_MARKED ? 'Not marked' : statusLabel(s)} <strong>{count}</strong>
            </button>
          ))}
        </div>
      )}

      <ErrorBanner error={records.error || workersError} onRetry={records.reload} />
      <div className={`panel${records.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table-plain">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Status</th>
              <th>Check-in</th>
              <th>Check-out</th>
              <th>Worked</th>
              <th>Where</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={7} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="center-note">No active employees to show.</td></tr>
            ) : shown.length === 0 ? (
              <tr><td colSpan={7} className="center-note">Nobody matches. Clear the search or pick “Everyone”.</td></tr>
            ) : (
              paged.rows.map(({ worker, record, status: s }) => (
                <tr key={worker.id}>
                  <td>
                    {nameOf(worker) ? (
                      <button type="button" className="link-btn" onClick={() => onOpenEmployee(worker.id)} title="See their month">
                        {nameOf(worker)}
                      </button>
                    ) : (
                      <span className="muted">Not an active employee</span>
                    )}
                  </td>
                  <td>
                    {s === NOT_MARKED ? <span className="att-missing">Not marked</span> : <StatusBadge status={s} label={statusLabel(s)} />}
                  </td>
                  <td>{timeText(record?.clock_in_time)}</td>
                  <td>{timeText(record?.clock_out_time)}</td>
                  <td>{workedText(record?.working_minutes)}</td>
                  <td>{WORK_LOCATIONS[record?.work_location] || <span className="muted">—</span>}</td>
                  <td className="muted small">{record?.notes || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paged.pagerProps} />
    </>
  )
}

// HR: pick an employee, see their month.
function ByEmployee({ orgId, workers, workerId, onPick }) {
  const chosen = workers.find((w) => w.id === workerId)
  return (
    <>
      <div className="att-bar">
        <label className="inline-check">
          Employee
          <select value={workerId} onChange={(e) => onPick(e.target.value)}>
            <option value="">Choose an employee</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>{workerLabel(w)}</option>
            ))}
          </select>
        </label>
      </div>
      {workerId ? (
        <MonthView key={workerId} orgId={orgId} workerId={workerId} nobody={`${chosen ? workerLabel(chosen) : 'This employee'} has no attendance recorded`} />
      ) : (
        <div className="panel center-note">Choose an employee to see their attendance, a month at a time.</div>
      )}
    </>
  )
}
