import { useState } from 'react'
import { updateSeparation } from '../api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import FormDialog from './FormDialog.jsx'
import Field from './Field.jsx'

// Correct an exit's details: dates, type, notice shortfall and reason. Works on a finalized exit too, for
// someone who left earlier than planned: the new last working day follows into their posts, leave and login,
// and the settlement's notice deduction and net payable are worked out again.
export default function SeparationEditDialog({ separation, onClose, onSaved }) {
  const [form, setForm] = useState({
    separation_type: separation.separation_type || 'resignation',
    resignation_date: separation.resignation_date || '',
    contractual_lwd: separation.contractual_lwd || '',
    agreed_lwd: separation.agreed_lwd || '',
    notice_shortfall_days: separation.notice_shortfall_days ?? 0,
    reason: separation.reason || '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.resignation_date || !form.contractual_lwd || !form.agreed_lwd) {
      setError(new Error('The resignation date and both last working days are required.'))
      return
    }
    if (form.contractual_lwd < form.resignation_date || form.agreed_lwd < form.resignation_date) {
      setError(new Error('Last working days cannot be earlier than the resignation date.'))
      return
    }
    try {
      setSaving(true)
      setError(null)
      await updateSeparation(separation.id, {
        ...form,
        notice_shortfall_days: Number(form.notice_shortfall_days) || 0,
        reason: form.reason.trim() || null,
      })
      onSaved?.()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const finalized = separation.status === 'exited'

  return (
    <FormDialog
      wide
      title={`Edit exit ${separation.separation_code}`}
      intro={
        finalized
          ? 'This exit is finalized. A new last working day also moves the end of their posts, the leave paid out and their login; the settlement is worked out again.'
          : 'Change the exit details. A new last working day also changes when their login ends.'
      }
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Save changes"
      saving={saving}
      error={error}
    >
      <div className="grid-2">
        <Field label="Type" error={fieldErrors.separation_type}>
          <select value={form.separation_type} onChange={(e) => set({ separation_type: e.target.value })}>
            <option value="resignation">Resignation</option>
            <option value="termination">Termination</option>
            <option value="mutual_separation">Mutual separation</option>
            <option value="retirement">Retirement</option>
          </select>
        </Field>
        <Field label="Resignation date" required error={fieldErrors.resignation_date}>
          <input type="date" value={form.resignation_date} onChange={(e) => set({ resignation_date: e.target.value })} />
        </Field>
        <Field label="Last working day (contract)" required error={fieldErrors.contractual_lwd}>
          <input type="date" value={form.contractual_lwd} onChange={(e) => set({ contractual_lwd: e.target.value })} />
        </Field>
        <Field label="Last working day (agreed)" required hint="Left earlier than planned? Set the day they actually left." error={fieldErrors.agreed_lwd}>
          <input type="date" value={form.agreed_lwd} onChange={(e) => set({ agreed_lwd: e.target.value })} />
        </Field>
        <Field label="Notice shortfall (days)" hint="Days short of the notice period." error={fieldErrors.notice_shortfall_days}>
          <input type="number" min="0" value={form.notice_shortfall_days} onChange={(e) => set({ notice_shortfall_days: e.target.value })} />
        </Field>
      </div>
      <Field label="Reason" error={fieldErrors.reason}>
        <textarea rows={3} value={form.reason} onChange={(e) => set({ reason: e.target.value })} placeholder="Why the dates changed, e.g. left early for personal reasons" />
      </Field>
    </FormDialog>
  )
}
