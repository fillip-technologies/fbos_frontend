import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { todayIso } from '@/shared/utils/dates.js'
import { updateDisciplinaryCase } from '../../api.js'
import Field from '../Field.jsx'
import CountedTextarea from './CountedTextarea.jsx'
import FormDialog from '../FormDialog.jsx'
import {
  CASE_CATEGORIES,
  DESCRIPTION_MAX,
  INTERNAL_NOTE_MAX,
  validateCaseEdit,
} from '../../warnings.js'

export default function EditCaseDialog({ caseItem, hasNoticeDraft, onClose, onSaved }) {
  const today = todayIso()
  const [category, setCategory] = useState(caseItem.category || 'other')
  const [incidentDate, setIncidentDate] = useState(caseItem.incident_date || today)
  const [description, setDescription] = useState(caseItem.description || '')
  const [internalNote, setInternalNote] = useState(caseItem.internal_note || '')
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }

  function clearError(field) {
    if (clientErrors[field]) setClientErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = validateCaseEdit({ category, incidentDate, description, internalNote, today })
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const updated = await updateDisciplinaryCase(caseItem.id, {
        category,
        incident_date: incidentDate,
        description: description.trim(),
        internal_note: internalNote.trim() || null,
      })
      onSaved(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Edit case details"
      intro={
        hasNoticeDraft
          ? 'Correcting the category, date or description also rewrites the unissued request letter. Any manual changes to the letter text will be lost.'
          : 'Correct the incident details before asking for an explanation.'
      }
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Save changes"
      savingLabel="Saving..."
      saving={saving}
      error={error}
      wide
    >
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
