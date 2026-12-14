import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { infraApi } from '@/features/it-infra/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'

const RESOURCE_TYPES = ['domain', 'ssl_certificate', 'hosting', 'server', 'dns', 'cloud_service']
const TICKET_CATEGORIES = ['hardware', 'software', 'network', 'access', 'infra', 'other']
const PRIORITIES = ['low', 'medium', 'high', 'critical']

export default function ItInfra() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canRead = hasAccess(user, ACCESS.readItInfra)
  const canRequest = hasAccess(user, ACCESS.requestItInfra)
  const canWrite = hasAccess(user, ACCESS.manageItInfra)
  const [params, setParams] = useSearchParams()
  const tab = canRead && params.get('tab') === 'tickets' ? 'tickets' : canRead ? 'resources' : 'tickets'

  const [dialog, setDialog] = useState(null) // 'resource' | 'ticket' | 'renew' | 'resolve'
  const [activeItem, setActiveItem] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)

  const summary = useQuery(['infra-summary', orgId], (o) => infraApi.summary(orgId, o), { enabled: Boolean(orgId && canRead) })
  const alerts = useQuery(['infra-alerts', orgId], (o) => infraApi.alerts(orgId, 30, o), { enabled: Boolean(orgId && canRead) })
  const resources = useQuery(['infra-resources', orgId], (o) => infraApi.resources(orgId, {}, o), { enabled: Boolean(orgId && canRead && tab === 'resources') })
  const tickets = useQuery(['it-tickets', orgId], (o) => infraApi.tickets(orgId, {}, o), { enabled: Boolean(orgId && canRead && tab === 'tickets') })

  const refresh = () => {
    invalidate(['infra-summary', orgId])
    invalidate(['infra-alerts', orgId])
    invalidate(['infra-resources', orgId])
    invalidate(['it-tickets', orgId])
  }

  async function act(id, fn) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  const s = summary.data
  const alertRows = alerts.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>IT infrastructure & helpdesk</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Domains, SSL certificates, cloud services with expiry tracking, and internal IT support tickets.
            {' '}Its own tracker, separate from Tasks and customer Support desk.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canWrite && tab === 'resources' && <button type="button" className="btn" onClick={() => setDialog('resource')}>+ Infra resource</button>}
          {canRequest && <button type="button" className="btn secondary" onClick={() => setDialog('ticket')}>+ Raise IT ticket</button>}
        </div>
      </div>

      {notice && <div className="alert success">{notice}</div>}
      <ErrorBanner error={error || summary.error || resources.error || tickets.error} onRetry={refresh} />

      {!canRead ? (
        <div className="panel">
          <p style={{ marginTop: 0 }}>Need IT hardware, software access, or network help? Submit a helpdesk request below.</p>
          {canRequest && <button type="button" className="btn" onClick={() => setDialog('ticket')}>Raise IT helpdesk ticket</button>}
        </div>
      ) : (
        <>
          {s && (
            <div className="stat-row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
              <Stat label="Resources" value={s.resources_total} sub={`${s.active} active`} />
              <Stat label="Expiring soon" value={s.expiring_soon} />
              <Stat label="Expired" value={s.expired} />
              <Stat label="Open IT tickets" value={s.tickets_open} sub={`${s.tickets_total} total`} />
            </div>
          )}

          {alertRows.length > 0 && (
            <div className="alert warning" style={{ marginBottom: 16 }}>
              <strong>Upcoming or overdue expiries ({alertRows.length}):</strong>{' '}
              {alertRows.slice(0, 5).map((a) => `${a.name} (${a.days_remaining <= 0 ? 'expired' : `${a.days_remaining}d left`})`).join(' · ')}
            </div>
          )}

          <div className="version-tabs" role="tablist" style={{ marginBottom: 16 }}>
            <button type="button" role="tab" aria-selected={tab === 'resources'} className={`version-tab${tab === 'resources' ? ' active' : ''}`} onClick={() => setParams({}, { replace: true })}>Resources & renewals</button>
            <button type="button" role="tab" aria-selected={tab === 'tickets'} className={`version-tab${tab === 'tickets' ? ' active' : ''}`} onClick={() => setParams({ tab: 'tickets' }, { replace: true })}>IT helpdesk tickets</button>
          </div>

          {tab === 'resources' && (
            <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Resource</th><th>Type / Env</th><th>Host / Provider</th><th>Expires</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {resources.loading ? <TableSkeleton cols={6} rows={4} /> : (resources.data?.data ?? []).length === 0 ? (
                    <tr><td colSpan={6} className="center-note">No IT infrastructure resources tracked yet.</td></tr>
                  ) : resources.data.data.map((r) => (
                    <tr key={r.id}>
                      <td><div style={{ fontWeight: 600 }}>{r.name}</div><div className="muted small mono">{r.code}</div></td>
                      <td className="small">{r.resource_type.replace('_', ' ')} · {r.environment}</td>
                      <td className="small">{r.hostname_or_domain || r.provider_name || '—'}</td>
                      <td className="small">{r.expires_at ? formatDate(r.expires_at) : '—'}{r.auto_renew && <span className="muted"> (auto)</span>}</td>
                      <td><StatusBadge status={r.status === 'active' ? 'active' : r.status === 'expired' ? 'failed' : 'escalated'} label={r.status.replace('_', ' ')} /></td>
                      <td>
                        {canWrite && (
                          <button type="button" className="btn secondary small-btn" onClick={() => { setActiveItem(r); setDialog('renew') }}>
                            Renew
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'tickets' && (
            <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Ticket</th><th>Category</th><th>Priority</th><th>Status</th><th>Created</th><th /></tr></thead>
                <tbody>
                  {tickets.loading ? <TableSkeleton cols={6} rows={4} /> : (tickets.data?.data ?? []).length === 0 ? (
                    <tr><td colSpan={6} className="center-note">No IT helpdesk tickets yet.</td></tr>
                  ) : tickets.data.data.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.title}</div>
                        <div className="muted small mono">{t.ticket_no}</div>
                      </td>
                      <td>{t.category}</td>
                      <td>{t.priority}</td>
                      <td><StatusBadge status={t.status === 'closed' || t.status === 'resolved' ? 'done' : t.status} label={t.status.replaceAll('_', ' ')} /></td>
                      <td className="small muted">{formatDateTime(t.created_at)}</td>
                      <td>
                        {canWrite && (
                          <div className="row-actions">
                            {!t.assignee_user_id && user?.id && (
                              <button type="button" className="btn secondary small-btn" disabled={busyId === t.id} onClick={() => act(t.id, () => infraApi.assignTicket(orgId, t.id, user.id))}>Assign me</button>
                            )}
                            {!['resolved', 'closed'].includes(t.status) && (
                              <button type="button" className="btn small-btn" onClick={() => { setActiveItem(t); setDialog('resolve') }}>Resolve</button>
                            )}
                            {t.status === 'resolved' && (
                              <button type="button" className="btn secondary small-btn" disabled={busyId === t.id} onClick={() => act(t.id, () => infraApi.closeTicket(orgId, t.id))}>Close</button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {dialog === 'resource' && <CreateResourceDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }} />}
      {dialog === 'renew' && activeItem && <RenewDialog orgId={orgId} resource={activeItem} onClose={() => { setDialog(null); setActiveItem(null) }} onSaved={() => { setDialog(null); setActiveItem(null); refresh() }} />}
      {dialog === 'ticket' && (
        <CreateItTicketDialog
          orgId={orgId}
          onClose={() => setDialog(null)}
          onSaved={(created) => {
            setDialog(null)
            setNotice(`IT ticket ${created.ticket_no} submitted.`)
            if (canRead) refresh()
          }}
        />
      )}
      {dialog === 'resolve' && activeItem && <ResolveItTicketDialog orgId={orgId} ticket={activeItem} onClose={() => { setDialog(null); setActiveItem(null) }} onSaved={() => { setDialog(null); setActiveItem(null); refresh() }} />}
    </div>
  )
}

function Stat({ label, value, sub }) {
  return <div className="panel" style={{ minWidth: 120 }}><div className="stat-label">{label}</div><div className="stat-value">{value}</div>{sub && <div className="stat-sub">{sub}</div>}</div>
}

function CreateResourceDialog({ orgId, onClose, onSaved }) {
  const [name, setName] = useState('')
  const [resourceType, setResourceType] = useState('domain')
  const [host, setHost] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [autoRenew, setAutoRenew] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await infraApi.createResource(orgId, {
        name: name.trim(),
        resource_type: resourceType,
        hostname_or_domain: host.trim() || null,
        expires_at: expiresAt || null,
        auto_renew: autoRenew,
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New infrastructure resource" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="ir-n">Name</label><input id="ir-n" required value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="ir-t">Resource type</label>
          <select id="ir-t" value={resourceType} onChange={(e) => setResourceType(e.target.value)}>
            {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="ir-h">Domain / host</label><input id="ir-h" value={host} onChange={(e) => setHost(e.target.value)} /></div>
        <div className="field"><label htmlFor="ir-e">Expiry date</label><input id="ir-e" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></div>
        <label className="inline-check" style={{ marginBottom: 12 }}><input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} /> Auto-renew enabled</label>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create'}</button></div>
      </form>
    </Dialog>
  )
}

function RenewDialog({ orgId, resource, onClose, onSaved }) {
  const [expiresAt, setExpiresAt] = useState(resource.expires_at || todayIso())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await infraApi.renewResource(orgId, resource.id, { expires_at: expiresAt })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Renew ${resource.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="rn-d">New expiry date</label><input id="rn-d" type="date" required value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Renewing…' : 'Renew'}</button></div>
      </form>
    </Dialog>
  )
}

function CreateItTicketDialog({ orgId, onClose, onSaved }) {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('hardware')
  const [priority, setPriority] = useState('medium')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      onSaved(await infraApi.createTicket(orgId, { title: title.trim(), category, priority, description: description.trim() || null }))
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="Raise IT helpdesk ticket" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="it-t">Summary</label><input id="it-t" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="it-c">Category</label>
          <select id="it-c" value={category} onChange={(e) => setCategory(e.target.value)}>
            {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="it-p">Priority</label>
          <select id="it-p" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="it-d">Details</label><textarea id="it-d" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Submitting…' : 'Submit ticket'}</button></div>
      </form>
    </Dialog>
  )
}

function ResolveItTicketDialog({ orgId, ticket, onClose, onSaved }) {
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await infraApi.resolveTicket(orgId, ticket.id, notes.trim())
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Resolve ${ticket.ticket_no}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="it-res">Resolution notes</label><textarea id="it-res" required rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Mark resolved'}</button></div>
      </form>
    </Dialog>
  )
}
