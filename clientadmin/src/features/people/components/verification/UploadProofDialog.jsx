import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { uploadVerificationProof } from '../../api.js'
import {
  VERIFICATION_FILE_ACCEPT,
  verificationFileError,
} from '../../verification.js'
import Field from '../Field.jsx'
import FormDialog from '../FormDialog.jsx'
import { readFileAsBase64 } from '../letters/readBase64.js'

export default function UploadProofDialog({
  workerId,
  checkType,
  title,
  hasExisting = false,
  educationEntryId = null,
  onClose,
  onSaved,
}) {
  const [file, setFile] = useState(null)
  const [clientError, setClientError] = useState('')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = getFieldErrors(error)
  const fileError = clientError || fieldErrors.file

  async function handleSubmit(e) {
    e.preventDefault()
    const problem = verificationFileError(file)
    if (problem) {
      setClientError(problem)
      return
    }
    setClientError('')
    setError(null)
    setSaving(true)
    try {
      const contentBase64 = await readFileAsBase64(file)
      const updated = await uploadVerificationProof(
        workerId,
        checkType,
        { file_name: file.name, content_base64: contentBase64 },
        educationEntryId,
      )
      onSaved(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title={hasExisting ? `Replace proof · ${title}` : `Add proof · ${title}`}
      intro={
        hasExisting
          ? 'Uploading a new file replaces the proof currently attached to this check. The change is logged.'
          : 'Attach the file that supports this verification result.'
      }
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel={hasExisting ? 'Replace proof' : 'Upload proof'}
      savingLabel="Uploading…"
      saving={saving}
      error={error}
    >
      <Field label="Proof file" required error={fileError} hint="PDF, PNG or JPEG up to 10 MB.">
        <input
          type="file"
          accept={VERIFICATION_FILE_ACCEPT}
          onChange={(e) => {
            setFile(e.target.files?.[0] || null)
            if (clientError) setClientError('')
          }}
        />
      </Field>
    </FormDialog>
  )
}
