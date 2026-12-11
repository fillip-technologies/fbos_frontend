import { useState } from 'react'
import { publishJobDescription } from '@/features/people/api.js'
import Field from '@/features/people/components/Field.jsx'
import FormDialog from '@/features/people/components/FormDialog.jsx'
import '@/features/people/jobDescriptions.css'
import { getFieldErrors } from '@/shared/api/errors.js'

// Confirm dialog for publishing a draft job description.
export default function PublishDialog({
  draftId,
  hasPublished = false,
  holdersCount = null,
  jdEnabled = false,
  onPublished,
  onClose,
}) {
  const [note, setNote] = useState('')
  const [needsReacceptance, setNeedsReacceptance] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const fieldErrors = getFieldErrors(error)
  const publishIssues = [fieldErrors.purpose, fieldErrors.responsibilities].filter(Boolean)

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const published = await publishJobDescription(draftId, {
        change_note: note.trim() || null,
        needs_reacceptance: hasPublished ? needsReacceptance : false,
      })
      onPublished?.(published)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Publish job description"
      onClose={onClose}
      onSubmit={submit}
      submitLabel="Publish"
      savingLabel="Publishing..."
      saving={saving}
      error={publishIssues.length > 0 ? null : error}
    >
      {publishIssues.length > 0 && (
        <div className="alert error" role="alert">
          <span>{publishIssues.join(' ')}</span>
        </div>
      )}

      <Field label="What changed" hint="Shown in the version history" error={fieldErrors.change_note}>
        <textarea
          rows={3}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional summary of what changed in this version"
        />
      </Field>

      {hasPublished && (
        <label className="jd-switch-item" style={{ marginBottom: 6 }}>
          <input
            type="checkbox"
            checked={needsReacceptance}
            onChange={(e) => setNeedsReacceptance(e.target.checked)}
          />
          Ask everyone holding this designation to accept it again
        </label>
      )}

      {(holdersCount != null || !jdEnabled) && (
        <p className="muted small" style={{ margin: '6px 0 0' }}>
          {holdersCount != null && `${holdersCount} ${holdersCount === 1 ? 'person holds' : 'people hold'} this designation.`}
          {holdersCount != null && !jdEnabled ? ' ' : ''}
          {!jdEnabled && 'Job descriptions are off, so nobody is asked until they are switched on.'}
        </p>
      )}
    </FormDialog>
  )
}
