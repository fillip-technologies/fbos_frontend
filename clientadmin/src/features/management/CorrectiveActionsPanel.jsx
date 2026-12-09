import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { planningApi } from '@/features/management/api.js'
import { byStart, CORRECTIVE_ACTION_STATUS, covering } from '@/features/management/utils.js'
import { usersApi } from '@/features/users/api.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

export default function CorrectiveActionsPanel({ orgId, user, years = [] }) {
  const [statusFilter, setStatusFilter] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null)
  const canManage = hasAccess(user, ACCESS.manageCorrectiveActions)

  const actions = useQuery(
    ['mgmt-corrective-actions', orgId, statusFilter],
    ({ signal }) => planningApi.correctiveActions(orgId, { limit: 50, status: statusFilter || undefined }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const rows = actions.data?.data ?? []

  return (
    <div>
      <div className="toolbar" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {Object.entries(CORRECTIVE_ACTION_STATUS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        {canManage && <button type="button" className="btn" onClick={() => setAdding(true)}>+ Corrective action</button>}
      </div>

      <ErrorBanner error={actions.error} onRetry={actions.reload} />

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Action</th>
              <th>KPI</th>
              <th>Owner</th>
              <th>Due date</th>
              <th>Status</th>
              <th>Note</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {actions.loading ? (
              <TableSkeleton cols={7} rows={4} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="center-note">No corrective actions match this filter.</td></tr>
            ) : (
              rows.map((a) => {
                const canUpdate = canManage || a.owner?.id === user?.id
                return (
                  <tr key={a.id}>
                    <td style={{ fontWeight: 600 }}>{a.title}</td>
                    <td>
                      <span className="mono small">{a.kpi?.code}</span>
                      {a.kpi?.status && <span className="muted small"> ({a.kpi.status})</span>}
                    </td>
                    <td>{a.owner?.name || 'Unknown'}</td>
                    <td>{formatDate(a.due_date)}</td>
                    <td><StatusBadge status={a.status === 'done' ? 'done' : a.status === 'cancelled' ? 'cancelled' : a.status === 'in_progress' ? 'in_progress' : 'open'} label={CORRECTIVE_ACTION_STATUS[a.status] || a.status} /></td>
                    <td className="small muted">{a.closure_note || '—'}</td>
                    <td>
                      {canUpdate && (
                        <button type="button" className="btn secondary small-btn" onClick={() => setEditing(a)}>
                          Update
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {adding && (
        <NewActionDialog
          orgId={orgId}
          user={user}
          years={years}
          onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); invalidate(['mgmt-corrective-actions', orgId]) }}
        />
      )}

      {editing && (
        <UpdateActionDialog
          orgId={orgId}
          action={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); invalidate(['mgmt-corrective-actions', orgId]) }}
        />
      )}
    </div>
  )
}

function NewActionDialog({ orgId, user, years, onClose, onSaved }) {
  const defaultYear = covering(years, todayIso())?.id || years[0]?.id || ''
  const [yearId, setYearId] = useState(defaultYear)
  const [periodId, setPeriodId] = useState('')
  const [kpiCode, setKpiCode] = useState('')
  const [title, setTitle] = useState('')
  const [ownerId, setOwnerId] = useState(user?.id || '')
  const [dueDate, setDueDate] = useState(todayIso())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const kpis = useLookup(['mgmt-kpis', orgId], ({ signal }) => planningApi.kpis(orgId, { limit: 100 }, { signal }).then((r) => r.data || []), { enabled: Boolean(orgId) })
  const periods = useLookup(['mgmt-periods', orgId, yearId], ({ signal }) => planningApi.periods(orgId, yearId, { signal }).then(byStart), { enabled: Boolean(orgId && yearId) })
  const people = useLookup(['users', orgId, 'all'], ({ signal }) => usersApi.list(orgId, { limit: 100 }, { signal }).then((r) => r.data || []), { enabled: Boolean(orgId) })

  const periodList = periods.data ?? []
  const chosenPeriod = periodId || covering(periodList, todayIso())?.id || periodList[0]?.id || ''
  const users = people.data?.length ? people.data : user ? [{ id: user.id, name: user.name || 'Me' }] : []

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await planningApi.createCorrectiveAction(orgId, {
        kpi_code: kpiCode,
        period_id: chosenPeriod,
        title: title.trim(),
        owner_user_id: ownerId,
        due_date: dueDate,
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New corrective action" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field">
          <label htmlFor="ca-kpi">KPI</label>
          <select id="ca-kpi" required value={kpiCode} onChange={(e) => setKpiCode(e.target.value)}>
            <option value="">Choose KPI…</option>
            {(kpis.data ?? []).map((k) => <option key={k.code} value={k.code}>{k.name} ({k.code})</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ca-year">Fiscal year</label>
          <select id="ca-year" required value={yearId} onChange={(e) => { setYearId(e.target.value); setPeriodId('') }}>
            <option value="">Choose year…</option>
            {years.map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ca-period">Period (must have calculated KPI result)</label>
          <select id="ca-period" required value={chosenPeriod} onChange={(e) => setPeriodId(e.target.value)}>
            {periodList.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ca-title">Action title</label>
          <input id="ca-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ca-owner">Owner</label>
          <select id="ca-owner" required value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ca-due">Due date</label>
          <input id="ca-due" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving || !chosenPeriod || !kpiCode}>{saving ? 'Creating…' : 'Create action'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function UpdateActionDialog({ orgId, action, onClose, onSaved }) {
  const [status, setStatus] = useState(action.status)
  const [note, setNote] = useState(action.closure_note || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await planningApi.updateCorrectiveAction(orgId, action.id, {
        status,
        closure_note: note.trim() || null,
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={action.title} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field">
          <label htmlFor="ca-status">Status</label>
          <select id="ca-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {Object.entries(CORRECTIVE_ACTION_STATUS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ca-note">Note / resolution</label>
          <textarea id="ca-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Dialog>
  )
}
