import { useMemo, useState } from 'react'
import { setPostJobProfile } from '@/features/people/api.js'
import Field from '@/features/people/components/Field.jsx'
import FormDialog from '@/features/people/components/FormDialog.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate } from '@/shared/api/useQuery.js'

// Link a post to a designation (or clear its designation link).
export default function SetDesignationDialog({
  orgId,
  workerId,
  post,
  designations = [],
  onClose,
  onSaved,
}) {
  const [value, setValue] = useState(post?.job_profile_id || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const fieldErrors = getFieldErrors(error)
  const activeDesignations = useMemo(
    () => (designations || []).filter((d) => d.status !== 'retired'),
    [designations],
  )
  const currentRetired = useMemo(() => {
    if (!post?.job_profile_id) return null
    if (activeDesignations.some((d) => d.id === post.job_profile_id)) return null
    return (designations || []).find((d) => d.id === post.job_profile_id) || null
  }, [post?.job_profile_id, activeDesignations, designations])

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await setPostJobProfile(workerId, post.post_ref, value || null)
      invalidate(['worker-posts', orgId])
      invalidate(['job-profiles', orgId])
      invalidate(['job-profile', orgId])
      invalidate(['job-profile-holders', orgId])
      onSaved?.()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title={`Set designation · ${post.title}`}
      intro="A primary post takes the designation's title. For people with a login, it then no longer follows their role in Users."
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
    >
      <Field label="Designation" error={fieldErrors.job_profile_id}>
        <select value={value} onChange={(e) => setValue(e.target.value)} autoFocus>
          <option value="">None (not linked)</option>
          {activeDesignations.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
          {currentRetired && (
            <option value={currentRetired.id}>
              {currentRetired.title} (Retired)
            </option>
          )}
        </select>
      </Field>
    </FormDialog>
  )
}
