import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import Field from '../Field.jsx'
import FormDialog from '../FormDialog.jsx'
import { fileOldLetter } from '../../api.js'
import { LETTER_FILE_ACCEPT, letterFileError, validateFiledLetterInput, visibleLetterTypes } from '../../letters.js'
import { todayISO } from '../../utils.js'
import { readFileAsBase64 } from './readBase64.js'

// Upload a scan of an old letter issued before FBOS (stored as `filed`, no number, no acknowledgement).
export default function FileOldLetterDialog({ workerId, workerName, canSeePay, canSeeDiscipline = false, onClose, onSaved }) {
  const allowedTypes = visibleLetterTypes({ canSeePay, canSeeDiscipline })
  const [letterType, setLetterType] = useState(allowedTypes[0]?.code || 'other')
  const [subject, setSubject] = useState('')
  const [letterDate, setLetterDate] = useState(todayISO())
  const [file, setFile] = useState(null)
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }

  function handleFileChange(e) {
    const chosen = e.target.files?.[0] || null
    if (!chosen) {
      setFile(null)
      setClientErrors((prev) => ({ ...prev, file: undefined }))
      return
    }
    const problem = letterFileError(chosen)
    if (problem) {
      e.target.value = ''
      setFile(null)
      setClientErrors((prev) => ({ ...prev, file: problem }))
      return
    }
    setFile(chosen)
    setClientErrors((prev) => ({ ...prev, file: undefined }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = validateFiledLetterInput({ letterType, subject, letterDate, file })
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const saved = await fileOldLetter({
        worker_id: workerId,
        letter_type: letterType,
        subject: subject.trim(),
        letter_date: letterDate,
        file: { file_name: file.name, content_base64: await readFileAsBase64(file) },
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
      title="Add an old letter"
      intro={`Keep a scan of a letter issued outside this app for ${workerName || 'this employee'}. Filed letters have no number and do not ask for acknowledgement.`}
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Save letter"
      savingLabel="Uploading..."
      saving={saving}
      error={error}
    >
      <div className="grid-2">
        <Field label="Letter type" required error={fieldErrors.letter_type}>
          <select value={letterType} onChange={(e) => setLetterType(e.target.value)}>
            {allowedTypes.map((t) => (
              <option key={t.code} value={t.code}>{t.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Letter date" required error={fieldErrors.letter_date}>
          <input type="date" value={letterDate} onChange={(e) => setLetterDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Subject" required error={fieldErrors.subject}>
        <input
          type="text"
          maxLength={255}
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value)
            if (clientErrors.subject) setClientErrors((prev) => ({ ...prev, subject: undefined }))
          }}
          placeholder="e.g. Offer letter 2024"
        />
      </Field>
      <Field label="File" required error={fieldErrors.file} hint="PDF, PNG or JPEG up to 10 MB.">
        <input type="file" accept={LETTER_FILE_ACCEPT} onChange={handleFileChange} />
      </Field>
      {file && (
        <p className="small muted" style={{ marginTop: -8 }}>
          Selected: {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
        </p>
      )}
    </FormDialog>
  )
}
