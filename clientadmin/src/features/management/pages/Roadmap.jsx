import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { initiativesApi } from '@/features/management/api.js'
import { ROADMAP_STATUS } from '@/features/management/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const EMPTY = { title: '', roadmap_code: 'COMPANY', start_date: '', end_date: '', status: 'planned', initiative_id: '' }

// What is planned and when, in start order.
export default function Roadmap() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const list = useQuery(['roadmap', orgId], ({ signal }) => initiativesApi.roadmap(orgId, { signal }), { enabled: Boolean(orgId) })
  const initiatives = useQuery(['initiatives', orgId], ({ signal }) => initiativesApi.list(orgId, { signal }), { enabled: Boolean(orgId) })
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const rows = [...(list.data?.data ?? [])].sort((a, b) => a.start_date.localeCompare(b.start_date))
  const names = Object.fromEntries((initiatives.data?.data ?? []).map((i) => [i.id, i.name]))
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await initiativesApi.addRoadmapItem(orgId, {
        ...form,
        title: form.title.trim(),
        roadmap_code: form.roadmap_code.trim().toUpperCase(),
        initiative_id: form.initiative_id || null,
        seq: rows.length + 1,
      })
      setForm(null)
      invalidate(['roadmap', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const field = (name, label, control) => (
    <div className="field">
      <label htmlFor={`rm-${name}`}>{label}</label>
      {control}
      {fieldErrors[name] && <div className="field-error">{fieldErrors[name]}</div>}
    </div>
  )

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Roadmap</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>What is planned and when: expansion, new services and products.</p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {hasAccess(user, ACCESS.manageInitiatives) && <button type="button" className="btn" onClick={() => { setError(null); setForm(EMPTY) }}>+ Roadmap item</button>}
        </div>
      </div>
      <ErrorBanner error={list.error} onRetry={list.reload} />

      {list.loading ? <TableSkeleton /> : (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Item</th><th>Roadmap</th><th>From</th><th>To</th><th>Initiative</th><th>Status</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} className="center-note">Nothing on the roadmap yet.</td></tr>}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.title}</strong></td>
                  <td className="mono">{r.roadmap_code}</td>
                  <td>{formatDate(r.start_date)}</td>
                  <td>{formatDate(r.end_date)}</td>
                  <td>{names[r.initiative_id] ?? '—'}</td>
                  <td><StatusBadge status={r.status} label={ROADMAP_STATUS[r.status] ?? r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <Dialog title="New roadmap item" onClose={() => setForm(null)}>
          <form onSubmit={submit}>
            <ErrorBanner error={error} />
            {field('title', 'Title *', <input id="rm-title" required value={form.title} onChange={set('title')} />)}
            {field('roadmap_code', 'Roadmap *', <input id="rm-roadmap_code" required className="upper" value={form.roadmap_code} onChange={set('roadmap_code')} />)}
            <div className="grid-2">
              {field('start_date', 'Starts *', <input id="rm-start_date" type="date" required value={form.start_date} onChange={set('start_date')} />)}
              {field('end_date', 'Ends *', <input id="rm-end_date" type="date" required min={form.start_date || undefined} value={form.end_date} onChange={set('end_date')} />)}
            </div>
            {field('initiative_id', 'Initiative', (
              <select id="rm-initiative_id" value={form.initiative_id} onChange={set('initiative_id')}>
                <option value="">None</option>
                {(initiatives.data?.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            ))}
            {field('status', 'Status', (
              <select id="rm-status" value={form.status} onChange={set('status')}>
                {Object.entries(ROADMAP_STATUS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            ))}
            <div className="row-actions">
              <button type="button" className="btn secondary" onClick={() => setForm(null)}>Cancel</button>
              <button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Add to roadmap'}</button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
