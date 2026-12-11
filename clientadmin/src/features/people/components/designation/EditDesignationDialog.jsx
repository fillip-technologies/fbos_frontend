import { useMemo, useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { updateJobProfile } from '../../api.js'
import Field from '../Field.jsx'
import FormDialog from '../FormDialog.jsx'
import RolePicker from '../RolePicker.jsx'

const normalizeRoleSpecs = (list) =>
  (list || []).map(({ role_code, scope, unit_id }) => ({
    role_code,
    scope: scope || 'organization',
    ...(unit_id ? { unit_id } : {}),
  }))

// The form to change a designation's title, family, level, pay band and default roles.
export default function EditDesignationDialog({
  profile,
  bands,
  canSeePayBands,
  roleOptions,
  roleNames,
  unitName,
  onSaved,
  onClose,
}) {
  const initialRoles = useMemo(
    () =>
      (profile.default_role_codes || []).map((spec) => ({
        ...spec,
        name: spec.name || roleNames[spec.role_code] || spec.role_code,
      })),
    [profile.default_role_codes, roleNames],
  )

  const [form, setForm] = useState({
    title: profile.title || '',
    job_family: profile.job_family || '',
    job_level: profile.job_level || '',
    pay_band_id: profile.pay_band_id || '',
    default_role_codes: initialRoles,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const fieldErrors = getFieldErrors(error)
  const titleChanged = form.title.trim() !== (profile.title || '').trim()
  const renameCount = profile.holder_count || 0
  const showRenameWarning = titleChanged && renameCount > 0

  const set = (name) => (e) => setForm((prev) => ({ ...prev, [name]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const patch = {}
    if (form.title.trim() !== (profile.title || '').trim()) patch.title = form.title.trim()
    if (form.job_family.trim() !== (profile.job_family || '').trim()) patch.job_family = form.job_family.trim()
    if (form.job_level.trim() !== (profile.job_level || '').trim()) patch.job_level = form.job_level.trim()

    const initialBand = profile.pay_band_id || ''
    if (form.pay_band_id !== initialBand) {
      if (!form.pay_band_id) patch.clear_pay_band = true
      else patch.pay_band_id = form.pay_band_id
    }

    const nextRoles = normalizeRoleSpecs(form.default_role_codes)
    const prevRoles = normalizeRoleSpecs(profile.default_role_codes)
    if (JSON.stringify(nextRoles) !== JSON.stringify(prevRoles)) {
      patch.default_role_codes = nextRoles
    }

    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }

    setSaving(true)
    setError(null)
    try {
      const saved = await updateJobProfile(profile.id, patch)
      onSaved(saved, patch)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Edit designation"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
      wide={roleOptions.length > 0}
    >
      <Field
        label="Designation"
        required
        error={fieldErrors.title}
        hint={
          showRenameWarning
            ? `Renames the designation of ${renameCount} ${renameCount === 1 ? 'person' : 'people'}.`
            : undefined
        }
      >
        <input maxLength={255} value={form.title} onChange={set('title')} autoFocus />
      </Field>

      <div className="grid-2">
        <Field label="Job family" required error={fieldErrors.job_family}>
          <input maxLength={100} value={form.job_family} onChange={set('job_family')} />
        </Field>
        <Field label="Level" required error={fieldErrors.job_level}>
          <input maxLength={50} value={form.job_level} onChange={set('job_level')} />
        </Field>
        {(canSeePayBands || profile.pay_band) && (
          <Field label="Pay band" error={fieldErrors.pay_band_id}>
            <select value={form.pay_band_id} onChange={set('pay_band_id')}>
              <option value="">None</option>
              {bands.map((b) => (
                <option key={b.id} value={b.id}>{b.grade_code}</option>
              ))}
              {!canSeePayBands && profile.pay_band && !bands.some((b) => b.id === profile.pay_band.id) && (
                <option value={profile.pay_band.id}>{profile.pay_band.grade_code}</option>
              )}
            </select>
          </Field>
        )}
      </div>

      {roleOptions.length > 0 && (
        <Field
          label="Default access"
          full
          hint="Filled in when someone is given this designation. Still changeable each time."
          error={fieldErrors.default_role_codes}
        >
          <RolePicker
            options={roleOptions}
            value={form.default_role_codes}
            onChange={(default_role_codes) => setForm((prev) => ({ ...prev, default_role_codes }))}
            unitName={unitName}
          />
        </Field>
      )}
    </FormDialog>
  )
}
