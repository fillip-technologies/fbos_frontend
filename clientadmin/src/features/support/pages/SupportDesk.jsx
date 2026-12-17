import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { amcsApi } from '@/features/amc/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { customersApi } from '@/features/customers/api.js'
import TicketKnowledgePanel from '@/features/knowledge/components/TicketKnowledgePanel.jsx'
import { appendArticleToReply } from '@/features/knowledge/knowledge.js'
import { supportApi } from '@/features/support/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

const PRIORITIES = ['critical', 'high', 'medium', 'low']
const STATUSES = ['open', 'acknowledged', 'in_progress', 'waiting_customer', 'resolved', 'verified', 'closed', 'reopened']

function AmcCoverageBadge({ amc }) {
  if (!amc) return <span className="muted">—</span>
  if (amc.over_limit) {
    return <span className="badge expiring">Over limit — extra use is billed</span>
  }
  if (amc.covered) {
    return <span className="badge active">Covered</span>
  }
  return <span className="badge expired">Not covered</span>
}

export default function SupportDesk() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageSupport)
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'sla' ? 'sla' : 'tickets'
  const initialCustomerId = params.get('customer') || ''
  const initialAmcId = params.get('amc') || ''

  const [statusFilter, setStatusFilter] = useState('')
  const [priority, setPriority] = useState('')
  const [breachedOnly, setBreachedOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState(params.get('ticket') || null)
  const [error, setError] = useState(null)

  useEffect(() => {
    const tParam = params.get('ticket')
    if (tParam) setSelectedId(tParam)
  }, [params])

  const summary = useQuery(['support-summary', orgId], (o) => supportApi.summary(orgId, o), { enabled: Boolean(orgId) })
  const list = useQuery(
    ['support-tickets', orgId, statusFilter, priority, breachedOnly, search],
    (o) => supportApi.list(orgId, {
      status: statusFilter || undefined,
      priority: priority || undefined,
      breached_only: breachedOnly ? 'true' : undefined,
      q: search.trim() || undefined,
    }, o),
    { enabled: Boolean(orgId && tab === 'tickets') },
  )
  const slaPolicies = useQuery(['support-sla', orgId], (o) => supportApi.slaPolicies(orgId, o), { enabled: Boolean(orgId && tab === 'sla') })
  const detail = useQuery(['support-ticket', orgId, selectedId], (o) => supportApi.get(orgId, selectedId, o), { enabled: Boolean(orgId && selectedId) })

  const refresh = () => {
    invalidate(['support-tickets', orgId])
    invalidate(['support-summary', orgId])
    if (selectedId) invalidate(['support-ticket', orgId, selectedId])
  }

  const s = summary.data
  const rows = list.data?.data ?? []
  const paged = usePageSlice(rows)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Support desk & SLA</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Customer tickets, response/resolution SLA timers, Fixly field visit links and CSAT ratings.
            {' '}Its own tracker, separate from Tasks.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canWrite && tab === 'tickets' && <button type="button" className="btn" onClick={() => setCreating(true)}>+ New ticket</button>}
        </div>
      </div>

      {s && (
        <div className="stat-row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <Stat label="Open" value={s.open_count} />
          <Stat label="Breached SLA" value={s.breached_count} />
          <Stat label="At risk" value={s.at_risk_count} />
          <Stat label="Escalated" value={s.escalated_count} />
          <Stat label="Avg CSAT" value={s.avg_csat_rating !== null ? s.avg_csat_rating.toFixed(1) : '—'} />
        </div>
      )}

      <div className="version-tabs" role="tablist" style={{ marginBottom: 16 }}>
        <button type="button" role="tab" aria-selected={tab === 'tickets'} className={`version-tab${tab === 'tickets' ? ' active' : ''}`} onClick={() => setParams({}, { replace: true })}>Tickets</button>
        <button type="button" role="tab" aria-selected={tab === 'sla'} className={`version-tab${tab === 'sla' ? ' active' : ''}`} onClick={() => setParams({ tab: 'sla' }, { replace: true })}>SLA policies</button>
      </div>

      <ErrorBanner error={error || summary.error || list.error || slaPolicies.error || detail.error} onRetry={refresh} />

      {tab === 'sla' ? (
        <SlaPoliciesPanel orgId={orgId} policies={slaPolicies.data ?? []} loading={slaPolicies.loading} canWrite={canWrite} onSaved={() => invalidate(['support-sla', orgId])} onError={setError} />
      ) : (
        <>
          <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <input type="search" placeholder="Search ticket no or subject" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter priority">
              <option value="">All priorities</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter status">
              <option value="">All statuses</option>
              {STATUSES.map((st) => <option key={st} value={st}>{st.replace('_', ' ')}</option>)}
            </select>
            <label className="inline-check">
              <input type="checkbox" checked={breachedOnly} onChange={(e) => setBreachedOnly(e.target.checked)} />
              SLA breached only
            </label>
          </div>

          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>AMC</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>SLA status</th>
                  <th>Resolution due</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.loading ? (
                  <TableSkeleton cols={7} rows={4} />
                ) : rows.length === 0 ? (
                  <tr><td colSpan={7} className="center-note">No support tickets match these filters.</td></tr>
                ) : (
                  paged.rows.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.subject}</div>
                        <div className="muted small mono">{t.ticket_no} · {t.category}</div>
                      </td>
                      <td>
                        {t.amc ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <Link className="mono small" to={`/amc/${t.amc.id}`}>
                              {t.amc.amc_no || t.amc.id.slice(0, 8)}
                            </Link>
                            <div><AmcCoverageBadge amc={t.amc} /></div>
                          </div>
                        ) : (
                          <span className="muted small">—</span>
                        )}
                      </td>
                      <td>{t.priority}</td>
                      <td><StatusBadge status={t.status === 'closed' || t.status === 'verified' ? 'done' : t.status} label={t.status.replace('_', ' ')} /></td>
                      <td><StatusBadge status={t.sla_status === 'breached' ? 'failed' : t.sla_status === 'at_risk' ? 'escalated' : 'active'} label={t.sla_status.replace('_', ' ')} /></td>
                      <td className="small muted">{formatDateTime(t.sla_resolution_due_at)}</td>
                      <td>
                        <button type="button" className="btn secondary small-btn" onClick={() => setSelectedId(t.id === selectedId ? null : t.id)}>
                          {selectedId === t.id ? 'Close' : 'Open'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pager {...paged.pagerProps} />

          {selectedId && detail.data && (
            <TicketDetailPanel orgId={orgId} user={user} ticket={detail.data} canWrite={canWrite} onClose={() => setSelectedId(null)} onChanged={refresh} onError={setError} />
          )}
        </>
      )}

      {creating && (
        <CreateTicketDialog
          orgId={orgId}
          initialCustomerId={initialCustomerId}
          initialAmcId={initialAmcId}
          onClose={() => setCreating(false)}
          onSaved={(created) => {
            setCreating(false)
            setSelectedId(created.id)
            refresh()
          }}
        />
      )}
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div className="panel" style={{ minWidth: 120 }}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
    </div>
  )
}

function TicketDetailPanel({ orgId, user, ticket, canWrite, onClose, onChanged, onError }) {
  const canReadKb = hasAccess(user, ACCESS.knowledge)
  const [busy, setBusy] = useState(false)
  const [reply, setReply] = useState('')
  const [internal, setInternal] = useState(false)
  const [internalKbTitle, setInternalKbTitle] = useState(null)
  const [resolutionNote, setResolutionNote] = useState('')

  async function act(fn) {
    setBusy(true)
    onError(null)
    try {
      await fn()
      onChanged()
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div className="page-head" style={{ marginBottom: 8 }}>
        <div>
          <h2 style={{ margin: 0 }}>{ticket.subject} <span className="muted small mono">({ticket.ticket_no})</span></h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Status: <strong>{ticket.status.replace('_', ' ')}</strong> · SLA: {ticket.sla_status.replace('_', ' ')}
            {ticket.escalation_level > 0 ? ` · Escalation level ${ticket.escalation_level}` : ''}
            {ticket.amc && (
              <>
                {' · AMC '}
                <Link className="mono" to={`/amc/${ticket.amc.id}`}>{ticket.amc.amc_no || ticket.amc.id.slice(0, 8)}</Link>{' '}
                <AmcCoverageBadge amc={ticket.amc} />
              </>
            )}
          </p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={onClose}>Close</button>
      </div>

      {ticket.description && <p className="small">{ticket.description}</p>}

      {canWrite && (
        <div className="row-actions" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
          {!ticket.assignee_user_id && user?.id && (
            <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => act(() => supportApi.assign(orgId, ticket.id, { assignee_user_id: user.id }))}>
              Assign to me
            </button>
          )}
          {!['resolved', 'verified', 'closed'].includes(ticket.status) && (
            <>
              <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => act(() => supportApi.escalate(orgId, ticket.id, {}))}>
                Escalate
              </button>
              <input placeholder="Resolution note" value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)} />
              <button type="button" className="btn small-btn" disabled={busy} onClick={() => act(() => supportApi.resolve(orgId, ticket.id, { resolution_note: resolutionNote || null }))}>
                Resolve
              </button>
            </>
          )}
          {['resolved', 'verified'].includes(ticket.status) && (
            <button type="button" className="btn small-btn" disabled={busy} onClick={() => act(() => supportApi.close(orgId, ticket.id))}>Close ticket</button>
          )}
          {['resolved', 'verified', 'closed'].includes(ticket.status) && (
            <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => act(() => supportApi.reopen(orgId, ticket.id))}>Reopen</button>
          )}
        </div>
      )}

      <h3 style={{ fontSize: 14, margin: '8px 0' }}>Comments ({ticket.comments.length})</h3>
      {ticket.comments.map((c) => (
        <div key={c.id} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
          <strong>{c.author_name || 'User'}</strong> {c.is_internal && <span className="muted">(internal)</span>} · <span className="muted">{formatDateTime(c.created_at)}</span>
          <div>{c.body}</div>
        </div>
      ))}

      {canWrite && (
        <form
          style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}
          onSubmit={(e) => {
            e.preventDefault()
            if (!reply.trim()) return
            if (internalKbTitle && !internal) {
              onError(new Error(`"${internalKbTitle}" is for internal staff only — tick Internal before posting.`))
              return
            }
            act(async () => {
              await supportApi.addComment(orgId, ticket.id, { body: reply.trim(), is_internal: internal })
              setReply('')
              setInternalKbTitle(null)
            })
          }}
        >
          <textarea
            rows={3}
            placeholder="Add reply or internal note…"
            value={reply}
            onChange={(e) => {
              const val = e.target.value
              setReply(val)
              if (!val.trim()) setInternalKbTitle(null)
            }}
            style={{ flex: 1, minWidth: 240 }}
          />
          <label className="inline-check">
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
            Internal
          </label>
          <button className="btn secondary small-btn" disabled={busy || !reply.trim()}>Post</button>
        </form>
      )}

      {canReadKb && (
        <TicketKnowledgePanel
          orgId={orgId}
          user={user}
          ticket={ticket}
          canWriteSupport={canWrite}
          isInternalReply={internal}
          onInsertReply={(article, { asInternal }) => {
            if (asInternal) setInternal(true)
            if (article.audience !== 'customer') setInternalKbTitle(article.title)
            setReply((prev) => appendArticleToReply(prev, article))
          }}
          onChanged={onChanged}
          onError={onError}
        />
      )}
    </div>
  )
}

function SlaPoliciesPanel({ orgId, policies, loading, canWrite, onSaved, onError }) {
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)

  const current = draft ?? (policies.length > 0 ? policies : PRIORITIES.map((p) => ({
    priority: p,
    response_hours: p === 'critical' ? 1 : p === 'high' ? 4 : p === 'medium' ? 8 : 24,
    resolution_hours: p === 'critical' ? 4 : p === 'high' ? 24 : p === 'medium' ? 48 : 120,
  })))

  const updateRow = (priority, field, val) => {
    setDraft(current.map((r) => (r.priority === priority ? { ...r, [field]: Number(val) } : r)))
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    onError(null)
    try {
      await supportApi.replaceSlaPolicies(orgId, current.map((r) => ({ priority: r.priority, response_hours: Number(r.response_hours), resolution_hours: Number(r.resolution_hours) })))
      setDraft(null)
      onSaved()
    } catch (err) {
      onError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="panel" onSubmit={save} style={{ overflowX: 'auto' }}>
      <table>
        <thead><tr><th>Priority</th><th>First response (hours)</th><th>Resolution target (hours)</th></tr></thead>
        <tbody>
          {loading ? <TableSkeleton cols={3} rows={4} /> : current.map((r) => (
            <tr key={r.priority}>
              <td style={{ fontWeight: 600 }}>{r.priority}</td>
              <td><input type="number" min="1" max="720" disabled={!canWrite} value={r.response_hours} onChange={(e) => updateRow(r.priority, 'response_hours', e.target.value)} /></td>
              <td><input type="number" min="1" max="2160" disabled={!canWrite} value={r.resolution_hours} onChange={(e) => updateRow(r.priority, 'resolution_hours', e.target.value)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {canWrite && (
        <div className="row-actions" style={{ marginTop: 12 }}>
          <button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Save SLA targets'}</button>
        </div>
      )}
    </form>
  )
}

function CreateTicketDialog({ orgId, initialCustomerId = '', initialAmcId = '', onClose, onSaved }) {
  const { user } = useAuth()
  const canReadCustomers = hasAccess(user, ACCESS.customers)
  const canReadAmcs = hasAccess(user, ACCESS.amcs)

  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('general')
  const [priority, setPriority] = useState('medium')
  const [clientId, setClientId] = useState(initialCustomerId)
  const [amcId, setAmcId] = useState(initialAmcId)
  const [contactEmail, setContactEmail] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const { data: customers } = useLookup(
    ['customers', orgId, 'all'],
    ({ signal }) => customersApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadCustomers) },
  )
  const { data: clientAmcs } = useQuery(
    ['amcs', orgId, 'ticket-picker', clientId],
    ({ signal }) => amcsApi.list(orgId, { client_id: clientId, limit: 100 }, { signal }),
    { enabled: Boolean(orgId && canReadAmcs && clientId) },
  )
  const { data: coveragePreview } = useQuery(
    ['amc-coverage-preview', orgId, amcId, priority],
    ({ signal }) => amcsApi.coverage(orgId, amcId, { priority, counted_by: 'tickets' }, { signal }).catch(() => null),
    { enabled: Boolean(orgId && canReadAmcs && amcId) },
  )

  const selectableAmcs = (clientAmcs?.data || []).filter((a) => ['active', 'expiring'].includes(a.status) || a.id === amcId)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const created = await supportApi.create(orgId, {
        subject: subject.trim(),
        description: description.trim() || null,
        category: category.trim() || 'general',
        priority,
        client_id: clientId || null,
        amc_id: amcId || null,
        contact_email: contactEmail.trim() || null,
      })
      onSaved(created)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New support ticket" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="st-sub">Subject</label><input id="st-sub" required value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        {canReadCustomers && (
          <div className="field">
            <label htmlFor="st-client">Customer</label>
            <select
              id="st-client"
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value)
                setAmcId('')
              }}
            >
              <option value="">— Optional —</option>
              {(customers ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
        {canReadAmcs && clientId && (
          <div className="field">
            <label htmlFor="st-amc">AMC</label>
            <select id="st-amc" value={amcId} onChange={(e) => setAmcId(e.target.value)}>
              <option value="">— No AMC linked —</option>
              {selectableAmcs.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.amc_no} · {a.plan.name} ({a.status})
                </option>
              ))}
            </select>
            {amcId && coveragePreview && (
              <div style={{ marginTop: 6 }}>
                <AmcCoverageBadge amc={coveragePreview} />
                {coveragePreview.service_level && coveragePreview.covered && (
                  <span className="muted small" style={{ marginLeft: 8 }}>
                    SLA: {coveragePreview.service_level.response_hours}h response / {coveragePreview.service_level.resolution_hours}h resolution
                  </span>
                )}
              </div>
            )}
          </div>
        )}
        <div className="field"><label htmlFor="st-desc">Description</label><textarea id="st-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div className="field"><label htmlFor="st-cat">Category</label><input id="st-cat" value={category} onChange={(e) => setCategory(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="st-pri">Priority</label>
          <select id="st-pri" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="st-mail">Contact email (optional)</label><input id="st-mail" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} /></div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create ticket'}</button>
        </div>
      </form>
    </Dialog>
  )
}
