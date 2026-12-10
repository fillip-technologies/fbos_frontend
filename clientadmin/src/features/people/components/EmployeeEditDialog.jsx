import { useEffect, useState } from 'react'
import { getWorkers, updateWorker } from '../api.js'
import { buildWorkerUpdateBody, toList, workerDisplayName, workerToEditForm } from '../utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import useAccessCatalog from '@/features/access/useAccessCatalog.js'
import UnitSelect from '@/features/access/components/UnitSelect.jsx'
import FormDialog from './FormDialog.jsx'
import Field from './Field.jsx'

// Edit an employee's profile: personal details, emergency contact and employment. ID numbers and
// bank accounts have their own tabs.
export default function EmployeeEditDialog({ worker, units: providedUnits, onClose, onSaved }) {
  const { orgId } = useActiveOrg()
  const { units: catalogUnits } = useAccessCatalog(providedUnits ? null : orgId)
  const units = providedUnits || catalogUnits
  const [form, setForm] = useState(() => workerToEditForm(worker))
  const [confirmJoiningDate, setConfirmJoiningDate] = useState(Boolean(worker.joining_date_needs_check))
  const [markComplete, setMarkComplete] = useState(Boolean(worker.needs_completion))
  const [managers, setManagers] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (name) => (e) => setForm((prev) => ({ ...prev, [name]: e.target.value }))

  useEffect(() => {
    getWorkers({ limit: 100 })
      .then((res) => setManagers(toList(res).filter((w) => w.id !== worker.id && w.status !== 'exited')))
      .catch(() => setManagers([]))
  }, [worker.id])

  const handleSubmit = async (e) => {
    e.preventDefault()
    const body = buildWorkerUpdateBody(worker, form, { confirmJoiningDate, markComplete })
    if (Object.keys(body).length === 0) {
      onClose()
      return
    }
    try {
      setSaving(true)
      setError(null)
      await updateWorker(worker.id, body)
      onSaved()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const input = (name, label, props = {}, extra = {}) => (
    <Field label={label} error={fieldErrors[name]} {...extra}>
      <input type="text" value={form[name]} onChange={set(name)} {...props} />
    </Field>
  )

  return (
    <FormDialog wide title="Edit employee" onClose={onClose} onSubmit={handleSubmit} submitLabel="Save changes" saving={saving} error={error}>
      <h3 className="section-title" style={{ marginBottom: 10 }}>Personal</h3>
      <div className="grid-2">
        {input('first_name', 'First name', { required: true }, { required: true })}
        {input('last_name', 'Last name')}
        {input('work_email', 'Work email', { type: 'email' }, { required: true })}
        {input('personal_email', 'Personal email', { type: 'email' })}
        {input('phone', 'Phone', { type: 'tel' })}
        {input('date_of_birth', 'Date of birth', { type: 'date' })}
        <Field label="Gender" error={fieldErrors.gender}>
          <select value={form.gender} onChange={set('gender')}>
            <option value="">Not specified</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
        </Field>
        {input('blood_group', 'Blood group', { placeholder: 'e.g. O+' })}
        <Field label="Address" full error={fieldErrors.residential_address}>
          <textarea rows={2} value={form.residential_address} onChange={set('residential_address')} />
        </Field>
      </div>

      <h3 className="section-title" style={{ margin: '8px 0 10px' }}>Emergency contact</h3>
      <div className="grid-2">
        {input('emergency_contact_name', 'Name')}
        {input('emergency_contact_relation', 'Relation')}
        {input('emergency_contact_phone', 'Phone', { type: 'tel' })}
      </div>

      <h3 className="section-title" style={{ margin: '8px 0 10px' }}>Employment</h3>
      <div className="grid-2">
        {input('designation', 'Designation', { disabled: true, value: worker.designation }, { hint: 'Change it with Change role, so it is approved and recorded.' })}
        {input('job_title', 'Job title')}
        {input('worker_code', 'Employee code', {}, { hint: 'Optional. Must be unique.' })}
        {input('attendance_code', 'Machine code', {}, { hint: 'Optional attendance machine ID. Must be unique.' })}
        <Field label="Works in" error={fieldErrors.unit_id}>
          <UnitSelect units={units} value={form.unit_id || null} emptyLabel="— Not placed yet —" onChange={(id) => setForm((prev) => ({ ...prev, unit_id: id || '' }))} />
        </Field>
        <Field label="Reports to" error={fieldErrors.manager_id}>
          <select value={form.manager_id} onChange={set('manager_id')}>
            <option value="">— No manager —</option>
            {worker.manager && !managers.some((m) => m.id === worker.manager.id) && (
              <option value={worker.manager.id}>{worker.manager.name}</option>
            )}
            {managers.map((m) => (
              <option key={m.id} value={m.id}>{workerDisplayName(m)}</option>
            ))}
          </select>
        </Field>
        <Field label="Employment type" error={fieldErrors.employment_type}>
          <select value={form.employment_type} onChange={set('employment_type')}>
            <option value="full_time">Full time</option>
            <option value="part_time">Part time</option>
            <option value="contractor">Contractor</option>
            <option value="freelancer">Freelancer</option>
            <option value="intern">Intern</option>
          </select>
        </Field>
        {input(
          'date_of_joining',
          'Date of joining',
          { type: 'date' },
          {
            required: true,
            hint: worker.joining_date_needs_check ? 'Defaulted from login activation — please confirm.' : undefined,
          },
        )}
        {input('probation_end_date', 'Probation ends', { type: 'date' })}
        {input('confirmation_date', 'Confirmed on', { type: 'date' })}
      </div>

      {(worker.joining_date_needs_check || worker.needs_completion) && (
        <div className="row-actions wrap" style={{ marginTop: 12 }}>
          {worker.joining_date_needs_check && (
            <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={confirmJoiningDate} onChange={(e) => setConfirmJoiningDate(e.target.checked)} />
              Confirm joining date is accurate
            </label>
          )}
          {worker.needs_completion && (
            <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={markComplete} onChange={(e) => setMarkComplete(e.target.checked)} />
              Mark employee record complete
            </label>
          )}
        </div>
      )}
    </FormDialog>
  )
}
