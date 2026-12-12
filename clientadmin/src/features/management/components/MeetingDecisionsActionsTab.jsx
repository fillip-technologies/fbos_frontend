import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { meetingsApi } from '@/features/management/api.js'
import { useMeetingUsers } from '@/features/management/useMeetingUsers.js'
import {
  ACTION_PRIORITY_LABELS,
  ACTION_STATUS_LABELS,
  personName,
} from '@/features/management/utils.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import RecordLink from '@/shared/components/RecordLink.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const EMPTY_ACTION = {
  description: '',
  agenda_item_id: '',
  decision_id: '',
  ownerChoice: '',
  due_on: '',
  priority: 'p3',
  status: 'open',
  closure_note: '',
}

function ownerChoiceFromItem(item) {
  if (item.owner_user_id) return `user:${item.owner_user_id}`
  if (item.owner_attendee_id) return `guest:${item.owner_attendee_id}`
  return ''
}

function ownerFieldsFromChoice(choice) {
  if (choice.startsWith('user:')) return { owner_user_id: choice.slice(5), owner_attendee_id: null }
  if (choice.startsWith('guest:')) return { owner_user_id: null, owner_attendee_id: choice.slice(6) }
  return { owner_user_id: null, owner_attendee_id: null }
}

export default function MeetingDecisionsActionsTab({ orgId, meeting, onReload }) {
  const { user: me } = useAuth()
  const { users, error: peopleError } = useMeetingUsers(orgId)
  const canRecord = Boolean(meeting.can_take_minutes)
  const canSyncTasks =
    meeting.status === 'approved' &&
    (hasAccess(me, ACCESS.manageMeetings) ||
      me?.id === meeting.chair?.id ||
      me?.id === meeting.minute_taker?.id)

  const agenda = meeting.agenda || []
  const decisions = meeting.decisions || []
  const actionItems = meeting.action_items || []
  const guests = (meeting.attendees || []).filter((a) => !a.user_id)

  const [decText, setDecText] = useState('')
  const [decAgendaId, setDecAgendaId] = useState('')
  const [editingDec, setEditingDec] = useState(null)

  const [actionDialog, setActionDialog] = useState(null) // null | { mode: 'create' | 'edit' | 'own', item?: obj, form: obj }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const failedSyncCount = actionItems.filter((a) => a.task_sync === 'failed').length

  const agendaTitle = (id) => agenda.find((a) => a.id === id)?.title

  async function addDecision(e) {
    e.preventDefault()
    if (!decText.trim()) return
    setError(null)
    setBusy(true)
    try {
      await meetingsApi.createDecision(orgId, meeting.id, {
        text: decText.trim(),
        agenda_item_id: decAgendaId || null,
      })
      setDecText('')
      setDecAgendaId('')
      await onReload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function saveDecisionEdit(e) {
    e.preventDefault()
    if (!editingDec?.text?.trim()) return
    setError(null)
    setBusy(true)
    try {
      await meetingsApi.updateDecision(orgId, meeting.id, editingDec.id, {
        text: editingDec.text.trim(),
        agenda_item_id: editingDec.agenda_item_id || null,
      })
      setEditingDec(null)
      await onReload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function removeDecision(decId) {
    setError(null)
    setBusy(true)
    try {
      await meetingsApi.deleteDecision(orgId, meeting.id, decId)
      await onReload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  function openCreateAction() {
    setError(null)
    setActionDialog({ mode: 'create', form: { ...EMPTY_ACTION } })
  }

  function openEditAction(item) {
    setError(null)
    setActionDialog({
      mode: 'edit',
      item,
      form: {
        description: item.description || '',
        agenda_item_id: item.agenda_item_id || '',
        decision_id: item.decision_id || '',
        ownerChoice: ownerChoiceFromItem(item),
        due_on: item.due_on || '',
        priority: item.priority || 'p3',
        status: item.status || 'open',
        closure_note: item.closure_note || '',
      },
    })
  }

  function openOwnUpdate(item) {
    setError(null)
    setActionDialog({
      mode: 'own',
      item,
      form: {
        status: item.status || 'open',
        closure_note: item.closure_note || '',
      },
    })
  }

  async function submitActionDialog(e) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      if (actionDialog.mode === 'own') {
        await meetingsApi.updateOwnActionItem(orgId, actionDialog.item.id, {
          status: actionDialog.form.status,
          closure_note: actionDialog.form.closure_note.trim() || null,
        })
      } else {
        const f = actionDialog.form
        const body = {
          description: f.description.trim(),
          agenda_item_id: f.agenda_item_id || null,
          decision_id: f.decision_id || null,
          due_on: f.due_on || null,
          priority: f.priority,
          ...ownerFieldsFromChoice(f.ownerChoice),
          ...(actionDialog.mode === 'edit'
            ? { status: f.status, closure_note: f.closure_note.trim() || null }
            : {}),
        }
        if (actionDialog.mode === 'create') {
          await meetingsApi.createActionItem(orgId, meeting.id, body)
        } else {
          await meetingsApi.updateActionItem(orgId, meeting.id, actionDialog.item.id, body)
        }
      }
      setActionDialog(null)
      await onReload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function removeActionItem(itemId) {
    setError(null)
    setBusy(true)
    try {
      await meetingsApi.deleteActionItem(orgId, meeting.id, itemId)
      await onReload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function retrySync() {
    setError(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.syncActionTasks(orgId, meeting.id)
      await onReload(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <ErrorBanner error={error || peopleError} />

      {failedSyncCount > 0 && (
        <div className="alert warn" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>
            {failedSyncCount} action item{failedSyncCount === 1 ? '' : 's'} failed to sync to Delivery.
          </span>
          {canSyncTasks && (
            <button type="button" className="btn small-btn" disabled={busy} onClick={retrySync}>
              Retry task sync
            </button>
          )}
        </div>
      )}

      <div className="panel" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Decisions ({decisions.length})</h3>
        {decisions.length === 0 ? (
          <p className="muted small">No formal decisions recorded yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Decision</th>
                <th>Agenda item</th>
                {canRecord && <th />}
              </tr>
            </thead>
            <tbody>
              {decisions.map((d) => (
                <tr key={d.id}>
                  <td>{d.position}</td>
                  <td>
                    {editingDec?.id === d.id ? (
                      <form onSubmit={saveDecisionEdit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          required
                          style={{ flex: 1, minWidth: 220 }}
                          value={editingDec.text}
                          onChange={(e) => setEditingDec((p) => ({ ...p, text: e.target.value }))}
                        />
                        <select
                          value={editingDec.agenda_item_id || ''}
                          onChange={(e) => setEditingDec((p) => ({ ...p, agenda_item_id: e.target.value }))}
                        >
                          <option value="">General</option>
                          {agenda.map((a) => (
                            <option key={a.id} value={a.id}>{a.position}. {a.title}</option>
                          ))}
                        </select>
                        <button type="submit" className="btn small-btn" disabled={busy}>Save</button>
                        <button type="button" className="btn secondary small-btn" onClick={() => setEditingDec(null)}>Cancel</button>
                      </form>
                    ) : (
                      <span style={{ whiteSpace: 'pre-wrap' }}>{d.text}</span>
                    )}
                  </td>
                  <td>{d.agenda_item_id ? agendaTitle(d.agenda_item_id) || '—' : <span className="muted small">General</span>}</td>
                  {canRecord && (
                    <td className="right">
                      <div className="row-actions" style={{ justifyContent: 'flex-end', margin: 0 }}>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => setEditingDec({ id: d.id, text: d.text, agenda_item_id: d.agenda_item_id || '' })}
                        >
                          Edit
                        </button>
                        <button type="button" className="btn danger-outline small-btn" disabled={busy} onClick={() => removeDecision(d.id)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {canRecord && (
          <form onSubmit={addDecision} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 8, marginTop: 12 }}>
            <input
              placeholder="Record a decision…"
              value={decText}
              onChange={(e) => setDecText(e.target.value)}
            />
            <select value={decAgendaId} onChange={(e) => setDecAgendaId(e.target.value)}>
              <option value="">General (no agenda item)</option>
              {agenda.map((a) => (
                <option key={a.id} value={a.id}>{a.position}. {a.title}</option>
              ))}
            </select>
            <button type="submit" className="btn small-btn" disabled={busy || !decText.trim()}>
              + Add decision
            </button>
          </form>
        )}
      </div>

      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Action items ({actionItems.length})</h3>
          {canRecord && (
            <button type="button" className="btn small-btn" onClick={openCreateAction}>
              + Add action item
            </button>
          )}
        </div>

        {actionItems.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No action items recorded yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Owner</th>
                  <th>Due</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Delivery task</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {actionItems.map((item) => {
                  const isOwner = Boolean(me?.id && item.owner_user_id === me.id)
                  return (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.description}</strong>
                        {item.agenda_item_id && (
                          <div className="muted small">Agenda: {agendaTitle(item.agenda_item_id)}</div>
                        )}
                        {item.closure_note && <div className="muted small">Note: {item.closure_note}</div>}
                      </td>
                      <td>
                        {item.owner_name || personName(item.owner) || <span className="muted">Unassigned</span>}
                        {item.owner_attendee_id && <div className="muted small">External guest</div>}
                      </td>
                      <td>{formatDate(item.due_on)}</td>
                      <td>
                        <StatusBadge status={item.priority} label={ACTION_PRIORITY_LABELS[item.priority] || item.priority} />
                      </td>
                      <td>
                        <StatusBadge status={item.status} label={ACTION_STATUS_LABELS[item.status] || item.status} />
                      </td>
                      <td>
                        {item.delivery_task_id ? (
                          <RecordLink kind="task" id={item.delivery_task_id}>Open task</RecordLink>
                        ) : (
                          <StatusBadge status={item.task_sync} label={item.task_sync.replace(/_/g, ' ')} />
                        )}
                      </td>
                      <td className="right">
                        <div className="row-actions" style={{ justifyContent: 'flex-end', margin: 0 }}>
                          {isOwner && !canRecord && (
                            <button type="button" className="btn secondary small-btn" onClick={() => openOwnUpdate(item)}>
                              Update status
                            </button>
                          )}
                          {canRecord && (
                            <>
                              <button type="button" className="btn secondary small-btn" onClick={() => openEditAction(item)}>
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn danger-outline small-btn"
                                disabled={busy}
                                onClick={() => removeActionItem(item.id)}
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {actionDialog && (
        <Dialog
          title={
            actionDialog.mode === 'create'
              ? 'New action item'
              : actionDialog.mode === 'own'
                ? 'Update my action item'
                : 'Edit action item'
          }
          onClose={() => setActionDialog(null)}
        >
          <form onSubmit={submitActionDialog}>
            <ErrorBanner error={error || peopleError} />

            {actionDialog.mode !== 'own' && (
              <>
                {actionDialog.mode === 'edit' && actionDialog.item?.delivery_task_id && (
                  <div className="alert info" style={{ marginBottom: 12 }}>
                    This item already has a Delivery task. Changing the owner or due date closes that task and creates a new one on next approval (or update the task directly in Delivery).
                  </div>
                )}
                <div className="field">
                  <label htmlFor="ai-desc">Action *</label>
                  <textarea
                    id="ai-desc"
                    required
                    rows={3}
                    value={actionDialog.form.description}
                    onChange={(e) => setActionDialog((p) => ({ ...p, form: { ...p.form, description: e.target.value } }))}
                  />
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="ai-owner">Owner</label>
                    <select
                      id="ai-owner"
                      value={actionDialog.form.ownerChoice}
                      onChange={(e) => setActionDialog((p) => ({ ...p, form: { ...p.form, ownerChoice: e.target.value } }))}
                    >
                      <option value="">Unassigned</option>
                      <optgroup label="Team members">
                        {users.map((u) => (
                          <option key={u.id} value={`user:${u.id}`}>{u.name || u.email}</option>
                        ))}
                      </optgroup>
                      {guests.length > 0 && (
                        <optgroup label="External guests (tracked here only)">
                          {guests.map((g) => (
                            <option key={g.id} value={`guest:${g.id}`}>
                              {g.external_name || g.external_email}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="ai-due">Due date</label>
                    <input
                      id="ai-due"
                      type="date"
                      value={actionDialog.form.due_on}
                      onChange={(e) => setActionDialog((p) => ({ ...p, form: { ...p.form, due_on: e.target.value } }))}
                    />
                  </div>
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="ai-prio">Priority</label>
                    <select
                      id="ai-prio"
                      value={actionDialog.form.priority}
                      onChange={(e) => setActionDialog((p) => ({ ...p, form: { ...p.form, priority: e.target.value } }))}
                    >
                      {Object.entries(ACTION_PRIORITY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="ai-agenda">Agenda item</label>
                    <select
                      id="ai-agenda"
                      value={actionDialog.form.agenda_item_id}
                      onChange={(e) => setActionDialog((p) => ({ ...p, form: { ...p.form, agenda_item_id: e.target.value } }))}
                    >
                      <option value="">None</option>
                      {agenda.map((a) => (
                        <option key={a.id} value={a.id}>{a.position}. {a.title}</option>
                      ))}
                    </select>
                  </div>
                </div>
                {decisions.length > 0 && (
                  <div className="field">
                    <label htmlFor="ai-dec">Decision</label>
                    <select
                      id="ai-dec"
                      value={actionDialog.form.decision_id}
                      onChange={(e) => setActionDialog((p) => ({ ...p, form: { ...p.form, decision_id: e.target.value } }))}
                    >
                      <option value="">None</option>
                      {decisions.map((d) => (
                        <option key={d.id} value={d.id}>#{d.position} · {d.text.slice(0, 60)}</option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {actionDialog.mode !== 'create' && (
              <>
                <div className="field">
                  <label htmlFor="ai-status">Status</label>
                  <select
                    id="ai-status"
                    value={actionDialog.form.status}
                    onChange={(e) => setActionDialog((p) => ({ ...p, form: { ...p.form, status: e.target.value } }))}
                  >
                    {Object.entries(ACTION_STATUS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ai-note">Closure / progress note</label>
                  <textarea
                    id="ai-note"
                    rows={2}
                    value={actionDialog.form.closure_note}
                    onChange={(e) => setActionDialog((p) => ({ ...p, form: { ...p.form, closure_note: e.target.value } }))}
                  />
                </div>
              </>
            )}

            <div className="dialog-actions">
              <button type="button" className="btn secondary" onClick={() => setActionDialog(null)}>Cancel</button>
              <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
