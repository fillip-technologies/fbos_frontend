import { useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { createAppraisalCycle, updateAppraisalCycle } from '../../api.js'
import { cycleBody, cycleProblem, cycleToForm } from '../../appraisals.js'

const DUES = [
  ['self_due', 'Self review due'],
  ['manager_due', 'Manager review due'],
  ['review_due', 'Head of unit review due'],
  ['final_due', 'HR review due'],
]

// A new cycle, or changes to one. A draft changes anything; once open only its name and due dates.
export default function CycleDialog({ cycle, units = [], onClose, onSaved }) {
  const [form, setForm] = useState(() => cycleToForm(cycle))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [problem, setProblem] = useState(null)
  const open = cycle?.status === 'open'
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const toggleUnit = (id) => setForm((f) => ({ ...f, unit_ids: f.unit_ids.includes(id) ? f.unit_ids.filter((u) => u !== id) : [...f.unit_ids, id] }))
  const fieldError = (name) => getFieldErrors(error)?.[name]

  const submit = async (e) => {
    e.preventDefault()
    const found = cycleProblem(form)
    setProblem(found)
    if (found) return
    const body = cycleBody(form, cycle)
    if (cycle && !Object.keys(body).length) return onClose()
    setSaving(true)
    setError(null)
    try {
      onSaved(cycle ? await updateAppraisalCycle(cycle.id, body) : await createAppraisalCycle(body))
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog title={cycle ? `Change ${cycle.name}` : 'New appraisal cycle'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        {problem && <div className="field-error" role="alert" style={{ marginBottom: 12 }}>{problem}</div>}
        <div className="field">
          <label htmlFor="cycle-name">Name</label>
          <input id="cycle-name" value={form.name} onChange={set('name')} maxLength={255} required placeholder="e.g. FY26 annual review" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          <div className="field">
            <label htmlFor="cycle-start">Work reviewed from</label>
            <input id="cycle-start" type="date" value={form.period_start} onChange={set('period_start')} disabled={open} required />
          </div>
          <div className="field">
            <label htmlFor="cycle-end">to</label>
            <input id="cycle-end" type="date" value={form.period_end} onChange={set('period_end')} disabled={open} required />
            {fieldError('period_end') && <div className="field-error">{fieldError('period_end')}</div>}
          </div>
          <div className="field">
            <label htmlFor="cycle-weight">Duties&rsquo; share of the score (%)</label>
            <input id="cycle-weight" type="number" min="0" max="100" step="1" value={form.duties_weight_pct} onChange={set('duties_weight_pct')} disabled={open} />
            <div className="hint">KPI targets get the rest. A part with nothing in it gives its share to the other.</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
          {DUES.map(([key, label]) => (
            <div className="field" key={key}>
              <label htmlFor={`cycle-${key}`}>{label}</label>
              <input id={`cycle-${key}`} type="date" value={form[key]} onChange={set(key)} />
              {fieldError(key) && <div className="field-error">{fieldError(key)}</div>}
            </div>
          ))}
        </div>
        <fieldset className="field" disabled={open} style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>Who is in it</legend>
          <div className="hint" style={{ marginBottom: 8 }}>
            {form.unit_ids.length ? 'Active people whose home unit is ticked.' : 'Nothing ticked: every active person in the company.'}
            {open && ' An open cycle keeps the people it was opened with.'}
          </div>
          {units.length ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
              {units.map((unit) => (
                <label key={unit.id} className="small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={form.unit_ids.includes(unit.id)} onChange={() => toggleUnit(unit.id)} />
                  {unit.name}
                </label>
              ))}
            </div>
          ) : (
            <div className="muted small">You can&rsquo;t see the company&rsquo;s units, so this cycle covers everyone.</div>
          )}
        </fieldset>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : cycle ? 'Save changes' : 'Add cycle'}</button>
        </div>
      </form>
    </Dialog>
  )
}
