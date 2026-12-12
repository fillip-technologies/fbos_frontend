import { useState } from 'react'
import { Link } from 'react-router-dom'
import { meetingsApi } from '@/features/management/api.js'
import { useMeetingUsers } from '@/features/management/useMeetingUsers.js'
import { ACTION_STATUS_LABELS, personName } from '@/features/management/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

function agendaRows(meeting) {
  return (meeting.agenda || []).map((item) => ({
    id: item.id,
    title: item.title || '',
    presenter_user_id: item.presenter_user_id || '',
    duration_minutes: item.duration_minutes ? String(item.duration_minutes) : '',
    standing: Boolean(item.standing),
    proceedings: item.proceedings,
  }))
}

export default function MeetingAgendaTab({ orgId, meeting, onUpdated }) {
  const { users, error: peopleError } = useMeetingUsers(orgId)
  const [editing, setEditing] = useState(false)
  const [rows, setRows] = useState(() => agendaRows(meeting))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const mattersQ = useQuery(
    ['meeting-matters-arising', orgId, meeting.id],
    ({ signal }) => meetingsApi.mattersArising(orgId, meeting.id, { limit: 50 }, { signal }),
    { enabled: Boolean(orgId && meeting.series_id) },
  )
  const matters = mattersQ.data?.data ?? []

  const startEdit = () => {
    setRows(agendaRows(meeting))
    setError(null)
    setEditing(true)
  }

  const updateRow = (idx, key, val) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)))
  }

  const moveRow = (idx, delta) => {
    setRows((prev) => {
      const next = [...prev]
      const target = idx + delta
      if (target < 0 || target >= next.length) return prev
      const [moved] = next.splice(idx, 1)
      next.splice(target, 0, moved)
      return next
    })
  }

  async function saveAgenda(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = rows
        .filter((r) => r.title.trim())
        .map((r) => ({
          ...(r.id ? { id: r.id } : {}),
          title: r.title.trim(),
          presenter_user_id: r.presenter_user_id || null,
          duration_minutes: r.duration_minutes ? Number(r.duration_minutes) : null,
          standing: Boolean(r.standing),
        }))
      const updated = await meetingsApi.setAgenda(orgId, meeting.id, payload)
      setEditing(false)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      {meeting.series_id && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Matters arising</h3>
          <ErrorBanner error={mattersQ.error} onRetry={mattersQ.reload} />
          {matters.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              No open action items carried from earlier meetings in this series.
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Action</th>
                  <th>From meeting</th>
                  <th>Owner</th>
                  <th>Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {matters.map((item) => (
                  <tr key={item.id}>
                    <td>{item.description}</td>
                    <td>
                      <Link to={`/meetings/${item.meeting_id}`}>{item.meeting_code}</Link>
                    </td>
                    <td>{item.owner_name || personName(item.owner)}</td>
                    <td>{formatDate(item.due_on)}</td>
                    <td>
                      <StatusBadge status={item.status} label={ACTION_STATUS_LABELS[item.status] || item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Agenda</h3>
          {meeting.can_edit && !editing && (
            <button type="button" className="btn secondary small-btn" onClick={startEdit}>Edit agenda</button>
          )}
        </div>
        <ErrorBanner error={error || peopleError} />

        {editing ? (
          <form onSubmit={saveAgenda}>
            {rows.map((r, idx) => (
              <div
                key={r.id || `new-${idx}`}
                style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 80px auto auto', gap: 8, alignItems: 'center', marginBottom: 8 }}
              >
                <input
                  required
                  placeholder={`Item ${idx + 1}`}
                  value={r.title}
                  onChange={(e) => updateRow(idx, 'title', e.target.value)}
                />
                <select value={r.presenter_user_id} onChange={(e) => updateRow(idx, 'presenter_user_id', e.target.value)}>
                  <option value="">Presenter…</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.name || u.email}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  max="480"
                  placeholder="Min"
                  value={r.duration_minutes}
                  onChange={(e) => updateRow(idx, 'duration_minutes', e.target.value)}
                />
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5 }}>
                  <input type="checkbox" checked={r.standing} onChange={(e) => updateRow(idx, 'standing', e.target.checked)} />
                  Standing
                </label>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="btn secondary small-btn" disabled={idx === 0} onClick={() => moveRow(idx, -1)}>↑</button>
                  <button type="button" className="btn secondary small-btn" disabled={idx === rows.length - 1} onClick={() => moveRow(idx, 1)}>↓</button>
                  <button
                    type="button"
                    className="btn danger-outline small-btn"
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn secondary small-btn"
                onClick={() => setRows((p) => [...p, { id: null, title: '', presenter_user_id: '', duration_minutes: '', standing: false }])}
              >
                + Add item
              </button>
              <button type="button" className="btn secondary" onClick={() => setEditing(false)}>Cancel</button>
              <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
                {saving ? 'Saving…' : 'Save agenda'}
              </button>
            </div>
          </form>
        ) : (meeting.agenda || []).length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No agenda items yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Topic</th>
                <th>Presenter</th>
                <th>Duration</th>
                <th>Series</th>
              </tr>
            </thead>
            <tbody>
              {meeting.agenda.map((item) => (
                <tr key={item.id}>
                  <td>{item.position}</td>
                  <td><strong>{item.title}</strong></td>
                  <td>{item.presenter ? personName(item.presenter) : <span className="muted">—</span>}</td>
                  <td>{item.duration_minutes ? `${item.duration_minutes} min` : <span className="muted">—</span>}</td>
                  <td>{item.standing ? <StatusBadge status="active" label="Standing" /> : <span className="muted small">One-off</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
