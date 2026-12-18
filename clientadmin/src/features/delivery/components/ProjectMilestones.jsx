import { useState } from 'react'
import { projectsApi } from '@/features/delivery/api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { nextSequenceCode } from '@/shared/utils/codes.js'

// A milestone's sign-off steps and the form to add one; the Work tab's plan shows them on each milestone.
export const SUBMITTABLE = ['pending', 'in_progress', 'rejected']

export function DecisionForm({ acting, busy, onCancel, onSubmit }) {
  const accepting = acting.kind === 'accept'
  const [acceptedBy, setAcceptedBy] = useState('')
  const [acceptedOn, setAcceptedOn] = useState(todayIso())
  const [reason, setReason] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    onSubmit(accepting ? { accepted_by_name: acceptedBy.trim(), accepted_on: acceptedOn } : { reason: reason.trim() })
  }

  return (
    <form className="panel" onSubmit={handleSubmit}>
      <h2 style={{ marginTop: 0, fontSize: 17 }}>
        {accepting ? 'Accept' : 'Reject'} “{acting.milestone.name}”
      </h2>
      {accepting ? (
        <div className="grid-2">
          <div className="field">
            <label htmlFor="accepted_by">Accepted by *</label>
            <input id="accepted_by" required placeholder="Who signed it off" value={acceptedBy} onChange={(e) => setAcceptedBy(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="accepted_on">On *</label>
            <input id="accepted_on" type="date" required max={todayIso()} value={acceptedOn} onChange={(e) => setAcceptedOn(e.target.value)} />
          </div>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="reject_reason">What needs fixing *</label>
          <input id="reject_reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      )}
      <div className="row-actions">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{accepting ? 'Accept' : 'Reject'}</button>
        <button className="btn secondary" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

// code null = use the next free number (M1, M2, ...), shown in the box and editable.
const NEW_MILESTONE = { code: null, name: '', planned_date: '', is_billing_milestone: false, requires_client_acceptance: false }

export function AddMilestone({ orgId, project, takenCodes = [], onAdded }) {
  const [form, setForm] = useState(NEW_MILESTONE)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const code = form.code ?? nextSequenceCode('M', takenCodes)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      onAdded(await projectsApi.addMilestone(orgId, project.id, { ...form, code: code.trim(), name: form.name.trim() }))
      invalidate(['project', orgId, project.id, 'summary'])
      setForm(NEW_MILESTONE)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="panel" onSubmit={handleSubmit}>
      <h2 style={{ marginTop: 0, fontSize: 17 }}>Add a milestone</h2>
      {project.ongoing && (
        <p className="muted small" style={{ marginTop: 0 }}>
          Optional on a recurring project — use this only for a one-time dated deliverable (e.g. Onboarding) or fixed billing gate.
        </p>
      )}
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <div className="grid-3">
        <div className="field">
          <label htmlFor="ms_code">Code *</label>
          <input id="ms_code" required maxLength={100} placeholder="M1" value={code} onChange={(e) => set('code', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ms_name">Name *</label>
          <input id="ms_name" required maxLength={255} value={form.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ms_date">Planned for *</label>
          <input id="ms_date" type="date" required value={form.planned_date} onChange={(e) => set('planned_date', e.target.value)} />
        </div>
      </div>
      <div className="row-actions" style={{ gap: 18, marginBottom: 12 }}>
        <label className="inline-check">
          <input type="checkbox" checked={form.is_billing_milestone} onChange={(e) => set('is_billing_milestone', e.target.checked)} />
          Invoice the customer when it's done
        </label>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={form.requires_client_acceptance}
            onChange={(e) => set('requires_client_acceptance', e.target.checked)}
          />
          The customer signs it off
        </label>
      </div>
      <button className="btn" type="submit" disabled={busy} aria-busy={busy}>Add milestone</button>
    </form>
  )
}
