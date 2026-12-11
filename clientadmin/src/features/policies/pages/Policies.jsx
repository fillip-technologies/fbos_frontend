import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { policiesApi } from '@/features/policies/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

export default function Policies() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.managePolicies)
  const canAck = hasAccess(user, ACCESS.acknowledgePolicies)

  const [kind, setKind] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const list = useQuery(
    ['policies', orgId, kind, statusFilter, search],
    (o) => policiesApi.list(orgId, { kind: kind || undefined, status: statusFilter || undefined, q: search.trim() || undefined }, o),
    { enabled: Boolean(orgId) },
  )
  const detail = useQuery(
    ['policy-detail', orgId, selectedId],
    (o) => policiesApi.get(orgId, selectedId, o),
    { enabled: Boolean(orgId && selectedId) },
  )
  const acks = useQuery(
    ['policy-acks', orgId, selectedId],
    (o) => policiesApi.acknowledgements(orgId, selectedId, o),
    { enabled: Boolean(orgId && selectedId) },
  )

  const rows = list.data?.data ?? []
  const paged = usePageSlice(rows)

  async function runAction(id, fn) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      invalidate(['policies', orgId])
      if (selectedId) {
        invalidate(['policy-detail', orgId, selectedId])
        invalidate(['policy-acks', orgId, selectedId])
      }
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Policies & SOPs</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Controlled company policies and standard operating procedures with versioning and staff acknowledgements.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && <button type="button" className="btn" onClick={() => setCreating(true)}>+ New policy / SOP</button>}
        </div>
      </div>

      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <input type="search" placeholder="Search code or title" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Filter kind">
          <option value="">All kinds</option>
          <option value="policy">Policies</option>
          <option value="sop">SOPs</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter status">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="retired">Retired</option>
        </select>
      </div>

      <ErrorBanner error={error || list.error || detail.error} onRetry={list.reload} />

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Policy / SOP</th>
              <th>Kind</th>
              <th>Version</th>
              <th>Review by</th>
              <th>Status</th>
              <th>Acknowledgements</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {list.loading ? (
              <TableSkeleton cols={7} rows={4} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="center-note">No policies or SOPs match these filters.</td></tr>
            ) : (
              paged.rows.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.title}</div>
                    <div className="muted small mono">{p.code}{p.category ? ` · ${p.category}` : ''}</div>
                  </td>
                  <td>{p.kind.toUpperCase()}</td>
                  <td className="mono">v{p.version_no}</td>
                  <td className="small muted">{p.review_by ? formatDate(p.review_by) : '—'}</td>
                  <td><StatusBadge status={p.status === 'active' ? 'active' : p.status === 'retired' ? 'inactive' : 'draft'} label={p.status} /></td>
                  <td className="small">
                    {p.acknowledgement_count}
                    {p.acknowledged_by_me && <span className="muted"> · Acknowledged by you</span>}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="btn secondary small-btn" onClick={() => setSelectedId(p.id === selectedId ? null : p.id)}>
                        {selectedId === p.id ? 'Hide' : 'Read'}
                      </button>
                      {canAck && p.status === 'active' && !p.acknowledged_by_me && (
                        <button type="button" className="btn small-btn" disabled={busyId === p.id} onClick={() => runAction(p.id, () => policiesApi.acknowledge(orgId, p.id))}>
                          Acknowledge
                        </button>
                      )}
                      {canManage && p.status === 'draft' && (
                        <button type="button" className="btn secondary small-btn" disabled={busyId === p.id} onClick={() => runAction(p.id, () => policiesApi.publish(orgId, p.id))}>
                          Publish
                        </button>
                      )}
                      {canManage && p.status === 'active' && (
                        <button type="button" className="btn secondary small-btn" disabled={busyId === p.id} onClick={() => runAction(p.id, () => policiesApi.retire(orgId, p.id))}>
                          Retire
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paged.pagerProps} />

      {selectedId && detail.data && (
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="page-head" style={{ marginBottom: 8 }}>
            <div>
              <h2 style={{ margin: 0 }}>{detail.data.title} <span className="muted small mono">(v{detail.data.version_no})</span></h2>
              {detail.data.summary && <p className="muted small" style={{ margin: '4px 0 0' }}>{detail.data.summary}</p>}
            </div>
            <button type="button" className="btn secondary small-btn" onClick={() => setSelectedId(null)}>Close</button>
          </div>
          {detail.data.content ? (
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: '12px 0' }}>{detail.data.content}</pre>
          ) : (
            <p className="muted small">No inline text recorded for this version.</p>
          )}
          <div className="small muted">
            Versions: {(detail.data.versions ?? []).map((v) => `v${v.version_no} (${v.status})`).join(' · ') || `v${detail.data.version_no}`}
            {' · '}Total acknowledgements recorded: {(acks.data ?? []).length}
          </div>
        </div>
      )}

      {creating && (
        <CreatePolicyDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            invalidate(['policies', orgId])
          }}
        />
      )}
    </div>
  )
}

function CreatePolicyDialog({ orgId, onClose, onSaved }) {
  const [code, setCode] = useState('')
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState('policy')
  const [category, setCategory] = useState('')
  const [summary, setSummary] = useState('')
  const [content, setContent] = useState('')
  const [reviewBy, setReviewBy] = useState('')
  const [publish, setPublish] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await policiesApi.create(orgId, {
        code: code.trim(),
        title: title.trim(),
        kind,
        category: category.trim() || null,
        summary: summary.trim() || null,
        content: content.trim() || null,
        review_by: reviewBy || null,
        publish,
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New policy / SOP" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="p-code">Code</label><input id="p-code" required value={code} onChange={(e) => setCode(e.target.value)} /></div>
        <div className="field"><label htmlFor="p-title">Title</label><input id="p-title" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="p-kind">Kind</label>
          <select id="p-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="policy">Policy</option>
            <option value="sop">SOP</option>
          </select>
        </div>
        <div className="field"><label htmlFor="p-cat">Category (optional)</label><input id="p-cat" value={category} onChange={(e) => setCategory(e.target.value)} /></div>
        <div className="field"><label htmlFor="p-sum">Summary</label><input id="p-sum" value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
        <div className="field"><label htmlFor="p-body">Content</label><textarea id="p-body" rows={4} value={content} onChange={(e) => setContent(e.target.value)} /></div>
        <div className="field"><label htmlFor="p-rev">Next review date</label><input id="p-rev" type="date" value={reviewBy} onChange={(e) => setReviewBy(e.target.value)} /></div>
        <label className="inline-check" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
          Publish immediately
        </label>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Create'}</button>
        </div>
      </form>
    </Dialog>
  )
}
