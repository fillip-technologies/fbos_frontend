import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { customersApi } from '@/features/customers/api.js'
import { stakeholdersApi } from '@/features/delivery/api.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const LEVEL_LABELS = { high: 'High', medium: 'Medium', low: 'Low' }
const CADENCE_LABELS = {
  weekly: 'Weekly',
  fortnightly: 'Fortnightly',
  monthly: 'Monthly',
  milestones: 'At milestones',
  as_needed: 'As needed',
}

const levelTone = (level) => (level === 'high' ? 'red' : level === 'medium' ? 'amber' : 'none')

export default function ProjectStakeholders({ orgId, project }) {
  const { user: me } = useAuth()
  const canWrite = hasAccess(me, ACCESS.manageProjects)
  const [dialog, setDialog] = useState(null) // null | { mode: 'add' } | { mode: 'edit', item }
  const [actionError, setActionError] = useState(null)

  const query = useQuery(
    ['project', orgId, project.id, 'stakeholders'],
    ({ signal }) => stakeholdersApi.list(orgId, project.id, { signal }),
    { enabled: Boolean(orgId && project.id) },
  )
  const rows = query.data ?? []

  async function handleRemove(row) {
    const label = row.user?.name || row.name || 'this stakeholder'
    if (!window.confirm(`Remove ${label} from stakeholders?`)) return
    setActionError(null)
    try {
      await stakeholdersApi.remove(orgId, row.id)
      query.reload()
    } catch (err) {
      setActionError(err)
    }
  }

  return (
    <div>
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17, margin: 0 }}>Stakeholders</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Internal leads and external client contacts who stay informed about this project.
          </p>
        </div>
        {canWrite && (
          <button type="button" className="btn" onClick={() => setDialog({ mode: 'add' })}>
            + Stakeholder
          </button>
        )}
      </div>

      <ErrorBanner error={actionError || query.error} onRetry={query.reload} />

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Stakeholder</th>
              <th>Role</th>
              <th>Influence</th>
              <th>Interest</th>
              <th>Communication</th>
              {canWrite && <th />}
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={canWrite ? 6 : 5} rows={3} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={canWrite ? 6 : 5} className="center-note">
                  No stakeholders added yet.
                </td>
              </tr>
            ) : (
              rows.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>
                      {s.user ? (s.user.name || 'Internal user') : s.name}
                    </div>
                    <div className="muted small">
                      {s.user ? 'Internal' : [s.organisation, s.email, s.phone].filter(Boolean).join(' · ') || 'External'}
                    </div>
                  </td>
                  <td>{s.role || <span className="muted">—</span>}</td>
                  <td><StatusBadge status={levelTone(s.influence)} label={LEVEL_LABELS[s.influence] || s.influence} /></td>
                  <td><StatusBadge status={levelTone(s.interest)} label={LEVEL_LABELS[s.interest] || s.interest} /></td>
                  <td>
                    <div>{CADENCE_LABELS[s.cadence] || s.cadence}</div>
                    {s.how_to_keep_informed && <div className="muted small">{s.how_to_keep_informed}</div>}
                    {s.notes && <div className="muted small">{s.notes}</div>}
                  </td>
                  {canWrite && (
                    <td>
                      <div className="row-actions" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => setDialog({ mode: 'edit', item: s })}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => handleRemove(s)}
                        >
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

      {dialog && (
        <StakeholderDialog
          orgId={orgId}
          project={project}
          me={me}
          item={dialog.item}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            query.reload()
          }}
        />
      )}
    </div>
  )
}

function StakeholderDialog({ orgId, project, me, item = null, onClose, onSaved }) {
  const editing = Boolean(item)
  const [kind, setKind] = useState(item?.user_id ? 'internal' : 'external')
  const [userId, setUserId] = useState(item?.user_id || '')
  const [clientContactId, setClientContactId] = useState(item?.client_contact_id || '')
  const [name, setName] = useState(item?.name || '')
  const [organisation, setOrganisation] = useState(item?.organisation || project.client?.name || '')
  const [email, setEmail] = useState(item?.email || '')
  const [phone, setPhone] = useState(item?.phone || '')
  const [role, setRole] = useState(item?.role || '')
  const [influence, setInfluence] = useState(item?.influence || 'medium')
  const [interest, setInterest] = useState(item?.interest || 'medium')
  const [cadence, setCadence] = useState(item?.cadence || 'monthly')
  const [howToInform, setHowToInform] = useState(item?.how_to_keep_informed || '')
  const [notes, setNotes] = useState(item?.notes || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const usersQ = useLookup(
    ['users', orgId, 'structure'],
    ({ signal }) => orgUnitsApi.listPeople(orgId, { signal }),
    { enabled: Boolean(orgId && hasAccess(me, ACCESS.users)) },
  )
  const users = [...(usersQ.data ?? [])].sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''))

  const customerQ = useLookup(
    ['customer', orgId, project.client?.id],
    ({ signal }) => customersApi.get(orgId, project.client.id, { signal }),
    { enabled: Boolean(orgId && project.client?.id && hasAccess(me, ACCESS.customers)) },
  )
  const contacts = customerQ.data?.contacts ?? []

  function pickCustomerContact(contactId) {
    setClientContactId(contactId)
    const found = contacts.find((c) => c.id === contactId)
    if (found) {
      setName(found.name || '')
      setEmail(found.email || '')
      setPhone(found.phone || '')
      setRole(found.designation || role)
      setOrganisation(customerQ.data?.name || organisation)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const common = {
        role: role.trim() || null,
        influence,
        interest,
        cadence,
        how_to_keep_informed: howToInform.trim() || null,
        notes: notes.trim() || null,
      }
      const body =
        kind === 'internal'
          ? {
              user_id: userId,
              client_contact_id: null,
              name: null,
              organisation: null,
              email: null,
              phone: null,
              ...common,
            }
          : {
              user_id: null,
              client_contact_id: clientContactId || null,
              name: name.trim(),
              organisation: organisation.trim() || null,
              email: email.trim() || null,
              phone: phone.trim() || null,
              ...common,
            }
      if (editing) await stakeholdersApi.update(orgId, item.id, body)
      else await stakeholdersApi.create(orgId, project.id, body)
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={editing ? 'Edit stakeholder' : 'Add stakeholder'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />

        <div className="field">
          <div className="version-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={kind === 'external'}
              className={`version-tab${kind === 'external' ? ' active' : ''}`}
              onClick={() => setKind('external')}
            >
              External / client
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kind === 'internal'}
              className={`version-tab${kind === 'internal' ? ' active' : ''}`}
              onClick={() => setKind('internal')}
            >
              Internal person
            </button>
          </div>
        </div>

        {kind === 'internal' ? (
          <div className="field">
            <label htmlFor="sh-user">Person *</label>
            <select id="sh-user" required value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">Select a person…</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name || u.email}</option>
              ))}
            </select>
            {fieldErrors.user_id && <div className="field-error">{fieldErrors.user_id}</div>}
          </div>
        ) : (
          <>
            {contacts.length > 0 && (
              <div className="field">
                <label htmlFor="sh-contact">Fill from customer contacts (optional)</label>
                <select id="sh-contact" value={clientContactId} onChange={(e) => pickCustomerContact(e.target.value)}>
                  <option value="">Enter manually…</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.designation ? ` (${c.designation})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid-2">
              <div className="field">
                <label htmlFor="sh-name">Name *</label>
                <input id="sh-name" required value={name} onChange={(e) => setName(e.target.value)} />
                {fieldErrors.name && <div className="field-error">{fieldErrors.name}</div>}
              </div>
              <div className="field">
                <label htmlFor="sh-org">Organisation</label>
                <input id="sh-org" value={organisation} onChange={(e) => setOrganisation(e.target.value)} />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="sh-email">Email</label>
                <input id="sh-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="sh-phone">Phone</label>
                <input id="sh-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </div>
          </>
        )}

        <div className="grid-2">
          <div className="field">
            <label htmlFor="sh-role">Role</label>
            <input id="sh-role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Sponsor, Technical lead…" />
          </div>
          <div className="field">
            <label htmlFor="sh-cadence">Cadence</label>
            <select id="sh-cadence" value={cadence} onChange={(e) => setCadence(e.target.value)}>
              {Object.entries(CADENCE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="sh-inf">Influence</label>
            <select id="sh-inf" value={influence} onChange={(e) => setInfluence(e.target.value)}>
              {Object.entries(LEVEL_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="sh-int">Interest</label>
            <select id="sh-int" value={interest} onChange={(e) => setInterest(e.target.value)}>
              {Object.entries(LEVEL_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="sh-how">How to keep informed</label>
          <input id="sh-how" value={howToInform} onChange={(e) => setHowToInform(e.target.value)} placeholder="Weekly status email + steering review" />
        </div>
        <div className="field">
          <label htmlFor="sh-notes">Notes</label>
          <textarea id="sh-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add stakeholder'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
