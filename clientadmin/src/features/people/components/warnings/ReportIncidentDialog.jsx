import { useMemo, useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useLookup } from '@/shared/api/useQuery.js'
import { todayIso } from '@/shared/utils/dates.js'
import { createDisciplinaryCase, getAllWorkers } from '../../api.js'
import { workerDisplayName } from '../../utils.js'
import Field from '../Field.jsx'
import CountedTextarea from './CountedTextarea.jsx'
import FormDialog from '../FormDialog.jsx'
import {
  CASE_CATEGORIES,
  DESCRIPTION_MAX,
  INTERNAL_NOTE_MAX,
  pickableEmployees,
  validateCaseCreate,
} from '../../warnings.js'

// Dialog to report a disciplinary incident (manageWarnings only).
// When fixedWorkerId is given (from an employee's Warnings tab), the employee is locked in.
export default function ReportIncidentDialog({
  orgId,
  fixedWorkerId = '',
  fixedWorkerName = '',
  onClose,
  onSaved,
}) {
  const { user } = useAuth()
  const today = todayIso()
  const needsPicker = !fixedWorkerId

  const workersQuery = useLookup(
    ['all-workers', orgId, 'disciplinary-picker'],
    ({ signal }) => getAllWorkers(orgId, {}, { signal }),
    { enabled: Boolean(orgId && needsPicker) },
  )
  const workers = useMemo(() => {
    const raw = Array.isArray(workersQuery.data?.data) ? workersQuery.data.data : []
    return pickableEmployees(raw, user?.id).sort((a, b) =>
      workerDisplayName(a).localeCompare(workerDisplayName(b)),
    )
  }, [workersQuery.data, user?.id])

  const [workerId, setWorkerId] = useState(fixedWorkerId)
  const [category, setCategory] = useState('attendance')
  const [incidentDate, setIncidentDate] = useState(today)
  const [description, setDescription] = useState('')
  const [internalNote, setInternalNote] = useState('')
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }

  function clearError(field) {
    if (clientErrors[field]) setClientErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = validateCaseCreate({
      workerId: fixedWorkerId || workerId,
      category,
      incidentDate,
      description,
      internalNote,
      today,
      currentUserId: user?.id,
      workers,
    })
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const saved = await createDisciplinaryCase({
        worker_id: fixedWorkerId || workerId,
        category,
        incident_date: incidentDate,
        description: description.trim(),
        internal_note: internalNote.trim() || null,
      })
      onSaved(saved)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Report an incident"
      intro="Record the facts before deciding what to do next. Reporting does not send anything to the employee yet."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Report incident"
      savingLabel="Saving..."
      saving={saving}
      error={error}
      wide
    >
      {needsPicker ? (
        <Field label="Employee" required error={fieldErrors.worker_id}>
          <select
            value={workerId}
            disabled={workersQuery.loading}
            onChange={(e) => {
              setWorkerId(e.target.value)
              clearError('worker_id')
            }}
          >
            <option value="">
              {workersQuery.loading ? 'Loading employees...' : 'Select an employee'}
            </option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {workerDisplayName(w)}{w.worker_code ? ` (${w.worker_code})` : ''}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <Field label="Employee">
          <input type="text" value={fixedWorkerName || 'Selected employee'} disabled readOnly />
        </Field>
      )}

      {workersQuery.error && (
        <p className="field-error" style={{ marginTop: -8, marginBottom: 12 }}>
          Could not load the employee list. Close this dialog and try again.
        </p>
      )}

      <div className="grid-2">
        <Field label="Category" required error={fieldErrors.category}>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              clearError('category')
            }}
          >
            {CASE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Incident date" required error={fieldErrors.incident_date}>
          <input
            type="date"
            max={today}
            value={incidentDate}
            onChange={(e) => {
              setIncidentDate(e.target.value)
              clearError('incident_date')
            }}
          />
        </Field>
      </div>

      <Field
        label="What happened"
        required
        error={fieldErrors.description}
        hint="The employee will read this."
      >
        <CountedTextarea
          rows={5}
          maxLength={DESCRIPTION_MAX}
          value={description}
          onChange={(e) => {
            setDescription(e.target.value)
            clearError('description')
          }}
        />
      </Field>

      <Field
        label="Private note"
        error={fieldErrors.internal_note}
        hint="Only HR sees this."
      >
        <textarea
          rows={3}
          maxLength={INTERNAL_NOTE_MAX}
          value={internalNote}
          onChange={(e) => {
            setInternalNote(e.target.value)
            clearError('internal_note')
          }}
        />
      </Field>
    </FormDialog>
  )
}
