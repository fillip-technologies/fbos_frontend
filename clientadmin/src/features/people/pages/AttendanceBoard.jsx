import { useState, useEffect, useMemo } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { getAttendance, recordAttendance, getWorkers, getWorkerImports } from '../api.js'
import { formatDate, formatDateTime, statusLabel, toList, todayISO } from '../utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/features/people/people.css'
import FormDialog from '../components/FormDialog.jsx'
import Field from '../components/Field.jsx'
import SelfService from '../components/SelfService.jsx'
import AttendanceImportModal from '../components/AttendanceImportModal.jsx'
import { asUtc, WORK_LOCATIONS } from '../selfService.js'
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

const workerLabel = (w) => `${w.worker_code ? `${w.worker_code} - ` : ''}${w.first_name} ${w.last_name}`.trim()

export default function AttendanceBoard() {
  const { user } = useAuth()
  const canManage = hasAccess(user, ACCESS.manageAttendance)
  const [records, setRecords] = useState([])
  const [workers, setWorkers] = useState([])
  const [pastImports, setPastImports] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [form, setForm] = useState(newForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [q, setQ] = useState('')
  const fieldErrors = getFieldErrors(error)

  const workerNames = useMemo(() => Object.fromEntries(workers.map((w) => [w.id, workerLabel(w)])), [workers])

  const loadData = async () => {
    try {
      setLoading(true)
      setLoadError(null)
      const [attRes, workerRes, importsRes] = await Promise.all([
        getAttendance(),
        getWorkers({ limit: 100 }).catch(() => []),
        canManage ? getWorkerImports({ kind: 'attendance', limit: 10 }).catch(() => []) : Promise.resolve([]),
      ])
      setRecords(toList(attRes))
      setWorkers(toList(workerRes))
      setPastImports(toList(importsRes))
    } catch (err) {
      setLoadError(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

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
      loadData()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  // How the records on this page break down by status.
  const byStatus = records.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {})
  const shownRecords = searchRows(records, q, (r) => [workerNames[r.worker_id], r.work_date, formatDate(r.work_date), statusLabel(r.status), WORK_LOCATIONS[r.work_location], r.notes])
  const pagedRecords = usePageSlice(shownRecords)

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

      <SelfService links={false} onChecked={loadData} />

      <ErrorBanner error={loadError} onRetry={loadData} />

      {!loading && records.length > 0 && (
        <div className="hr-summary" aria-label="Records on this page by status">
          <span className="hr-summary-total"><strong>{records.length}</strong> records</span>
          {Object.entries(byStatus).map(([status, n]) => (
            <span key={status} className="hr-summary-item"><StatusBadge status={status} label={statusLabel(status)} /> {n}</span>
          ))}
        </div>
      )}

      {records.length > 0 && (
        <div className="toolbar">
          <SearchBox value={q} placeholder="Search employee, date, status or notes" immediate onChange={setQ} />
        </div>
      )}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table-plain">
          <thead>
            <tr>
              <th>Date</th>
              <th>Employee</th>
              <th>Check-in</th>
              <th>Check-out</th>
              <th>Worked</th>
              <th>Status</th>
              <th>Where</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={8} />
            ) : q && shownRecords.length === 0 ? (
              <tr><td colSpan={8} className="center-note">No records match “{q}”.</td></tr>
            ) : records.length === 0 ? (
              <tr><td colSpan={8} className="center-note">No attendance records yet. Employees check in from the home page{canManage ? ', or use “+ Add attendance”' : ''}.</td></tr>
            ) : (
              pagedRecords.rows.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{formatDate(r.work_date)}</td>
                  <td>{workerNames[r.worker_id] || <span className="mono muted">{r.worker_id}</span>}</td>
                  <td>{formatDateTime(asUtc(r.clock_in_time))}</td>
                  <td>{formatDateTime(asUtc(r.clock_out_time))}</td>
                  <td>
                    {r.working_minutes > 0 ? `${Math.floor(r.working_minutes / 60)}h ${r.working_minutes % 60}m` : '—'}
                  </td>
                  <td><StatusBadge status={r.status} label={statusLabel(r.status)} /></td>
                  <td>{WORK_LOCATIONS[r.work_location] || <span className="muted">—</span>}</td>
                  <td className="muted small">{r.notes || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...pagedRecords.pagerProps} />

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
          onImported={() => loadData()}
        />
      )}
    </div>
  )
}
