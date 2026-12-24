import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { toIsoDate } from '@/shared/utils/dates.js'
import { askCaseExplanation } from '../../api.js'
import Field from '../Field.jsx'
import FormDialog from '../FormDialog.jsx'
import { validateAskExplanation } from '../../warnings.js'

function defaultDueDate() {
  const d = new Date()
  d.setDate(d.getDate() + 7)
  return toIsoDate(d)
}

function tomorrowIso() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return toIsoDate(d)
}

export default function AskExplanationDialog({ caseItem, hasNoticeDraft, onClose, onSaved }) {
  const today = toIsoDate(new Date())
  const minDate = tomorrowIso()
  const initialDate =
    caseItem.reply_due_date && caseItem.reply_due_date > today
      ? caseItem.reply_due_date
      : defaultDueDate()

  const [replyDueDate, setReplyDueDate] = useState(initialDate)
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = validateAskExplanation({ replyDueDate, today })
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const updated = await askCaseExplanation(caseItem.id, { reply_due_date: replyDueDate })
      onSaved(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title={hasNoticeDraft ? 'Change reply due date' : 'Ask for an explanation'}
      intro={
        hasNoticeDraft
          ? 'Updating the due date rewrites the unissued request letter. Any manual changes to the letter text will be lost.'
          : 'This prepares a draft request for explanation letter. Nothing goes to the employee until the letter is issued.'
      }
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={hasNoticeDraft ? 'Update due date' : 'Prepare request letter'}
      savingLabel="Saving..."
      saving={saving}
      error={error}
    >
      <Field
        label="Reply due date"
        required
        error={fieldErrors.reply_due_date}
        hint="Must be after today."
      >
        <input
          type="date"
          min={minDate}
          value={replyDueDate}
          onChange={(e) => {
            setReplyDueDate(e.target.value)
            if (clientErrors.reply_due_date) setClientErrors({})
          }}
        />
      </Field>
    </FormDialog>
  )
}
