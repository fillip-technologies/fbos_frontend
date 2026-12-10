import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { createJobProfile, createPayBand, getJobProfiles, getPayBands } from '../api.js'
import Field from '../components/Field.jsx'
import FormDialog from '../components/FormDialog.jsx'
import { formatCurrency, toList } from '../utils.js'
import { followName, nextSequenceCode, suggestCode } from '@/shared/utils/codes.js'

const EMPTY_PROFILE = { title: '', job_code: '', job_family: '', job_level: '', pay_band_id: '' }
const EMPTY_BAND = { grade_code: '', minimum_annual: '', midpoint_annual: '', maximum_annual: '' }

// Designations (job profiles) and the pay bands they sit in. People can add them but not change
// or remove them.
export default function Designations() {
  const { user } = useAuth()
  const orgId = user.organization?.id
  const profiles = useQuery(['job-profiles', orgId], () => getJobProfiles())
  const bands = useQuery(['pay-bands', orgId], () => getPayBands())
  const [dialog, setDialog] = useState(null) // { kind: 'profile' | 'band', form }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const form = dialog?.form
  // A designation's code follows its title ("Senior Developer" -> "SENIOR_DEVELOPER") until typed by
  // hand; a new pay band starts at the next free grade (G1, G2, ...). Both unique, both editable.
  const jobCodeFor = (title) => suggestCode(title, toList(profiles.data).map((p) => p.job_code), { style: 'upperSnake', maxLength: 50 })
  const set = (name) => (e) => {
    const value = e.target.value
    const next = { ...form, [name]: value }
    if (dialog.kind === 'profile' && name === 'title') next.job_code = followName(form.job_code, form.title, value, jobCodeFor)
    setDialog({ ...dialog, form: next })
  }
  const open = (kind) => {
    setError(null)
    const band = { ...EMPTY_BAND, grade_code: nextSequenceCode('G', toList(bands.data).map((b) => b.grade_code)) }
    setDialog({ kind, form: kind === 'profile' ? EMPTY_PROFILE : band })
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (dialog.kind === 'profile') {
        await createJobProfile({ ...form, job_code: form.job_code.trim().toUpperCase(), pay_band_id: form.pay_band_id || null })
        invalidate(['job-profiles', orgId])
      } else {
        await createPayBand({ ...form, grade_code: form.grade_code.trim().toUpperCase() })
        invalidate(['pay-bands', orgId])
      }
      setDialog(null)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Designations &amp; Pay Bands</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>The designations people can hold, and the yearly salary range of each grade.</p>
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={() => open('band')}>+ Add pay band</button>
          <button type="button" className="btn" onClick={() => open('profile')}>+ Add designation</button>
        </div>
      </div>
      <ErrorBanner error={profiles.error || bands.error} onRetry={() => { profiles.reload(); bands.reload() }} />

      <div className="people-section">
        <h2>Designations</h2>
        {profiles.loading ? <TableSkeleton /> : (
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table-plain">
              <thead><tr><th>Designation</th><th>Code</th><th>Job family</th><th>Level</th><th>Pay band</th></tr></thead>
              <tbody>
                {toList(profiles.data).length === 0 && <tr><td colSpan={5} className="center-note">No designations yet.</td></tr>}
                {toList(profiles.data).map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.title}</strong></td>
                    <td className="mono">{p.job_code}</td>
                    <td>{p.job_family}</td>
                    <td>{p.job_level}</td>
                    <td>{p.pay_band?.grade_code || <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="people-section">
        <h2>Pay bands</h2>
        {bands.loading ? <TableSkeleton /> : (
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table-plain">
              <thead><tr><th>Grade</th><th>Minimum (a year)</th><th>Midpoint</th><th>Maximum</th></tr></thead>
              <tbody>
                {toList(bands.data).length === 0 && <tr><td colSpan={4} className="center-note">No pay bands yet.</td></tr>}
                {toList(bands.data).map((b) => (
                  <tr key={b.id}>
                    <td className="mono">{b.grade_code}</td>
                    <td>{formatCurrency(b.minimum_annual, b.currency)}</td>
                    <td>{formatCurrency(b.midpoint_annual, b.currency)}</td>
                    <td>{formatCurrency(b.maximum_annual, b.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dialog?.kind === 'profile' && (
        <FormDialog title="Add designation" onClose={() => setDialog(null)} onSubmit={submit} submitLabel="Add designation" saving={saving} error={error}>
          <Field label="Designation" required error={fieldErrors.title}><input maxLength={255} value={form.title} onChange={set('title')} placeholder="e.g. Senior Developer" autoFocus /></Field>
          <div className="grid-2">
            <Field label="Code" required error={fieldErrors.job_code} hint="Filled in from the designation. You can change it."><input className="upper" maxLength={50} value={form.job_code} onChange={set('job_code')} placeholder="SR_DEV" /></Field>
            <Field label="Job family" required error={fieldErrors.job_family}><input maxLength={100} value={form.job_family} onChange={set('job_family')} placeholder="e.g. Engineering" /></Field>
            <Field label="Level" required error={fieldErrors.job_level}><input maxLength={50} value={form.job_level} onChange={set('job_level')} placeholder="e.g. L3" /></Field>
            <Field label="Pay band" error={fieldErrors.pay_band_id}>
              <select value={form.pay_band_id} onChange={set('pay_band_id')}>
                <option value="">None</option>
                {toList(bands.data).map((b) => <option key={b.id} value={b.id}>{b.grade_code}</option>)}
              </select>
            </Field>
          </div>
        </FormDialog>
      )}

      {dialog?.kind === 'band' && (
        <FormDialog title="Add pay band" intro="Yearly salary in rupees." onClose={() => setDialog(null)} onSubmit={submit} submitLabel="Add pay band" saving={saving} error={error}>
          <Field label="Grade code" required error={fieldErrors.grade_code} hint="The next free grade. You can change it."><input className="upper" maxLength={50} value={form.grade_code} onChange={set('grade_code')} placeholder="G3" autoFocus /></Field>
          <div className="grid-3">
            <Field label="Minimum" required error={fieldErrors.minimum_annual}><input type="number" min="0" value={form.minimum_annual} onChange={set('minimum_annual')} /></Field>
            <Field label="Midpoint" required error={fieldErrors.midpoint_annual}><input type="number" min="0" value={form.midpoint_annual} onChange={set('midpoint_annual')} /></Field>
            <Field label="Maximum" required error={fieldErrors.maximum_annual}><input type="number" min={form.minimum_annual || 0} value={form.maximum_annual} onChange={set('maximum_annual')} /></Field>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
