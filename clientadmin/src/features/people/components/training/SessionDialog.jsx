import { useState } from 'react'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { createTrainingSession, updateTrainingSession } from '../../api.js'
import { buildSessionPayload } from '../../training.js'

function toLocalDateTimeInput(iso) {
  if (!iso) return ''
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

export default function SessionDialog({
  courses = [],
  activeUnits = [],
  users = [],
  session = null,
  initialCourseId = '',
  initialUnitIds = [],
  onClose,
  onSaved,
}) {
  const activeCourses = courses.filter((c) => c.status === 'active' || c.id === session?.course_id)
  const [form, setForm] = useState({
    course_id: session?.course_id || initialCourseId || '',
    title: session?.title || '',
    starts_at: toLocalDateTimeInput(session?.starts_at),
    ends_at: toLocalDateTimeInput(session?.ends_at),
    location: session?.location || '',
    trainer_user_id: session?.trainer_user_id || '',
    trainer_name: session?.trainer_name || '',
    capacity: session?.capacity ?? '',
    unit_ids: session?.unit_ids || initialUnitIds || [],
    status: session?.status || 'open',
    notes: session?.notes || '',
  })
  const [problem, setProblem] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const toggleUnit = (uid) => {
    setForm((f) => ({
      ...f,
      unit_ids: f.unit_ids.includes(uid) ? f.unit_ids.filter((u) => u !== uid) : [...f.unit_ids, uid],
    }))
  }

  const submit = async (e) => {
    e.preventDefault()
    const { body, problem: found } = buildSessionPayload(form)
    setProblem(found || '')
    if (found) return
    setBusy(true)
    setError(null)
    try {
      const saved = session
        ? await updateTrainingSession(session.id, {
            title: body.title,
            starts_at: body.starts_at,
            ends_at: body.ends_at,
            location: body.location,
            trainer_user_id: body.trainer_user_id,
            trainer_name: body.trainer_name,
            capacity: body.capacity,
            unit_ids: body.unit_ids,
            status: form.status,
            notes: body.notes,
          })
        : await createTrainingSession(body)
      onSaved(saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={session ? 'Edit training session' : 'Schedule training session'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="tr-callout">
          Training sessions do not create availability exceptions or mark daily attendance.
        </div>
        <ErrorBanner error={error} />

        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="sess-course">Course</label>
            <SearchableSelect
              id="sess-course"
              disabled={Boolean(session)}
              value={form.course_id}
              onChange={(e) => setForm((f) => ({ ...f, course_id: e.target.value }))}
              placeholder="Choose an active course"
              options={activeCourses.map((c) => ({ value: c.id, label: `${c.code} · ${c.title}` }))}
            />
          </div>
          <div className="field">
            <label htmlFor="sess-title">Session title (optional)</label>
            <input
              id="sess-title"
              value={form.title}
              maxLength={255}
              placeholder="Defaults to course title"
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="sess-starts">Starts at</label>
            <input
              id="sess-starts"
              type="datetime-local"
              value={form.starts_at}
              onChange={(e) => setForm((f) => ({ ...f, starts_at: e.target.value }))}
            />
          </div>
          <div className="field">
            <label htmlFor="sess-ends">Ends at</label>
            <input
              id="sess-ends"
              type="datetime-local"
              value={form.ends_at}
              onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value }))}
            />
          </div>
          <div className="field">
            <label htmlFor="sess-cap">Capacity (optional)</label>
            <input
              id="sess-cap"
              type="number"
              min="1"
              step="1"
              placeholder="Unlimited"
              value={form.capacity}
              onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="sess-loc">Location or meeting link</label>
            <input id="sess-loc" value={form.location} maxLength={255} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} />
          </div>
          <div className="field">
            <label htmlFor="sess-trainer-user">Internal trainer (optional)</label>
            <SearchableSelect
              id="sess-trainer-user"
              value={form.trainer_user_id}
              onChange={(e) => setForm((f) => ({ ...f, trainer_user_id: e.target.value }))}
              placeholder="Select user…"
              options={[
                { value: '', label: '— External / none —' },
                ...users.map((u) => ({ value: u.id, label: u.full_name || u.email || u.id })),
              ]}
            />
          </div>
          <div className="field">
            <label htmlFor="sess-trainer-name">External trainer name</label>
            <input
              id="sess-trainer-name"
              value={form.trainer_name}
              maxLength={200}
              onChange={(e) => setForm((f) => ({ ...f, trainer_name: e.target.value }))}
            />
          </div>
        </div>

        {!session && (
          <div className="field">
            <label htmlFor="sess-status">Initial state</label>
            <select id="sess-status" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
              <option value="open">Open for registration</option>
              <option value="planned">Planned (hidden from self-enrol until opened)</option>
            </select>
          </div>
        )}

        {activeUnits.length > 0 && (
          <div className="field">
            <label>Units invited (leave empty for whole company)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 110, overflowY: 'auto', padding: 8, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
              {activeUnits.map((u) => (
                <label key={u.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer', fontSize: 13 }}>
                  <input type="checkbox" checked={form.unit_ids.includes(u.id)} onChange={() => toggleUnit(u.id)} />
                  <span>{u.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="field">
          <label htmlFor="sess-notes">Notes (optional)</label>
          <textarea id="sess-notes" rows={2} maxLength={4000} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
        </div>

        {problem && <div className="field-error" role="alert" style={{ marginBottom: 8 }}>{problem}</div>}
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
            {session ? 'Save session' : 'Create session'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
