import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { withdrawDisciplinaryCase } from '../../api.js'
import Field from '../Field.jsx'
import CountedTextarea from './CountedTextarea.jsx'
import FormDialog from '../FormDialog.jsx'
import { WITHDRAW_REASON_MAX, validateWithdraw } from '../../warnings.js'

export default function WithdrawCaseDialog({ caseItem, onClose, onSaved }) {
  const [reason, setReason] = useState('')
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = validateWithdraw({ reason })
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const updated = await withdrawDisciplinaryCase(caseItem.id, { reason: reason.trim() })
      onSaved(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Withdraw this case?"
      intro="Any unissued draft letters for this case will be cancelled. Letters that have already been sent stay on file for the record."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Withdraw case"
      savingLabel="Withdrawing..."
      saving={saving}
      error={error}
    >
      <Field label="Reason for withdrawing" required error={fieldErrors.reason}>
        <CountedTextarea
          rows={4}
          maxLength={WITHDRAW_REASON_MAX}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value)
            if (clientErrors.reason) setClientErrors((prev) => ({ ...prev, reason: undefined }))
          }}
        />
      </Field>
    </FormDialog>
  )
}
