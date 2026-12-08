import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { submitLeaveRequest } from '../api.js'
import { daysBetween } from '../selfService.js'
import Field from './Field.jsx'
import FormDialog from './FormDialog.jsx'

// A leave application for yourself. `balances` are your days left per leave type.
export default function LeaveApplyDialog({ workerId, balances, onClose, onSaved }) {
  const [form, setForm] = useState({ leave_plan_id: '', start_date: '', end_date: '', days: '', reason: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const span = daysBetween(form.start_date, form.end_date)
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  // New dates reset a typed day count, which belonged to the old ones.
  const setDate = (key) => (e) => setForm({ ...form, [key]: e.target.value, days: '' })

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await submitLeaveRequest({
        worker_id: workerId,
        leave_plan_id: form.leave_plan_id,
        start_date: form.start_date,
        end_date: form.end_date,
        days_count: Number(form.days || span),
        reason: form.reason.trim(),
      })
      onSaved()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Leave application"
      intro="It goes to your approver. Your balance changes only when it is approved."
      onClose={onClose}
      onSubmit={submit}
      submitLabel="Apply"
      savingLabel="Applying..."
      saving={saving}
      error={error}
    >
      <Field label="Leave type" required error={fieldErrors.leave_plan_id}>
        <select value={form.leave_plan_id} onChange={set('leave_plan_id')} autoFocus>
          <option value="">Select a leave type</option>
          {balances.map((b) => (
            <option key={b.leave_plan_id} value={b.leave_plan_id}>{b.plan_name} ({Number(b.current_balance)} days left)</option>
          ))}
        </select>
      </Field>
      <div className="grid-2">
        <Field label="From" required error={fieldErrors.start_date}>
          <input type="date" value={form.start_date} onChange={setDate('start_date')} />
        </Field>
        <Field label="To" required error={fieldErrors.end_date}>
          <input type="date" min={form.start_date || undefined} value={form.end_date} onChange={setDate('end_date')} />
        </Field>
      </div>
      <Field label="Days" required error={fieldErrors.days_count} hint="Leave out weekly offs and holidays. Half days are 0.5.">
        <input type="number" min="0.5" step="0.5" max={span || undefined} value={form.days || span || ''} onChange={set('days')} />
      </Field>
      <Field label="Reason" required error={fieldErrors.reason}>
        <textarea rows={2} value={form.reason} onChange={set('reason')} />
      </Field>
    </FormDialog>
  )
}
