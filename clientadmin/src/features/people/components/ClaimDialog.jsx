import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { submitReimbursement } from '../api.js'
import { CLAIM_CATEGORIES } from '../selfService.js'
import { todayISO } from '../utils.js'
import Field from './Field.jsx'
import FormDialog from './FormDialog.jsx'

// A reimbursement claim for money you spent. The amount is in your salary's currency.
export default function ClaimDialog({ workerId, onClose, onSaved }) {
  const [form, setForm] = useState({ category: 'travel', amount: '', spent_date: '', description: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await submitReimbursement({ ...form, worker_id: workerId, description: form.description.trim() })
      onSaved()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Reimbursement claim"
      intro="Money you spent for work. It is paid once someone else approves it."
      onClose={onClose}
      onSubmit={submit}
      submitLabel="Submit claim"
      savingLabel="Submitting..."
      saving={saving}
      error={error}
    >
      <div className="grid-2">
        <Field label="Category" required error={fieldErrors.category}>
          <select value={form.category} onChange={set('category')}>
            {Object.entries(CLAIM_CATEGORIES).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </Field>
        <Field label="Amount" required error={fieldErrors.amount}>
          <input type="number" min="0.01" step="0.01" value={form.amount} onChange={set('amount')} autoFocus />
        </Field>
        <Field label="Date spent" required error={fieldErrors.spent_date}>
          <input type="date" max={todayISO()} value={form.spent_date} onChange={set('spent_date')} />
        </Field>
      </div>
      <Field label="What it was for" required error={fieldErrors.description}>
        <textarea rows={2} value={form.description} onChange={set('description')} />
      </Field>
    </FormDialog>
  )
}
