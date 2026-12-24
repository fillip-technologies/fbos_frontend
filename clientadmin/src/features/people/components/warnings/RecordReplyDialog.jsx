import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { parseDate, toIsoDate, todayIso } from '@/shared/utils/dates.js'
import { recordCaseReply } from '../../api.js'
import Field from '../Field.jsx'
import CountedTextarea from './CountedTextarea.jsx'
import FormDialog from '../FormDialog.jsx'
import { REPLY_MAX, validateRecordReply } from '../../warnings.js'

export default function RecordReplyDialog({ caseItem, onClose, onSaved }) {
  const today = todayIso()
  const noticeDateObj = parseDate(caseItem.notice_issued_at)
  const noticeIssuedDate = noticeDateObj ? toIsoDate(noticeDateObj) : null

  const [text, setText] = useState('')
  const [repliedOn, setRepliedOn] = useState(today)
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = validateRecordReply({ text, repliedOn, noticeIssuedDate, today })
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const updated = await recordCaseReply(caseItem.id, {
        text: text.trim(),
        replied_on: repliedOn,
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
      title="Record a paper reply"
      intro="Copy the employee’s written reply here so it stays on the case file. It will be marked as written down by HR."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Save reply"
      savingLabel="Saving..."
      saving={saving}
      error={error}
      wide
    >
      <Field
        label="Reply received on"
        required
        error={fieldErrors.replied_on}
        hint={noticeIssuedDate ? 'Cannot be before the request letter date or in the future.' : 'Cannot be in the future.'}
      >
        <input
          type="date"
          min={noticeIssuedDate || undefined}
          max={today}
          value={repliedOn}
          onChange={(e) => {
            setRepliedOn(e.target.value)
            if (clientErrors.replied_on) setClientErrors((prev) => ({ ...prev, replied_on: undefined }))
          }}
        />
      </Field>

      <Field label="Employee’s reply" required error={fieldErrors.text}>
        <CountedTextarea
          rows={8}
          maxLength={REPLY_MAX}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (clientErrors.text) setClientErrors((prev) => ({ ...prev, text: undefined }))
          }}
        />
      </Field>
    </FormDialog>
  )
}
