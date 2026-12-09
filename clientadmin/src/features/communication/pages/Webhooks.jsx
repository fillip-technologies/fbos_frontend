import { useState } from 'react'
import { WEBHOOK_EVENTS, webhooksApi } from '@/features/communication/webhooksApi.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

export default function Webhooks() {
  const { orgId } = useActiveOrg()
  const subs = useQuery(['webhook-subscriptions', orgId], (o) => webhooksApi.list(orgId, {}, o), { enabled: Boolean(orgId) })

  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null)
  const [revealedSecret, setRevealedSecret] = useState(null) // { url, secret, reason }
  const [testResult, setTestResult] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)

  const rows = subs.data?.data ?? []

  async function act(id, fn) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      invalidate(['webhook-subscriptions', orgId])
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
          <h1>Webhooks</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Tell another system (Zapier, Make, n8n or your own server) when something happens in {orgId ? 'the selected company' : 'your company'}, such as a lead assigned or a quotation approved. Paste its URL, pick the events, then press Test.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          <button type="button" className="btn" onClick={() => setCreating(true)}>+ Add webhook</button>
        </div>
      </div>

      {revealedSecret && (
        <div className="alert success" role="status">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <strong>Signing secret ({revealedSecret.reason}) for {revealedSecret.url}</strong>
              <p className="small" style={{ margin: '4px 0' }}>
                Copy this secret now — it is masked once you leave or refresh this page.
              </p>
              <code className="mono">{revealedSecret.secret}</code>
            </div>
            <div className="row-actions">
              <button type="button" className="btn secondary small-btn" onClick={() => navigator.clipboard?.writeText(revealedSecret.secret)}>
                Copy
              </button>
              <button type="button" className="btn secondary small-btn" onClick={() => setRevealedSecret(null)}>Dismiss</button>
            </div>
          </div>
        </div>
      )}

      {testResult && (
        <div className={`alert ${testResult.delivered ? 'success' : 'error'}`} role="status">
          <strong>Test delivery {testResult.delivered ? 'succeeded' : 'failed'}</strong>
          {testResult.status_code ? ` (HTTP ${testResult.status_code})` : ''}
          {testResult.error ? ` — ${testResult.error}` : ''}
          <span className="muted small"> · {formatDateTime(testResult.sent_at)}</span>
        </div>
      )}

      <ErrorBanner error={error || subs.error} onRetry={subs.reload} />

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Endpoint</th>
              <th>Events</th>
              <th>Signing secret</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {subs.loading ? (
              <TableSkeleton cols={5} rows={3} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="center-note">No webhook subscriptions yet.</td></tr>
            ) : (
              rows.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="mono small" style={{ wordBreak: 'break-all' }}>{s.url}</div>
                    {s.description && <div className="muted small">{s.description}</div>}
                  </td>
                  <td className="small">
                    <div className="chips">
                      {s.event_types.map((ev) => <span key={ev} className="chip">{ev}</span>)}
                    </div>
                  </td>
                  <td className="mono small">{s.secret}</td>
                  <td><StatusBadge status={s.status === 'active' ? 'active' : 'paused'} label={s.status} /></td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn secondary small-btn"
                        disabled={busyId === s.id}
                        onClick={() => act(s.id, async () => {
                          setTestResult(await webhooksApi.test(orgId, s.id))
                        })}
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        className="btn secondary small-btn"
                        disabled={busyId === s.id}
                        onClick={() => act(s.id, () => webhooksApi.update(orgId, s.id, { status: s.status === 'active' ? 'paused' : 'active' }))}
                      >
                        {s.status === 'active' ? 'Pause' : 'Resume'}
                      </button>
                      <button type="button" className="btn secondary small-btn" disabled={busyId === s.id} onClick={() => setEditing(s)}>
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn secondary small-btn"
                        disabled={busyId === s.id}
                        onClick={() => {
                          if (!window.confirm('Rotate the signing secret? Existing integrations must update to the new secret.')) return
                          act(s.id, async () => {
                            const updated = await webhooksApi.rotateSecret(orgId, s.id)
                            setRevealedSecret({ url: updated.url, secret: updated.secret, reason: 'rotated' })
                          })
                        }}
                      >
                        Rotate secret
                      </button>
                      <button
                        type="button"
                        className="btn secondary small-btn"
                        disabled={busyId === s.id}
                        onClick={() => {
                          if (!window.confirm(`Delete webhook subscription to ${s.url}?`)) return
                          act(s.id, () => webhooksApi.remove(orgId, s.id))
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {creating && (
        <WebhookDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onSaved={(created) => {
            setCreating(false)
            setRevealedSecret({ url: created.url, secret: created.secret, reason: 'created' })
            invalidate(['webhook-subscriptions', orgId])
          }}
        />
      )}

      {editing && (
        <WebhookDialog
          orgId={orgId}
          existing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            invalidate(['webhook-subscriptions', orgId])
          }}
        />
      )}
    </div>
  )
}

const KNOWN_EVENTS = new Set(WEBHOOK_EVENTS.map((ev) => ev.code))

function WebhookDialog({ orgId, existing, onClose, onSaved }) {
  const [url, setUrl] = useState(existing?.url || '')
  const [description, setDescription] = useState(existing?.description || '')
  const [selected, setSelected] = useState(() => new Set(existing?.event_types || ['*']))
  const [customEvents, setCustomEvents] = useState(() =>
    (existing?.event_types || []).filter((e) => e !== '*' && !KNOWN_EVENTS.has(e)).join(', '),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const toggle = (ev) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(ev)) next.delete(ev)
      else next.add(ev)
      return next
    })
  }

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const extras = customEvents.split(',').map((s) => s.trim()).filter(Boolean)
    const event_types = Array.from(new Set([...selected, ...extras]))
    try {
      const body = { url: url.trim(), description: description.trim() || null, event_types }
      const saved = existing ? await webhooksApi.update(orgId, existing.id, body) : await webhooksApi.create(orgId, body)
      onSaved(saved)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={existing ? 'Edit webhook subscription' : 'Add webhook subscription'} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field">
          <label htmlFor="wh-url">Endpoint URL</label>
          <input id="wh-url" type="url" placeholder="https://hooks.example.com/fbos" required value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="wh-desc">Description (optional)</label>
          <input id="wh-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label>Events</label>
          <div className="hint">Pick &ldquo;All events&rdquo; to receive everything, including events added later.</div>
          <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            {[{ code: '*', label: 'All events' }, ...WEBHOOK_EVENTS].map((ev) => (
              <label key={ev.code} className="inline-check">
                <input type="checkbox" checked={selected.has(ev.code)} onChange={() => toggle(ev.code)} />
                <span>{ev.label}</span>
                {ev.code !== '*' && <span className="mono small muted">{ev.code}</span>}
              </label>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="wh-custom">Other event names (comma-separated, optional)</label>
          <input id="wh-custom" placeholder="Exact event names only" value={customEvents} onChange={(e) => setCustomEvents(e.target.value)} />
        </div>
        <details className="small">
          <summary>What your endpoint receives</summary>
          <p className="muted">
            A <code>POST</code> with a JSON body <code>{'{ id, event, organization_id, subscription_id, sent_at, data }'}</code> and the
            headers <code>X-FBOS-Event</code> (the event name), <code>X-FBOS-Delivery</code> (a unique id) and{' '}
            <code>X-FBOS-Signature</code> (<code>sha256=</code> and the HMAC-SHA256 of the raw body, keyed with this
            webhook&rsquo;s signing secret). Compute the same HMAC on your side and compare before trusting the body.
            Answer within 5 seconds with a 2xx status. Use <strong>Test</strong> after saving to send a sample.
          </p>
        </details>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Saving…' : existing ? 'Save changes' : 'Create webhook'}</button>
        </div>
      </form>
    </Dialog>
  )
}
