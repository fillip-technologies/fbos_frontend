import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { committeesApi, meetingsApi } from '@/features/management/api.js'
import ScheduleMeetingDialog from '@/features/management/components/ScheduleMeetingDialog.jsx'
import {
  COMMITTEE_KIND_LABELS,
  COMMITTEE_ROLE_LABELS,
  COMMITTEE_STATUS_LABELS,
  MEETING_KIND_LABELS,
  MEETING_STATUS_LABELS,
  personName,
} from '@/features/management/utils.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'
import { todayIso } from '@/shared/utils/dates.js'

const meetingKindForCommittee = (kind) => {
  if (kind === 'board') return 'board'
  if (kind === 'audit') return 'review'
  return 'internal'
}

export default function CommitteeDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageCommittees)
  const canMeetings = hasAccess(user, ACCESS.meetings)
  const canScheduleMeeting = hasAccess(user, ACCESS.meetingsWrite)
  const [includePast, setIncludePast] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [memberDialog, setMemberDialog] = useState(null) // null | { mode: 'add' } | { mode: 'edit', member }
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const committeeQ = useQuery(
    ['committee', orgId, id, includePast],
    ({ signal }) => committeesApi.get(orgId, id, { includePast, signal }),
    { enabled: Boolean(orgId && id), keepPrevious: true },
  )
  const committee = committeeQ.data

  const meetingsQ = useQuery(
    ['meetings', orgId, 'committee', id],
    ({ signal }) => meetingsApi.list(orgId, { related_type: 'management.committee', related_id: id, limit: 25 }, { signal }),
    { enabled: Boolean(orgId && id && canMeetings) },
  )

  const reload = () => {
    committeeQ.reload()
    invalidate(['committees', orgId])
  }

  if (committeeQ.loading && !committee) return <DetailSkeleton />
  if (!committee) {
    return (
      <div>
        <ErrorBanner error={committeeQ.error} onRetry={committeeQ.reload} />
        <Link className="btn secondary" to="/committees">← Committees</Link>
      </div>
    )
  }

  const dissolved = committee.status === 'dissolved'
  const members = committee.members ?? []
  const meetings = meetingsQ.data?.data ?? []

  async function toggleStatus() {
    setError(null)
    setBusy(true)
    try {
      await committeesApi.update(orgId, committee.id, {
        version: committee.version,
        status: dissolved ? 'active' : 'dissolved',
      })
      reload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function removeMember(member) {
    if (!window.confirm(`Remove ${personName(member.user)} from ${committee.name}?`)) return
    setError(null)
    setBusy(true)
    try {
      await committeesApi.removeMember(orgId, member.id)
      reload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  // Only people serving today: the list may hold past members ("Show past members") and ones not started yet.
  const today = todayIso()
  const currentMemberIds = members
    .filter((m) => m.from_date <= today && (!m.to_date || m.to_date >= today))
    .map((m) => m.user_id)
  const scheduleDefaults = {
    title: `${committee.name} meeting`,
    kind: meetingKindForCommittee(committee.kind),
    related_type: 'management.committee',
    related_id: committee.id,
    related_label: committee.name,
    chairUserId: committee.chair?.id || user?.id || '',
    minuteTakerUserId: committee.secretary?.id || '',
    internalUserIds: currentMemberIds,
  }

  return (
    <div>
      <p className="small"><Link to="/committees">← Committees</Link></p>
      <div className="page-head">
        <div>
          <h1>
            {committee.name}{' '}
            <StatusBadge
              status={dissolved ? 'cancelled' : 'active'}
              label={COMMITTEE_STATUS_LABELS[committee.status] || committee.status}
            />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className="mono">{committee.code}</span>
            {' · '}
            {COMMITTEE_KIND_LABELS[committee.kind] || committee.kind} committee
            {committee.meeting_frequency ? ` · Meets ${committee.meeting_frequency}` : ''}
          </p>
        </div>
        <div className="row-actions">
          {canScheduleMeeting && !dissolved && (
            <button type="button" className="btn" onClick={() => setScheduleOpen(true)}>
              Schedule meeting
            </button>
          )}
          {canManage && !dissolved && (
            <button type="button" className="btn secondary" onClick={() => setEditOpen(true)}>
              Edit details
            </button>
          )}
          {canManage && (
            <button type="button" className="btn secondary" disabled={busy} onClick={toggleStatus}>
              {dissolved ? 'Reactivate' : 'Dissolve'}
            </button>
          )}
        </div>
      </div>

      <ErrorBanner error={error} />

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="details-grid">
          <div>
            <div className="detail-label">Chair</div>
            <div className="detail-value">{committee.chair ? personName(committee.chair) : <span className="muted">—</span>}</div>
          </div>
          <div>
            <div className="detail-label">Secretary</div>
            <div className="detail-value">{committee.secretary ? personName(committee.secretary) : <span className="muted">—</span>}</div>
          </div>
          <div>
            <div className="detail-label">Members</div>
            <div className="detail-value">{committee.member_count} active</div>
          </div>
          <div>
            <div className="detail-label">Frequency</div>
            <div className="detail-value">{committee.meeting_frequency || <span className="muted">—</span>}</div>
          </div>
          {committee.mandate && (
            <div style={{ gridColumn: '1 / -1' }}>
              <div className="detail-label">Mandate</div>
              <div className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>{committee.mandate}</div>
            </div>
          )}
        </div>
      </div>

      <div className="section-head">
        <h2>Members</h2>
        <div className="row-actions" style={{ gap: 12 }}>
          <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={includePast} onChange={(e) => setIncludePast(e.target.checked)} />
            Show past members
          </label>
          {canManage && !dissolved && (
            <button type="button" className="btn secondary small-btn" onClick={() => setMemberDialog({ mode: 'add' })}>
              + Add member
            </button>
          )}
        </div>
      </div>
      <div className="panel" style={{ padding: 0, overflowX: 'auto', marginBottom: 24 }}>
        <table>
          <thead>
            <tr>
              <th>Person</th>
              <th>Role</th>
              <th>From</th>
              <th>To</th>
              {canManage && !dissolved && <th />}
            </tr>
          </thead>
          <tbody>
            {members.length === 0 ? (
              <tr>
                <td colSpan={canManage && !dissolved ? 5 : 4} className="center-note">No members recorded yet.</td>
              </tr>
            ) : (
              members.map((m) => (
                <tr key={m.id}>
                  <td style={{ fontWeight: 600 }}>{personName(m.user)}</td>
                  <td>{COMMITTEE_ROLE_LABELS[m.role] || m.role}</td>
                  <td>{formatDate(m.from_date)}</td>
                  <td>{m.to_date ? formatDate(m.to_date) : <span className="muted">Ongoing</span>}</td>
                  {canManage && !dissolved && (
                    <td>
                      <div className="row-actions" style={{ gap: 6 }}>
                        <button type="button" className="btn secondary small-btn" onClick={() => setMemberDialog({ mode: 'edit', member: m })}>
                          Edit
                        </button>
                        <button type="button" className="btn secondary small-btn" onClick={() => removeMember(m)}>
                          Remove
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {canMeetings && (
        <>
          <div className="section-head">
            <h2>Meetings</h2>
          </div>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Meeting</th>
                  <th>Kind</th>
                  <th>When</th>
                  <th>Chair</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {meetingsQ.loading ? (
                  <TableSkeleton cols={5} rows={3} />
                ) : meetings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="center-note">No meetings scheduled for this committee yet.</td>
                  </tr>
                ) : (
                  meetings.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <Link to={`/meetings/${m.id}`} style={{ fontWeight: 600 }}>{m.title}</Link>
                        <div className="muted small mono">{m.code}</div>
                      </td>
                      <td>{MEETING_KIND_LABELS[m.kind] || m.kind}</td>
                      <td>{formatDateTime(m.starts_at)}</td>
                      <td>{personName(m.chair)}</td>
                      <td><StatusBadge status={m.status} label={MEETING_STATUS_LABELS[m.status] || m.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {editOpen && (
        <EditCommitteeDialog
          orgId={orgId}
          committee={committee}
          onClose={() => setEditOpen(false)}
          onSaved={() => { setEditOpen(false); reload() }}
        />
      )}

      {memberDialog && (
        <MemberDialog
          orgId={orgId}
          user={user}
          committeeId={committee.id}
          member={memberDialog.member}
          onClose={() => setMemberDialog(null)}
          onSaved={() => { setMemberDialog(null); reload() }}
        />
      )}

      {scheduleOpen && (
        <ScheduleMeetingDialog
          orgId={orgId}
          defaults={scheduleDefaults}
          onClose={() => setScheduleOpen(false)}
          onSaved={(created) => {
            setScheduleOpen(false)
            invalidate(['meetings', orgId])
            navigate(`/meetings/${created.id}`)
          }}
        />
      )}
    </div>
  )
}

function EditCommitteeDialog({ orgId, committee, onClose, onSaved }) {
  const [name, setName] = useState(committee.name)
  const [kind, setKind] = useState(committee.kind)
  const [frequency, setFrequency] = useState(committee.meeting_frequency || '')
  const [mandate, setMandate] = useState(committee.mandate || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await committeesApi.update(orgId, committee.id, {
        version: committee.version,
        name: name.trim(),
        kind,
        meeting_frequency: frequency.trim() || null,
        mandate: mandate.trim() || null,
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Edit ${committee.name}`} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field">
          <label htmlFor="ec-name">Name *</label>
          <input id="ec-name" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="ec-kind">Kind</label>
            <select id="ec-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(COMMITTEE_KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ec-freq">Meeting frequency</label>
            <input id="ec-freq" value={frequency} onChange={(e) => setFrequency(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="ec-mandate">Mandate</label>
          <textarea id="ec-mandate" rows={3} value={mandate} onChange={(e) => setMandate(e.target.value)} />
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function MemberDialog({ orgId, user, committeeId, member = null, onClose, onSaved }) {
  const editing = Boolean(member)
  const [userId, setUserId] = useState(member?.user_id || '')
  const [role, setRole] = useState(member?.role || 'member')
  const [fromDate, setFromDate] = useState(member?.from_date || '')
  const [toDate, setToDate] = useState(member?.to_date || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const peopleQ = useLookup(
    ['users', orgId, 'structure'],
    ({ signal }) => orgUnitsApi.listPeople(orgId, { signal }),
    { enabled: Boolean(!editing && orgId && hasAccess(user, ACCESS.users)) },
  )
  const people = [...(peopleQ.data ?? [])].sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''))

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (editing) {
        await committeesApi.updateMember(orgId, member.id, {
          role,
          ...(fromDate && fromDate !== member.from_date ? { from_date: fromDate } : {}),
          to_date: toDate || null,
        })
      } else {
        await committeesApi.addMember(orgId, committeeId, {
          user_id: userId,
          role,
          ...(fromDate ? { from_date: fromDate } : {}),
          ...(toDate ? { to_date: toDate } : {}),
        })
      }
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={editing ? `Edit member: ${personName(member.user)}` : 'Add committee member'} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        {!editing && (
          <div className="field">
            <label htmlFor="mb-user">Person *</label>
            <select id="mb-user" value={userId} onChange={(e) => setUserId(e.target.value)} required>
              <option value="">Select a person…</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.name || p.email}</option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="mb-role">Role</label>
          <select id="mb-role" value={role} onChange={(e) => setRole(e.target.value)}>
            {Object.entries(COMMITTEE_ROLE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="mb-from">From</label>
            <input id="mb-from" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mb-to">To (optional)</label>
            <input id="mb-to" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : editing ? 'Save' : 'Add member'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
