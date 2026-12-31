import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { createShift, getShifts } from '../api.js'
import Field from '../components/Field.jsx'
import FormDialog from '../components/FormDialog.jsx'
import { toList } from '../utils.js'

const EMPTY = { name: '', start_time: '09:30', end_time: '18:30', grace_period_minutes: 15, half_day_hours: 4, full_day_hours: 8, is_overtime_eligible: true, is_default: false }

// "09:30:00" -> "09:30"
const clock = (value) => String(value).slice(0, 5)

// Shift creation. People applies the default shift to everyone; there is no per-employee
// allocation, and a shift can't be changed or removed once made.
export default function ShiftManagement() {
  const { user } = useAuth()
  const key = ['shifts', user.organization?.id]
  const { data, error: loadError, loading, reload } = useQuery(key, ({ signal }) => getShifts({ signal }))
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const shifts = toList(data)
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await createShift({
        ...form,
        name: form.name.trim(),
        grace_period_minutes: Number(form.grace_period_minutes),
        half_day_hours: Number(form.half_day_hours),
        full_day_hours: Number(form.full_day_hours),
      })
      setForm(null)
      invalidate(key)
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
          <h1>Shift Management</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Working shifts. The default shift is the one attendance is checked against.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => { setError(null); setForm(EMPTY) }}>+ Create shift</button>
      </div>

      <div className="alert">
        Late arrival and overtime are not yet worked out correctly for India time. Check them by hand until this is fixed.
      </div>
      <ErrorBanner error={loadError} onRetry={reload} />

      {(
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr><th>Shift</th><th>Hours</th><th>Grace</th><th>Half day / full day</th><th>Overtime</th></tr>
            </thead>
            <tbody>
              {loading && <TableSkeleton cols={5} rows={3} />}
              {!loading && shifts.length === 0 && <tr><td colSpan={5} className="center-note">No shifts yet. Use “+ Create shift” to add the first one.</td></tr>}
              {!loading && shifts.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong> {s.is_default && <span className="chip">Default</span>}</td>
                  <td>{clock(s.start_time)} – {clock(s.end_time)}</td>
                  <td>{s.grace_period_minutes} min</td>
                  <td>{Number(s.half_day_hours)} h / {Number(s.full_day_hours)} h</td>
                  <td>{s.is_overtime_eligible ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <FormDialog title="Create shift" intro="A shift can't be changed after it is created." onClose={() => setForm(null)} onSubmit={submit} submitLabel="Create shift" saving={saving} error={error}>
          <Field label="Shift name" required error={fieldErrors.name}>
            <input maxLength={128} value={form.name} onChange={set('name')} placeholder="e.g. General shift" autoFocus />
          </Field>
          <div className="grid-2">
            <Field label="Starts" required error={fieldErrors.start_time}><input type="time" value={form.start_time} onChange={set('start_time')} /></Field>
            <Field label="Ends" required error={fieldErrors.end_time}><input type="time" value={form.end_time} onChange={set('end_time')} /></Field>
            <Field label="Grace (minutes)" error={fieldErrors.grace_period_minutes}><input type="number" min="0" value={form.grace_period_minutes} onChange={set('grace_period_minutes')} /></Field>
            <Field label="Half day (hours)" error={fieldErrors.half_day_hours}><input type="number" min="0" step="0.5" value={form.half_day_hours} onChange={set('half_day_hours')} /></Field>
            <Field label="Full day (hours)" error={fieldErrors.full_day_hours}><input type="number" min="0" step="0.5" value={form.full_day_hours} onChange={set('full_day_hours')} /></Field>
          </div>
          <div className="field check-field">
            <label><input type="checkbox" checked={form.is_overtime_eligible} onChange={set('is_overtime_eligible')} /> Overtime counts on this shift</label>
          </div>
          <div className="field check-field">
            <label><input type="checkbox" checked={form.is_default} onChange={set('is_default')} /> Make this the default shift</label>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
