import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { recordVerificationCheck } from '../../api.js'
import {
  CHECK_DETAIL_FIELDS,
  CHECK_LABELS,
  NOTE_MAX_LENGTH,
  buildCheckPayload,
  initialCheckForm,
  noteRequiredForStatus,
  statusOptionsForCheck,
  validateCheckForm,
} from '../../verification.js'
import Field from '../Field.jsx'
import FormDialog from '../FormDialog.jsx'
import CountedTextarea from '../warnings/CountedTextarea.jsx'

export default function RecordResultDialog({
  workerId,
  checkType,
  row,
  title,
  hasEducationEntry = true,
  educationEntryId = null,
  onClose,
  onSaved,
}) {
  const initial = initialCheckForm(checkType, row, { hasEducationEntry })
  const [status, setStatus] = useState(initial.status)
  const [note, setNote] = useState(initial.note)
  const [details, setDetails] = useState(initial.details)
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const options = statusOptionsForCheck(checkType, { hasEducationEntry })
  const detailFields = CHECK_DETAIL_FIELDS[checkType] || []
  const noteRequired = noteRequiredForStatus(status)
  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }
  const dialogTitle = title || `Record result · ${CHECK_LABELS[checkType] || checkType}`

  function setDetailValue(key, value) {
    setDetails((prev) => ({ ...prev, [key]: value }))
    const errKey = `details.${key}`
    if (clientErrors[errKey]) setClientErrors((prev) => ({ ...prev, [errKey]: undefined }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = validateCheckForm(checkType, { status, note, details, hasEducationEntry })
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const payload = buildCheckPayload(checkType, {
        status,
        note,
        details,
        educationEntryId,
      })
      const updated = await recordVerificationCheck(workerId, checkType, payload)
      onSaved(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      wide={detailFields.length > 0}
      title={dialogTitle}
      intro={
        checkType === 'education' && !hasEducationEntry
          ? 'No education entries are on file yet. You can mark this Not needed or Could not verify.'
          : 'A mismatch only informs HR; nothing changes automatically on the employee record.'
      }
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Save result"
      savingLabel="Saving…"
      saving={saving}
      error={error}
    >
      <Field label="Result" required error={fieldErrors.status}>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value)
            if (clientErrors.status || clientErrors.note) {
              setClientErrors((prev) => ({ ...prev, status: undefined, note: undefined }))
            }
          }}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </Field>

      {detailFields.length > 0 && (
        <div className="grid-2">
          {detailFields.map((field) => (
            <Field
              key={field.key}
              label={field.label}
              full={Boolean(field.multiline)}
              error={fieldErrors[`details.${field.key}`]}
            >
              {field.multiline ? (
                <textarea
                  rows={3}
                  maxLength={field.maxLength}
                  placeholder={field.placeholder}
                  value={details[field.key] || ''}
                  onChange={(e) => setDetailValue(field.key, e.target.value)}
                />
              ) : (
                <input
                  type="text"
                  maxLength={field.maxLength}
                  placeholder={field.placeholder}
                  value={details[field.key] || ''}
                  onChange={(e) => setDetailValue(field.key, e.target.value)}
                />
              )}
            </Field>
          ))}
        </div>
      )}

      <Field
        label="Note"
        required={noteRequired}
        error={fieldErrors.note}
        hint={noteRequired ? 'Required for Mismatch, Could not verify and Not needed.' : 'Optional notes visible only to authorized HR staff.'}
      >
        <CountedTextarea
          rows={3}
          maxLength={NOTE_MAX_LENGTH}
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
            if (clientErrors.note) setClientErrors((prev) => ({ ...prev, note: undefined }))
          }}
        />
      </Field>
    </FormDialog>
  )
}
