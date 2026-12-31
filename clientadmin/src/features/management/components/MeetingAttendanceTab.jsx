import { useEffect, useState } from 'react'
import { meetingsApi } from '@/features/management/api.js'
import { useMeetingUsers } from '@/features/management/useMeetingUsers.js'
import { ATTENDANCE_LABELS, personName } from '@/features/management/utils.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function MeetingAttendanceTab({ orgId, meeting, onUpdated }) {
  const { users, error: peopleError } = useMeetingUsers(orgId)
  const attendees = meeting.attendees || []

  const [marks, setMarks] = useState(() =>
    Object.fromEntries(attendees.map((a) => [a.id, a.attendance || 'invited'])),
  )
  const [savingMarks, setSavingMarks] = useState(false)
  const [editingPeople, setEditingPeople] = useState(false)
  const [internalIds, setInternalIds] = useState(() => attendees.filter((a) => a.user_id).map((a) => a.user_id))
  const [guests, setGuests] = useState(() =>
    attendees
      .filter((a) => !a.user_id)
      .map((a) => ({ external_name: a.external_name || '', external_email: a.external_email || '', external_company: a.external_company || '' })),
  )
  const [savingPeople, setSavingPeople] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    setMarks(Object.fromEntries((meeting.attendees || []).map((a) => [a.id, a.attendance || 'invited'])))
    setInternalIds((meeting.attendees || []).filter((a) => a.user_id).map((a) => a.user_id))
    setGuests(
      (meeting.attendees || [])
        .filter((a) => !a.user_id)
        .map((a) => ({ external_name: a.external_name || '', external_email: a.external_email || '', external_company: a.external_company || '' })),
    )
  }, [meeting])

  const marksChanged = attendees.some((a) => (marks[a.id] || 'invited') !== (a.attendance || 'invited'))
  useHoldLive(editingPeople || marksChanged)

  async function saveAttendance(e) {
    e.preventDefault()
    setError(null)
    setSavingMarks(true)
    try {
      const payload = attendees
        .map((a) => ({ attendee_id: a.id, attendance: marks[a.id] || a.attendance }))
        .filter((x) => x.attendance !== 'invited')
      const updated = await meetingsApi.setAttendance(orgId, meeting.id, payload)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSavingMarks(false)
    }
  }

  function markAllPresent() {
    setMarks((prev) => {
      const next = { ...prev }
      for (const a of attendees) {
        if ((next[a.id] || 'invited') === 'invited') next[a.id] = 'present'
      }
      return next
    })
  }

  async function saveRoster(e) {
    e.preventDefault()
    setError(null)
    setSavingPeople(true)
    try {
      const allInternal = new Set(internalIds)
      if (meeting.chair?.id) allInternal.add(meeting.chair.id)
      if (meeting.minute_taker?.id) allInternal.add(meeting.minute_taker.id)
      const list = [
        ...[...allInternal].map((uid) => ({ user_id: uid })),
        ...guests
          .filter((g) => g.external_email.trim())
          .map((g) => ({
            external_name: g.external_name.trim() || null,
            external_email: g.external_email.trim(),
            external_company: g.external_company.trim() || null,
          })),
      ]
      const updated = await meetingsApi.setAttendees(orgId, meeting.id, list)
      setEditingPeople(false)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSavingPeople(false)
    }
  }

  return (
    <div className="panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Attendees &amp; attendance</h3>
        <div className="row-actions" style={{ margin: 0 }}>
          {meeting.can_take_minutes && (
            <button type="button" className="btn secondary small-btn" onClick={markAllPresent}>
              Mark remaining Present
            </button>
          )}
          {meeting.can_edit && !editingPeople && (
            <button type="button" className="btn secondary small-btn" onClick={() => setEditingPeople(true)}>
              Edit invitees
            </button>
          )}
        </div>
      </div>

      {!meeting.can_take_minutes && meeting.status === 'scheduled' && (
        <div className="alert info" style={{ marginBottom: 12 }}>
          Attendance can be recorded by the minute-taker or chair once the meeting start time arrives.
        </div>
      )}

      <ErrorBanner error={error || peopleError} />

      {editingPeople ? (
        <form onSubmit={saveRoster} style={{ marginBottom: 16 }}>
          <div className="field">
            <span>Internal attendees</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
              {users.map((u) => {
                const forced = meeting.chair?.id === u.id || meeting.minute_taker?.id === u.id
                const checked = forced || internalIds.includes(u.id)
                return (
                  <label
                    key={u.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 'var(--r-sm)',
                      border: '1px solid var(--border)',
                      fontSize: 13,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={forced}
                      onChange={() =>
                        setInternalIds((prev) =>
                          prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id],
                        )
                      }
                    />
                    {u.name || u.email}
                  </label>
                )
              })}
            </div>
          </div>

          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span>External guests</span>
              <button
                type="button"
                className="btn secondary small-btn"
                onClick={() => setGuests((p) => [...p, { external_name: '', external_email: '', external_company: '' }])}
              >
                + Add guest
              </button>
            </div>
            {guests.map((g, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1fr auto', gap: 8, marginBottom: 8 }}>
                <input
                  placeholder="Name"
                  value={g.external_name}
                  onChange={(e) => setGuests((p) => p.map((x, i) => (i === idx ? { ...x, external_name: e.target.value } : x)))}
                />
                <input
                  type="email"
                  required
                  placeholder="email@example.com"
                  value={g.external_email}
                  onChange={(e) => setGuests((p) => p.map((x, i) => (i === idx ? { ...x, external_email: e.target.value } : x)))}
                />
                <input
                  placeholder="Company"
                  value={g.external_company}
                  onChange={(e) => setGuests((p) => p.map((x, i) => (i === idx ? { ...x, external_company: e.target.value } : x)))}
                />
                <button
                  type="button"
                  className="btn danger-outline small-btn"
                  onClick={() => setGuests((p) => p.filter((_, i) => i !== idx))}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <div className="row-actions">
            <button type="button" className="btn secondary" onClick={() => setEditingPeople(false)}>Cancel</button>
            <button type="submit" className="btn" disabled={savingPeople} aria-busy={savingPeople}>
              {savingPeople ? 'Saving…' : 'Save invitees'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={saveAttendance}>
          <table>
            <thead>
              <tr>
                <th>Attendee</th>
                <th>Role</th>
                <th>Email / Company</th>
                <th>Attendance</th>
              </tr>
            </thead>
            <tbody>
              {attendees.map((att) => {
                const name = att.user_id
                  ? personName(att.user)
                  : att.external_name || att.external_email || 'Guest'
                const val = marks[att.id] || att.attendance
                return (
                  <tr key={att.id}>
                    <td><strong>{name}</strong></td>
                    <td>{att.role.replace('_', '-')}</td>
                    <td className="muted small">
                      {att.user_id ? 'Internal' : [att.external_email, att.external_company].filter(Boolean).join(' · ') || 'Guest'}
                    </td>
                    <td>
                      {meeting.can_take_minutes ? (
                        <select
                          aria-label={`Attendance for ${name}`}
                          value={val}
                          onChange={(e) => setMarks((prev) => ({ ...prev, [att.id]: e.target.value }))}
                        >
                          <option value="invited">Invited</option>
                          <option value="present">Present</option>
                          <option value="absent">Absent</option>
                          <option value="apologies">Apologies</option>
                        </select>
                      ) : (
                        <StatusBadge status={att.attendance} label={ATTENDANCE_LABELS[att.attendance] || att.attendance} />
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {meeting.can_take_minutes && (
            <div className="row-actions" style={{ marginTop: 14 }}>
              <button
                type="submit"
                className="btn"
                disabled={savingMarks || !attendees.some((a) => (marks[a.id] || a.attendance) !== 'invited')}
                aria-busy={savingMarks}
              >
                {savingMarks ? 'Saving…' : 'Save attendance'}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  )
}
