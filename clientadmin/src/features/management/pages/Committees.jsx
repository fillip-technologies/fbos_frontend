import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { committeesApi } from '@/features/management/api.js'
import {
  COMMITTEE_KIND_LABELS,
  COMMITTEE_STATUS_LABELS,
  personName,
} from '@/features/management/utils.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { invalidate, prefetch, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function Committees() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const navigate = useNavigate()
  const canManage = hasAccess(user, ACCESS.manageCommittees)
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const paging = useCursorPaging(25)

  const queryParams = {
    status: status || undefined,
    q: q.trim() || undefined,
    limit: paging.limit,
    cursor: paging.cursor,
  }
  const query = useQuery(
    ['committees', orgId, queryParams],
    ({ signal }) => committeesApi.list(orgId, queryParams, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = query.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Committees</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Standing boards and review committees, who serves on them, and their meetings.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && (
            <button type="button" className="btn" onClick={() => setCreateOpen(true)}>
              + Committee
            </button>
          )}
        </div>
      </div>

      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <input
          type="search"
          value={q}
          onChange={(e) => { setQ(e.target.value); paging.reset() }}
          placeholder="Search by code or name…"
          aria-label="Search committees"
          style={{ minWidth: 220 }}
        />
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); paging.reset() }}
          aria-label="Status"
        >
          <option value="">All statuses</option>
          {Object.entries(COMMITTEE_STATUS_LABELS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Committee</th>
              <th>Kind</th>
              <th>Chair</th>
              <th>Secretary</th>
              <th>Frequency</th>
              <th className="r">Members</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={7} rows={4} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="center-note">
                  {q || status ? 'No committees match these filters.' : 'No committees set up yet.'}
                </td>
              </tr>
            ) : (
              rows.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link
                      to={`/committees/${c.id}`}
                      style={{ fontWeight: 600 }}
                      onMouseEnter={() => prefetch(['committee', orgId, c.id], ({ signal }) => committeesApi.get(orgId, c.id, { signal }))}
                    >
                      {c.name}
                    </Link>
                    <div className="muted small mono">{c.code}</div>
                  </td>
                  <td>{COMMITTEE_KIND_LABELS[c.kind] || c.kind}</td>
                  <td>{c.chair ? personName(c.chair) : <span className="muted">—</span>}</td>
                  <td>{c.secretary ? personName(c.secretary) : <span className="muted">—</span>}</td>
                  <td>{c.meeting_frequency || <span className="muted">—</span>}</td>
                  <td className="r">{c.member_count}</td>
                  <td>
                    <StatusBadge
                      status={c.status === 'active' ? 'active' : 'cancelled'}
                      label={COMMITTEE_STATUS_LABELS[c.status] || c.status}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pager {...paging.pagerProps(query.data?.page)} />

      {createOpen && (
        <CreateCommitteeDialog
          orgId={orgId}
          user={user}
          onClose={() => setCreateOpen(false)}
          onCreated={(created) => {
            setCreateOpen(false)
            invalidate(['committees', orgId])
            navigate(`/committees/${created.id}`)
          }}
        />
      )}
    </div>
  )
}

function CreateCommitteeDialog({ orgId, user, onClose, onCreated }) {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [kind, setKind] = useState('management')
  const [frequency, setFrequency] = useState('')
  const [mandate, setMandate] = useState('')
  const [chairId, setChairId] = useState('')
  const [secretaryId, setSecretaryId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const peopleQ = useLookup(
    ['users', orgId, 'structure'],
    ({ signal }) => orgUnitsApi.listPeople(orgId, { signal }),
    { enabled: Boolean(orgId && hasAccess(user, ACCESS.users)) },
  )
  const people = [...(peopleQ.data ?? [])].sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''))

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const created = await committeesApi.create(orgId, {
        code: code.trim(),
        name: name.trim(),
        kind,
        meeting_frequency: frequency.trim() || null,
        mandate: mandate.trim() || null,
        chair_user_id: chairId || null,
        secretary_user_id: secretaryId || null,
      })
      onCreated(created)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New committee" onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="cm-code">Code *</label>
            <input id="cm-code" value={code} onChange={(e) => setCode(e.target.value)} required placeholder="EXEC-COMM" />
            {fieldErrors.code && <div className="field-error">{fieldErrors.code}</div>}
          </div>
          <div className="field">
            <label htmlFor="cm-kind">Kind</label>
            <select id="cm-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(COMMITTEE_KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="cm-name">Name *</label>
          <input id="cm-name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Executive Committee" />
        </div>
        <div className="field">
          <label htmlFor="cm-freq">Meeting frequency</label>
          <input id="cm-freq" value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="Monthly" />
        </div>
        <div className="field">
          <label htmlFor="cm-mandate">Mandate</label>
          <textarea id="cm-mandate" rows={3} value={mandate} onChange={(e) => setMandate(e.target.value)} placeholder="Scope and authority of the committee" />
        </div>
        {people.length > 0 && (
          <div className="grid-2">
            <div className="field">
              <label htmlFor="cm-chair">Chair (optional)</label>
              <select id="cm-chair" value={chairId} onChange={(e) => setChairId(e.target.value)}>
                <option value="">None yet</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.name || p.email}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="cm-sec">Secretary (optional)</label>
              <select id="cm-sec" value={secretaryId} onChange={(e) => setSecretaryId(e.target.value)}>
                <option value="">None yet</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.name || p.email}</option>
                ))}
              </select>
            </div>
          </div>
        )}
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Creating…' : 'Create committee'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
