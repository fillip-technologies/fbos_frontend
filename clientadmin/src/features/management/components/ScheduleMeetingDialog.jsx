import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { initiativesApi, meetingsApi, planningApi } from '@/features/management/api.js'
import { useMeetingUsers } from '@/features/management/useMeetingUsers.js'
import {
  MEETING_KIND_LABELS,
  RELATED_TYPE_LABELS,
  combineLocalDateTime,
  repeatRuleFromPreset,
  splitIsoLocal,
  visibleRelatedTypes,
} from '@/features/management/utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useLookup } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'

function defaultScheduleState(me, defaults = {}, initialMeeting = null) {
  if (initialMeeting) {
    const start = splitIsoLocal(initialMeeting.starts_at)
    const end = splitIsoLocal(initialMeeting.ends_at)
    return {
      title: initialMeeting.title || '',
      kind: initialMeeting.kind || 'internal',
      date: start.date,
      startTime: start.time,
      endTime: end.time,
      location: initialMeeting.location || '',
      meetingLink: initialMeeting.meeting_link || '',
      chairUserId: initialMeeting.chair?.id || '',
      minuteTakerUserId: initialMeeting.minute_taker?.id || '',
      clientId: initialMeeting.client_id || '',
      relatedType: initialMeeting.related_type || '',
      relatedId: initialMeeting.related_id || '',
      purpose: initialMeeting.purpose || '',
      internalUserIds: [],
      guests: [],
      agenda: [],
      repeatPreset: 'none',
      endsOn: '',
    }
  }
  const initialParticipants = [me?.id].filter(Boolean)
  return {
    title: defaults.title || '',
    kind: defaults.kind || 'internal',
    date: defaults.date || todayIso(),
    startTime: defaults.startTime || '10:00',
    endTime: defaults.endTime || '11:00',
    location: defaults.location || '',
    meetingLink: defaults.meetingLink || '',
    chairUserId: defaults.chairUserId || me?.id || '',
    minuteTakerUserId: defaults.minuteTakerUserId || '',
    clientId: defaults.client_id || '',
    relatedType: defaults.related_type || '',
    relatedId: defaults.related_id || '',
    purpose: defaults.purpose || '',
    internalUserIds: initialParticipants,
    guests: [],
    agenda: [{ title: '', presenter_user_id: '', duration_minutes: '', standing: false }],
    repeatPreset: 'none',
    endsOn: '',
  }
}

export default function ScheduleMeetingDialog({
  orgId,
  defaults = {},
  initialMeeting = null,
  onClose,
  onSaved,
}) {
  const { user: me } = useAuth()
  const isEdit = Boolean(initialMeeting)
  const { users, error: peopleError } = useMeetingUsers(orgId)
  const [form, setForm] = useState(() => defaultScheduleState(me, defaults, initialMeeting))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const customersQ = useLookup(
    ['customers', orgId, 'options'],
    ({ signal }) => meetingsApi.clientOptions(orgId, { signal }),
    { enabled: Boolean(orgId && hasAccess(me, ACCESS.customers)) },
  )
  const projectsQ = useLookup(
    ['projects', orgId, 'options'],
    ({ signal }) => meetingsApi.projectOptions(orgId, { signal }),
    { enabled: Boolean(orgId && hasAccess(me, ACCESS.projects)) },
  )
  const goalsQ = useLookup(
    ['mgmt-goals', orgId, 'options'],
    ({ signal }) => planningApi.goals(orgId, { limit: 100 }, { signal }).then((r) => r.data || []).catch(() => []),
    { enabled: Boolean(orgId && hasAccess(me, ACCESS.goals)) },
  )
  const initiativesQ = useLookup(
    ['initiatives', orgId, 'options'],
    ({ signal }) => initiativesApi.list(orgId, { signal }).then((r) => r.data || []).catch(() => []),
    { enabled: Boolean(orgId && hasAccess(me, ACCESS.initiatives)) },
  )

  const prefilledRelatedType = initialMeeting?.related_type || defaults.related_type || ''
  const prefilledRelatedId = initialMeeting?.related_id || defaults.related_id || ''
  const relatedTypeChoices = visibleRelatedTypes(form.relatedType, prefilledRelatedType)

  const recordOptions = (() => {
    if (form.relatedType === 'revenue.client') return (customersQ.data || []).map((c) => ({ id: c.id, label: c.name }))
    if (form.relatedType === 'delivery.work_unit') return (projectsQ.data || []).map((p) => ({ id: p.id, label: p.name }))
    if (form.relatedType === 'management.goal') return (goalsQ.data || []).map((g) => ({ id: g.id, label: `${g.code} · ${g.name}` }))
    if (form.relatedType === 'management.initiative') return (initiativesQ.data || []).map((i) => ({ id: i.id, label: `${i.code} · ${i.name}` }))
    return []
  })()

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))

  const toggleInternal = (uid) => {
    setForm((prev) => {
      const exists = prev.internalUserIds.includes(uid)
      return {
        ...prev,
        internalUserIds: exists ? prev.internalUserIds.filter((id) => id !== uid) : [...prev.internalUserIds, uid],
      }
    })
  }

  const updateGuest = (idx, key, val) => {
    setForm((prev) => ({
      ...prev,
      guests: prev.guests.map((g, i) => (i === idx ? { ...g, [key]: val } : g)),
    }))
  }

  const updateAgenda = (idx, key, val) => {
    setForm((prev) => ({
      ...prev,
      agenda: prev.agenda.map((a, i) => (i === idx ? { ...a, [key]: val } : a)),
    }))
  }

  const moveAgenda = (idx, delta) => {
    setForm((prev) => {
      const next = [...prev.agenda]
      const target = idx + delta
      if (target < 0 || target >= next.length) return prev
      const [moved] = next.splice(idx, 1)
      next.splice(target, 0, moved)
      return { ...prev, agenda: next }
    })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    const startsAt = combineLocalDateTime(form.date, form.startTime)
    const endsAt = combineLocalDateTime(form.date, form.endTime)
    if (!startsAt || !endsAt || endsAt <= startsAt) {
      setError({ message: 'End time must be after start time.' })
      return
    }
    const relatedType = form.relatedType || null
    const relatedId = relatedType && form.relatedId ? form.relatedId.trim() : null
    if (relatedType && !relatedId) {
      setError({ message: 'Choose the related record or clear the related record type.' })
      return
    }

    setSaving(true)
    try {
      const base = {
        title: form.title.trim(),
        kind: form.kind,
        starts_at: startsAt,
        ends_at: endsAt,
        location: form.location.trim() || null,
        meeting_link: form.meetingLink.trim() || null,
        chair_user_id: form.chairUserId,
        minute_taker_user_id: form.minuteTakerUserId || null,
        client_id: form.clientId || (relatedType === 'revenue.client' ? relatedId : null),
        related_type: relatedType,
        related_id: relatedId,
        purpose: form.purpose.trim() || null,
      }

      if (isEdit) {
        const updated = await meetingsApi.update(orgId, initialMeeting.id, base)
        onSaved(updated)
        return
      }

      const internalIds = new Set(form.internalUserIds)
      if (form.chairUserId) internalIds.add(form.chairUserId)
      if (form.minuteTakerUserId) internalIds.add(form.minuteTakerUserId)

      const attendees = [
        ...[...internalIds].map((uid) => ({ user_id: uid })),
        ...form.guests
          .filter((g) => g.external_email.trim())
          .map((g) => ({
            external_name: g.external_name.trim() || null,
            external_email: g.external_email.trim(),
            external_company: g.external_company.trim() || null,
          })),
      ]
      const agenda = form.agenda
        .filter((a) => a.title.trim())
        .map((a) => ({
          title: a.title.trim(),
          presenter_user_id: a.presenter_user_id || null,
          duration_minutes: a.duration_minutes ? Number(a.duration_minutes) : null,
          standing: Boolean(a.standing),
        }))

      const repeat = repeatRuleFromPreset(form.repeatPreset, form.endsOn || null)
      const created = await meetingsApi.create(orgId, { ...base, attendees, agenda, repeat })
      onSaved(created)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog title={isEdit ? 'Edit meeting details' : 'Schedule meeting'} onClose={onClose} wide={true}>
      <form onSubmit={handleSubmit}>
        <ErrorBanner error={error || peopleError || customersQ.error || projectsQ.error} />

        <div className="grid-2">
          <div className="field">
            <label htmlFor="m-title">Title *</label>
            <input
              id="m-title"
              required
              value={form.title}
              onChange={(e) => setField('title', e.target.value)}
              placeholder="Weekly delivery review"
            />
            {fieldErrors.title && <div className="field-error">{fieldErrors.title}</div>}
          </div>
          <div className="field">
            <label htmlFor="m-kind">Kind *</label>
            <select id="m-kind" value={form.kind} onChange={(e) => setField('kind', e.target.value)}>
              {Object.entries(MEETING_KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="m-date">Date *</label>
            <input id="m-date" type="date" required value={form.date} onChange={(e) => setField('date', e.target.value)} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="m-start">Start *</label>
              <input id="m-start" type="time" required value={form.startTime} onChange={(e) => setField('startTime', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="m-end">End *</label>
              <input id="m-end" type="time" required value={form.endTime} onChange={(e) => setField('endTime', e.target.value)} />
            </div>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="m-loc">Location</label>
            <input
              id="m-loc"
              value={form.location}
              onChange={(e) => setField('location', e.target.value)}
              placeholder="Boardroom A or Online"
            />
          </div>
          <div className="field">
            <label htmlFor="m-link">Meeting link</label>
            <input
              id="m-link"
              type="url"
              value={form.meetingLink}
              onChange={(e) => setField('meetingLink', e.target.value)}
              placeholder="https://meet.example.com/..."
            />
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="m-chair">Chair *</label>
            <select id="m-chair" required value={form.chairUserId} onChange={(e) => setField('chairUserId', e.target.value)}>
              <option value="">Select chair</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name || u.email}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="m-taker">Minute-taker</label>
            <select id="m-taker" value={form.minuteTakerUserId} onChange={(e) => setField('minuteTakerUserId', e.target.value)}>
              <option value="">Same as chair / decide later</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name || u.email}</option>
              ))}
            </select>
          </div>
        </div>

        {(form.kind === 'client' || form.clientId) && (customersQ.data?.length > 0 || form.clientId) && (
          <div className="field">
            <label htmlFor="m-client">Customer</label>
            {customersQ.data?.length > 0 ? (
              <select id="m-client" value={form.clientId} onChange={(e) => setField('clientId', e.target.value)}>
                <option value="">None</option>
                {customersQ.data.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            ) : (
              <input id="m-client" value={form.clientId} onChange={(e) => setField('clientId', e.target.value)} placeholder="Customer ID" />
            )}
          </div>
        )}

        <div className="grid-2">
          <div className="field">
            <label htmlFor="m-rel-type">Linked record</label>
            <select
              id="m-rel-type"
              value={form.relatedType}
              onChange={(e) => {
                setField('relatedType', e.target.value)
                setField('relatedId', '')
              }}
            >
              <option value="">None</option>
              {relatedTypeChoices.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          {form.relatedType && (
            <div className="field">
              <label htmlFor="m-rel-id">Select {RELATED_TYPE_LABELS[form.relatedType]?.toLowerCase() || 'record'}</label>
              {recordOptions.length > 0 ? (
                <select id="m-rel-id" value={form.relatedId} onChange={(e) => setField('relatedId', e.target.value)}>
                  <option value="">Choose…</option>
                  {recordOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              ) : defaults.related_label && form.relatedType === prefilledRelatedType && form.relatedId === prefilledRelatedId ? (
                <input id="m-rel-id" readOnly value={defaults.related_label} />
              ) : (
                <input
                  id="m-rel-id"
                  value={form.relatedId}
                  onChange={(e) => setField('relatedId', e.target.value)}
                  placeholder="Record UUID"
                />
              )}
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="m-purpose">Purpose</label>
          <textarea
            id="m-purpose"
            rows={2}
            value={form.purpose}
            onChange={(e) => setField('purpose', e.target.value)}
            placeholder="Optional context or goal for the meeting"
          />
        </div>

        {!isEdit && (
          <>
            <div className="field">
              <span>Internal attendees</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                {users.map((u) => {
                  const picked = form.internalUserIds.includes(u.id) || form.chairUserId === u.id || form.minuteTakerUserId === u.id
                  const forced = form.chairUserId === u.id || form.minuteTakerUserId === u.id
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
                        background: picked ? 'var(--surface-2)' : 'var(--surface)',
                        fontSize: 13,
                        cursor: forced ? 'default' : 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={picked}
                        disabled={forced}
                        onChange={() => toggleInternal(u.id)}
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
                  onClick={() =>
                    setForm((p) => ({ ...p, guests: [...p.guests, { external_name: '', external_email: '', external_company: '' }] }))
                  }
                >
                  + Add guest
                </button>
              </div>
              {form.guests.map((g, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1fr auto', gap: 8, marginBottom: 8 }}>
                  <input
                    placeholder="Name"
                    value={g.external_name}
                    onChange={(e) => updateGuest(idx, 'external_name', e.target.value)}
                  />
                  <input
                    type="email"
                    required
                    placeholder="email@example.com"
                    value={g.external_email}
                    onChange={(e) => updateGuest(idx, 'external_email', e.target.value)}
                  />
                  <input
                    placeholder="Company"
                    value={g.external_company}
                    onChange={(e) => updateGuest(idx, 'external_company', e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn danger-outline small-btn"
                    onClick={() => setForm((p) => ({ ...p, guests: p.guests.filter((_, i) => i !== idx) }))}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span>Agenda items</span>
                <button
                  type="button"
                  className="btn secondary small-btn"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      agenda: [...p.agenda, { title: '', presenter_user_id: '', duration_minutes: '', standing: false }],
                    }))
                  }
                >
                  + Add item
                </button>
              </div>
              {form.agenda.map((a, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 80px auto auto', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <input
                    placeholder={`Agenda item ${idx + 1}`}
                    value={a.title}
                    onChange={(e) => updateAgenda(idx, 'title', e.target.value)}
                  />
                  <select
                    value={a.presenter_user_id}
                    onChange={(e) => updateAgenda(idx, 'presenter_user_id', e.target.value)}
                  >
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
                    value={a.duration_minutes}
                    onChange={(e) => updateAgenda(idx, 'duration_minutes', e.target.value)}
                  />
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5 }}>
                    <input type="checkbox" checked={a.standing} onChange={(e) => updateAgenda(idx, 'standing', e.target.checked)} />
                    Standing
                  </label>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" className="btn secondary small-btn" disabled={idx === 0} onClick={() => moveAgenda(idx, -1)}>↑</button>
                    <button type="button" className="btn secondary small-btn" disabled={idx === form.agenda.length - 1} onClick={() => moveAgenda(idx, 1)}>↓</button>
                    <button
                      type="button"
                      className="btn danger-outline small-btn"
                      onClick={() => setForm((p) => ({ ...p, agenda: p.agenda.filter((_, i) => i !== idx) }))}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="m-repeat">Repeat</label>
                <select id="m-repeat" value={form.repeatPreset} onChange={(e) => setField('repeatPreset', e.target.value)}>
                  <option value="none">Does not repeat</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              {form.repeatPreset !== 'none' && (
                <div className="field">
                  <label htmlFor="m-repeat-end">End date (optional)</label>
                  <input id="m-repeat-end" type="date" value={form.endsOn} onChange={(e) => setField('endsOn', e.target.value)} />
                </div>
              )}
            </div>
          </>
        )}

        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Schedule meeting'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
