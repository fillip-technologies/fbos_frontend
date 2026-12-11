import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { initiativesApi, planningApi } from '@/features/management/api.js'
import { CheckInDialog, RagBadge } from '@/features/management/components.jsx'
import { INITIATIVE_STATUS, MILESTONE_STATUS } from '@/features/management/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import { followName, suggestCode } from '@/shared/utils/codes.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

const EMPTY = { goal_id: '', code: '', name: '', start_date: '', end_date: '', status: 'planned' }

// "Strategic initiative tracking": the work behind a goal, its milestones and its updates. The
// person adding an initiative owns it.
export default function Initiatives() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageInitiatives)
  const list = useQuery(['initiatives', orgId], ({ signal }) => initiativesApi.list(orgId, { signal }), { enabled: Boolean(orgId) })
  const goals = useQuery(['mgmt-goals', orgId], ({ signal }) => planningApi.goals(orgId, { limit: 100 }, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.goals)),
  })
  const [form, setForm] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const rows = list.data?.data ?? []
  const paged = usePageSlice(rows)
  const goalList = goals.data?.data ?? []
  const goalName = (id) => goalList.find((g) => g.id === id)?.name ?? '—'
  const open = rows.find((r) => r.id === openId)
  // The code follows the name ("Enter Pune market" -> "ENTER-PUNE-MARKET") until typed by hand.
  const codeFor = (name) => suggestCode(name, rows.map((r) => r.code))
  const set = (name) => (e) => {
    const value = e.target.value
    setForm(name === 'name' ? { ...form, name: value, code: followName(form.code, form.name, value, codeFor) } : { ...form, [name]: value })
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await initiativesApi.create(orgId, { ...form, code: form.code.trim().toUpperCase(), name: form.name.trim(), owner_user_id: user.id })
      setForm(null)
      invalidate(['initiatives', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const field = (name, label, control) => (
    <div className="field">
      <label htmlFor={`in-${name}`}>{label}</label>
      {control}
      {fieldErrors[name] && <div className="field-error">{fieldErrors[name]}</div>}
    </div>
  )

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Strategic Initiatives</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>The work behind each goal, with its milestones and updates.</p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && <button type="button" className="btn" onClick={() => { setError(null); setForm(EMPTY) }}>+ Initiative</button>}
        </div>
      </div>
      <ErrorBanner error={list.error} onRetry={list.reload} />

      {list.loading ? <TableSkeleton /> : (
        <>
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Initiative</th><th>Goal</th><th>Owner</th><th>From – to</th><th>Status</th><th>Latest update</th><th /></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} className="center-note">No initiatives yet. Add a goal under Planning first.</td></tr>}
              {paged.rows.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.name}</strong><div className="muted small mono">{r.code}</div></td>
                  <td>{goalName(r.goal_id)}</td>
                  <td>{r.owner?.id === user.id ? 'You' : r.owner?.name || '—'}</td>
                  <td>{formatDate(r.start_date)} – {formatDate(r.end_date)}</td>
                  <td><StatusBadge status={r.status} label={INITIATIVE_STATUS[r.status] ?? r.status} /></td>
                  <td><RagBadge rag={r.latest_check_in?.rag} /></td>
                  <td className="right"><button type="button" className="btn secondary small-btn" onClick={() => setOpenId(r.id)}>Milestones &amp; updates</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager {...paged.pagerProps} />
        </>
      )}

      {form && (
        <Dialog title="New initiative" onClose={() => setForm(null)}>
          <form onSubmit={submit}>
            <ErrorBanner error={error} />
            {field('goal_id', 'Goal *', (
              <select id="in-goal_id" required value={form.goal_id} onChange={set('goal_id')}>
                <option value="">Select a goal</option>
                {goalList.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            ))}
            {field('name', 'Name *', <input id="in-name" required value={form.name} onChange={set('name')} />)}
            {field('code', 'Code *', <input id="in-code" required className="upper" value={form.code} onChange={set('code')} />)}
            <div className="grid-2">
              {field('start_date', 'Starts *', <input id="in-start_date" type="date" required value={form.start_date} onChange={set('start_date')} />)}
              {field('end_date', 'Ends *', <input id="in-end_date" type="date" required min={form.start_date || undefined} value={form.end_date} onChange={set('end_date')} />)}
            </div>
            {field('status', 'Status', (
              <select id="in-status" value={form.status} onChange={set('status')}>
                {Object.entries(INITIATIVE_STATUS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            ))}
            <div className="row-actions">
              <button type="button" className="btn secondary" onClick={() => setForm(null)}>Cancel</button>
              <button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Add initiative'}</button>
            </div>
          </form>
        </Dialog>
      )}

      {open && <InitiativeDialog orgId={orgId} initiative={open} canManage={canManage} canCheckIn={hasAccess(user, ACCESS.checkIn)} onClose={() => setOpenId(null)} />}
    </div>
  )
}

function InitiativeDialog({ orgId, initiative, canManage, canCheckIn, onClose }) {
  const milestones = useQuery(['initiative-milestones', orgId, initiative.id], ({ signal }) => initiativesApi.milestones(orgId, initiative.id, { signal }))
  const updates = useQuery(['initiative-updates', orgId, initiative.id], ({ signal }) => initiativesApi.checkIns(orgId, initiative.id, { signal }))
  const [name, setName] = useState('')
  const [due, setDue] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState(null)

  const addMilestone = async (e) => {
    e.preventDefault()
    setError(null)
    try {
      await initiativesApi.addMilestone(orgId, initiative.id, { name: name.trim(), due_date: due })
      setName('')
      setDue('')
      milestones.reload()
    } catch (err) {
      setError(err)
    }
  }

  if (checking) {
    return (
      <CheckInDialog
        goal={initiative}
        save={(body) => initiativesApi.checkIn(orgId, initiative.id, body)}
        onClose={() => setChecking(false)}
        onSaved={() => {
          setChecking(false)
          updates.reload()
          invalidate(['initiatives', orgId])
        }}
      />
    )
  }

  return (
    <Dialog title={initiative.name} onClose={onClose} wide>
      <ErrorBanner error={error || milestones.error || updates.error} />
      <h3>Milestones</h3>
      {(milestones.data?.data ?? []).length === 0 && <p className="muted small">No milestones yet.</p>}
      <ul>
        {(milestones.data?.data ?? []).map((m) => (
          <li key={m.id}>{m.name} · due {formatDate(m.due_date)} · {MILESTONE_STATUS[m.status] ?? m.status}</li>
        ))}
      </ul>
      {canManage && (
        <form className="toolbar" onSubmit={addMilestone}>
          <input aria-label="Milestone name" placeholder="Milestone name" required value={name} onChange={(e) => setName(e.target.value)} />
          <input aria-label="Due date" type="date" required value={due} onChange={(e) => setDue(e.target.value)} />
          <button className="btn secondary">Add milestone</button>
        </form>
      )}
      <h3>Updates</h3>
      {(updates.data?.data ?? []).length === 0 && <p className="muted small">No updates yet.</p>}
      <ul>
        {(updates.data?.data ?? []).map((u) => (
          <li key={u.id}><RagBadge rag={u.rag} /> {u.narrative} <span className="muted small">({formatDate(u.created_at)})</span></li>
        ))}
      </ul>
      {canCheckIn && <button type="button" className="btn" onClick={() => setChecking(true)}>Add update</button>}
    </Dialog>
  )
}
