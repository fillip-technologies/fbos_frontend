import { useState } from 'react'
import { Link } from 'react-router-dom'
import { handoversApi } from '@/features/delivery/api.js'
import { SUBJECT_TYPES, dueAtFromDate } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { invalidate } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// "Hand over" for a task or project: its owning team asks another team to take it on.
// `subject` is { type, id }; `fromUnit` is the current owning team ref.
export default function HandOver({
  orgId,
  subject,
  fromUnit,
  names,
  finished = false,
  embedded = false,
  onCancel,
  onSuccess,
}) {
  const { user: me } = useAuth()
  const [open, setOpen] = useState(false)
  const blank = { to_unit_id: '', reason: '', notes: '', mode: 'move', due_date: '' }
  const [form, setForm] = useState(blank)
  // Only a task can be handed over linked: the other team gets its own task, this one stays here.
  const isTask = subject.type === SUBJECT_TYPES.task
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [requested, setRequested] = useState(false)
  if (!hasAccess(me, ACCESS.manageHandovers) || !fromUnit || finished) return null

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const otherUnits = (names.units || []).filter((u) => u.id !== fromUnit.id && u.status !== 'inactive')
  const isOpen = embedded || open

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await handoversApi.request(orgId, {
        subject,
        from_unit_id: fromUnit.id,
        to_unit_id: form.to_unit_id,
        reason: form.reason.trim(),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        ...(isTask && form.mode === 'link' ? { mode: 'link', ...(form.due_date ? { due_at: dueAtFromDate(form.due_date) } : {}) } : {}),
      })
      invalidate(['handovers', orgId])
      setForm(blank)
      if (embedded) {
        onSuccess?.()
      } else {
        setRequested(true)
        setOpen(false)
      }
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (!isOpen) {
    return (
      <div className="row-actions" style={{ alignItems: 'center', marginBottom: 16 }}>
        <button className="btn secondary" onClick={() => { setRequested(false); setOpen(true) }}>Hand over to another team</button>
        {requested && (
          <span className="small">
            Handover requested. <Link to="/tasks?view=team&show=handovers">See what was passed over</Link>
          </span>
        )}
      </div>
    )
  }

  return (
    <form className={embedded ? undefined : 'panel'} onSubmit={handleSubmit}>
      {!embedded && <h2 style={{ marginTop: 0, fontSize: 17 }}>Hand over from {names.unitName(fromUnit)}</h2>}
      <ErrorBanner error={error} />
      {isTask && (
        <div className="field">
          <label>How?</label>
          <div className="rv-choice" role="radiogroup" aria-label="How to hand it over">
            <button type="button" role="radio" aria-checked={form.mode === 'move'} className={`rv-opt pass${form.mode === 'move' ? ' chosen' : ''}`} onClick={() => set('mode', 'move')}>
              <strong>Move it to them</strong>
              <small>The task becomes theirs.</small>
            </button>
            <button type="button" role="radio" aria-checked={form.mode === 'link'} className={`rv-opt pass${form.mode === 'link' ? ' chosen' : ''}`} onClick={() => set('mode', 'link')}>
              <strong>Keep it: they do their part</strong>
              <small>They get their own task, linked to this one, which waits. You check their result when they finish.</small>
            </button>
          </div>
        </div>
      )}
      <div className="grid-2">
        <div className="field">
          <label htmlFor="handover_to">To team *</label>
          <select id="handover_to" required value={form.to_unit_id} onChange={(e) => set('to_unit_id', e.target.value)}>
            <option value="">Choose a team…</option>
            {otherUnits.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="handover_reason">Reason *</label>
          <input
            id="handover_reason"
            required
            maxLength={255}
            placeholder="Why this needs another team"
            value={form.reason}
            onChange={(e) => set('reason', e.target.value)}
          />
        </div>
      </div>
      {isTask && form.mode === 'link' && (
        <div className="field" style={{ maxWidth: 260 }}>
          <label htmlFor="handover_due">Needed by <span className="muted">(optional)</span></label>
          <input id="handover_due" type="date" value={form.due_date} onChange={(e) => set('due_date', e.target.value)} />
        </div>
      )}
      <div className="field">
        <label htmlFor="handover_notes">Notes for the receiving team <span className="muted">(optional)</span></label>
        <textarea
          id="handover_notes"
          rows={2}
          placeholder="Context, links, or what they should know first"
          value={form.notes}
          onChange={(e) => set('notes', e.target.value)}
        />
      </div>
      <div className="form-actions">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Sending…' : 'Request handover'}</button>
        <button className="btn secondary" type="button" onClick={embedded ? onCancel : () => setOpen(false)} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}
