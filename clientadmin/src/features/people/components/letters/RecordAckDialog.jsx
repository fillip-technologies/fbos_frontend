import { useRef, useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import Field from '../Field.jsx'
import FormDialog from '../FormDialog.jsx'
import { recordLetterAcknowledgement } from '../../api.js'
import { LETTER_FILE_ACCEPT, letterFileError, validateRefusalInput } from '../../letters.js'
import { todayISO } from '../../utils.js'
import { readFileAsBase64 } from './readBase64.js'

// Records either a paper handover (optional scan) or a refusal (note and witness required).
export default function RecordAckDialog({ letter, method, onClose, onSaved }) {
  const isRefusal = method === 'refused'
  const fileRef = useRef(null)
  const [note, setNote] = useState('')
  const [witnessName, setWitnessName] = useState('')
  const [ackDate, setAckDate] = useState(todayISO())
  const [file, setFile] = useState(null)
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }
  const minDate = letter?.letter_date || undefined
  const maxDate = todayISO()

  function handleFileChange(e) {
    const chosen = e.target.files?.[0] || null
    if (!chosen) {
      setFile(null)
      setClientErrors((prev) => ({ ...prev, scan: undefined }))
      return
    }
    const problem = letterFileError(chosen)
    if (problem) {
      e.target.value = ''
      setFile(null)
      setClientErrors((prev) => ({ ...prev, scan: problem }))
      return
    }
    setFile(chosen)
    setClientErrors((prev) => ({ ...prev, scan: undefined }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = isRefusal ? validateRefusalInput({ note, witnessName }) : {}
    if (file) {
      const problem = letterFileError(file)
      if (problem) nextErrors.scan = problem
    }
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const payload = {
        method,
        note: note.trim() || null,
        witness_name: witnessName.trim() || null,
        acknowledged_on: ackDate || null,
        scan: file ? { file_name: file.name, content_base64: await readFileAsBase64(file) } : null,
      }
      const saved = await recordLetterAcknowledgement(letter.id, payload)
      onSaved(saved)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title={isRefusal ? 'Record refusal' : 'Record paper copy'}
      intro={
        isRefusal
          ? 'Record that the employee refused to acknowledge receiving this letter. A note and witness name are required.'
          : 'Record that a printed copy was handed over to the employee. Attach a signed scan if you have one.'
      }
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={isRefusal ? 'Record refusal' : 'Save paper copy'}
      saving={saving}
      error={error}
    >
      <div className="grid-2">
        <Field label="Date" error={fieldErrors.acknowledged_on} hint="Defaults to today if left blank.">
          <input type="date" value={ackDate} min={minDate} max={maxDate} onChange={(e) => setAckDate(e.target.value)} />
        </Field>
        <Field label="Witness name" required={isRefusal} error={fieldErrors.witness_name}>
          <input
            type="text"
            maxLength={255}
            value={witnessName}
            onChange={(e) => {
              setWitnessName(e.target.value)
              if (clientErrors.witness_name) setClientErrors((prev) => ({ ...prev, witness_name: undefined }))
            }}
            placeholder="Full name of witness"
          />
        </Field>
      </div>
      <Field label="Note" required={isRefusal} error={fieldErrors.note}>
        <textarea
          rows={3}
          maxLength={2000}
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
            if (clientErrors.note) setClientErrors((prev) => ({ ...prev, note: undefined }))
          }}
          placeholder={isRefusal ? 'What happened when the letter was offered.' : 'Optional handover details.'}
        />
      </Field>
      <Field
        label={isRefusal ? 'Supporting scan (optional)' : 'Signed scan (optional)'}
        error={fieldErrors.scan}
        hint="PDF, PNG or JPEG up to 10 MB."
      >
        <input ref={fileRef} type="file" accept={LETTER_FILE_ACCEPT} onChange={handleFileChange} />
      </Field>
      {file && (
        <p className="small muted" style={{ marginTop: -8 }}>
          Selected: {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
        </p>
      )}
    </FormDialog>
  )
}
