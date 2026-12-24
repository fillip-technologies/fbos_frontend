import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { recordPaperVerificationConsent } from '../../api.js'
import { todayISO } from '../../utils.js'
import {
  NOTE_MAX_LENGTH,
  VERIFICATION_FILE_ACCEPT,
  validatePaperConsentForm,
} from '../../verification.js'
import Field from '../Field.jsx'
import FormDialog from '../FormDialog.jsx'
import { readFileAsBase64 } from '../letters/readBase64.js'
import CountedTextarea from '../warnings/CountedTextarea.jsx'

export default function PaperConsentDialog({
  workerId,
  wordingVersion,
  onClose,
  onSaved,
  onStaleWording,
}) {
  const [givenOn, setGivenOn] = useState(todayISO())
  const [note, setNote] = useState('')
  const [scanFile, setScanFile] = useState(null)
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }

  async function handleSubmit(e) {
    e.preventDefault()
    const nextErrors = validatePaperConsentForm({ givenOn, note, scanFile }, todayISO())
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setSaving(true)
    try {
      const payload = {
        given_on: givenOn,
        note: note.trim() || null,
        wording_version: wordingVersion || undefined,
      }
      if (scanFile) {
        payload.scan = {
          file_name: scanFile.name,
          content_base64: await readFileAsBase64(scanFile),
        }
      }
      const updated = await recordPaperVerificationConsent(workerId, payload)
      onSaved(updated)
    } catch (err) {
      if (err?.code === 'STALE_CONSENT_WORDING') {
        await onStaleWording?.()
      }
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Record paper consent"
      intro="Use this when the employee signed a paper copy of the consent wording. A scan is optional."
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Record consent"
      savingLabel="Recording…"
      saving={saving}
      error={error}
    >
      <Field label="Date signed" required error={fieldErrors.given_on}>
        <input
          type="date"
          max={todayISO()}
          value={givenOn}
          onChange={(e) => {
            setGivenOn(e.target.value)
            if (clientErrors.given_on) setClientErrors((prev) => ({ ...prev, given_on: undefined }))
          }}
        />
      </Field>

      <Field label="Note" error={fieldErrors.note} hint="Optional context, such as where the signed copy is filed.">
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

      <Field label="Scanned copy" error={fieldErrors.scan} hint="Optional. PDF, PNG or JPEG up to 10 MB.">
        <input
          type="file"
          accept={VERIFICATION_FILE_ACCEPT}
          onChange={(e) => {
            setScanFile(e.target.files?.[0] || null)
            if (clientErrors.scan) setClientErrors((prev) => ({ ...prev, scan: undefined }))
          }}
        />
      </Field>
    </FormDialog>
  )
}
