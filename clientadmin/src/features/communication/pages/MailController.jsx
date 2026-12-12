import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import MailErrorBanner from '@/features/communication/components/MailErrorBanner.jsx'
import SentMailPanel from '@/features/communication/components/SentMailPanel.jsx'
import { mailAccountsApi } from '@/features/communication/mailApi.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

const SMTP_PORTS = [587, 465, 25, 2525]
const ENCRYPTIONS = [
  ['tls', 'STARTTLS (tls)'],
  ['ssl', 'SSL/TLS (ssl)'],
  ['none', 'None (unencrypted)'],
]

export default function MailController() {
  const { orgId } = useActiveOrg()
  const { user } = useAuth()
  const canSeeSentLog = hasAccess(user, ACCESS.allSentMail)

  const [tab, setTab] = useState('accounts')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null)
  const [testing, setTesting] = useState(null)
  const [assigning, setAssigning] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)

  const paging = useNumberedPaging()
  const { page, limit } = paging

  const accountsQuery = useQuery(
    ['mail-accounts', orgId, { page, limit }],
    (o) => mailAccountsApi.list(orgId, { page, limit }, o),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = accountsQuery.data?.data ?? []

  async function act(id, fn) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      invalidate(['mail-accounts', orgId])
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
          <h1>Mail accounts</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Configure outgoing SMTP accounts, choose who may send from each address, and audit sent email for {orgId ? 'the selected company' : 'your company'}.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => paging.reset()} />
          <button type="button" className="btn" onClick={() => setCreating(true)}>+ Add mail account</button>
        </div>
      </div>

      {canSeeSentLog && (
        <div className="version-tabs" role="tablist" aria-label="Mail controller views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'accounts'}
            className={`version-tab${tab === 'accounts' ? ' active' : ''}`}
            onClick={() => setTab('accounts')}
          >
            Mail accounts
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sent'}
            className={`version-tab${tab === 'sent' ? ' active' : ''}`}
            onClick={() => setTab('sent')}
          >
            All sent email
          </button>
        </div>
      )}

      {tab === 'sent' && canSeeSentLog ? (
        <SentMailPanel orgId={orgId} scope="all" accounts={rows} />
      ) : (
        <>
          <MailErrorBanner error={error || accountsQuery.error} onRetry={accountsQuery.reload} />

          {!accountsQuery.loading &&
            !accountsQuery.error &&
            rows.length > 0 &&
            page === 1 &&
            !accountsQuery.data?.page?.has_more &&
            !rows.some((a) => a.is_default && a.status === 'active') && (
              <div className="alert info" role="status">
                No default account. Invitations and password resets go out from the server address, and only people assigned to an account can email proposals, quotations and contracts. Make one account the default.
              </div>
            )}

          <div className={`panel${accountsQuery.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>From</th>
                  <th>Server</th>
                  <th>Status</th>
                  <th>Default</th>
                  <th>Users</th>
                  <th>Last test</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {accountsQuery.loading ? (
                  <TableSkeleton cols={8} rows={4} />
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="center-note">
                      No mail accounts yet — without one, invitations and password resets use the server address and proposals, quotations and contracts can&apos;t be emailed until you add an account and make it the default or assign users.
                    </td>
                  </tr>
                ) : (
                  rows.map((acc) => {
                    const userCount = acc.users?.length ?? 0
                    return (
                      <tr key={acc.id}>
                        <td>
                          <div style={{ fontWeight: 500 }}>{acc.name}</div>
                          {acc.description && <div className="muted small">{acc.description}</div>}
                        </td>
                        <td className="small">
                          <div>{acc.from_name} &lt;{acc.from_address}&gt;</div>
                          {acc.reply_to && <div className="muted small">Reply-To: {acc.reply_to}</div>}
                        </td>
                        <td className="small">
                          <div className="mono">{acc.host}:{acc.port}</div>
                          <div className="muted small">
                            {acc.encryption.toUpperCase()}
                            {acc.username ? ` · ${acc.username}` : ''}
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={acc.status === 'active' ? 'active' : 'paused'} label={acc.status} />
                        </td>
                        <td>
                          {acc.is_default ? <StatusBadge status="active" label="Default" /> : <span className="muted small">—</span>}
                        </td>
                        <td className="small">
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            disabled={busyId === acc.id}
                            onClick={() => setAssigning(acc)}
                          >
                            {userCount} user{userCount === 1 ? '' : 's'}
                          </button>
                        </td>
                        <td className="small">
                          {acc.last_test_ok == null ? (
                            <span className="muted">Never tested</span>
                          ) : (
                            <>
                              <div>
                                <StatusBadge
                                  status={acc.last_test_ok ? 'active' : 'failed'}
                                  label={acc.last_test_ok ? 'OK' : 'Failed'}
                                />
                              </div>
                              {acc.last_test_error && (
                                <div className="muted small" style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={acc.last_test_error}>
                                  {acc.last_test_error}
                                </div>
                              )}
                              <div className="muted small">{formatDateTime(acc.last_tested_at)}</div>
                            </>
                          )}
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busyId === acc.id}
                              onClick={() => setTesting(acc)}
                            >
                              Test
                            </button>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busyId === acc.id}
                              onClick={() => setAssigning(acc)}
                            >
                              Assign users
                            </button>
                            {!acc.is_default && acc.status === 'active' && (
                              <button
                                type="button"
                                className="btn secondary small-btn"
                                disabled={busyId === acc.id}
                                onClick={() => act(acc.id, () => mailAccountsApi.update(orgId, acc.id, { is_default: true }))}
                              >
                                Set default
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busyId === acc.id}
                              onClick={() =>
                                act(acc.id, () =>
                                  mailAccountsApi.update(orgId, acc.id, { status: acc.status === 'active' ? 'paused' : 'active' }),
                                )
                              }
                            >
                              {acc.status === 'active' ? 'Pause' : 'Resume'}
                            </button>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busyId === acc.id}
                              onClick={() => setEditing(acc)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busyId === acc.id}
                              onClick={() => {
                                if (!window.confirm(`Delete mail account "${acc.name}"? Sent mail records will remain in the log.`)) return
                                act(acc.id, () => mailAccountsApi.remove(orgId, acc.id))
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          <Pager {...paging.pagerProps(accountsQuery.data)} disabled={accountsQuery.refreshing} />
        </>
      )}

      {creating && (
        <AccountDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            invalidate(['mail-accounts', orgId])
          }}
        />
      )}

      {editing && (
        <AccountDialog
          orgId={orgId}
          existing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            invalidate(['mail-accounts', orgId])
          }}
        />
      )}

      {testing && (
        <TestAccountDialog
          orgId={orgId}
          account={testing}
          onClose={() => setTesting(null)}
        />
      )}

      {assigning && (
        <AssignUsersDialog
          orgId={orgId}
          account={assigning}
          onClose={() => setAssigning(null)}
          onSaved={() => {
            setAssigning(null)
            invalidate(['mail-accounts', orgId])
          }}
        />
      )}
    </div>
  )
}

function AccountDialog({ orgId, existing, onClose, onSaved }) {
  const [name, setName] = useState(existing?.name || '')
  const [description, setDescription] = useState(existing?.description || '')
  const [fromName, setFromName] = useState(existing?.from_name || '')
  const [fromAddress, setFromAddress] = useState(existing?.from_address || '')
  const [replyTo, setReplyTo] = useState(existing?.reply_to || '')
  const [host, setHost] = useState(existing?.host || '')
  const [port, setPort] = useState(String(existing?.port || 587))
  const [encryption, setEncryption] = useState(existing?.encryption || 'tls')
  const [username, setUsername] = useState(existing?.username || '')
  // Never prefill a saved password; leave empty unless the user types a new one or chooses to clear it.
  const [password, setPassword] = useState('')
  const [removePassword, setRemovePassword] = useState(false)
  const [isDefault, setIsDefault] = useState(Boolean(existing?.is_default))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const body = {
      name: name.trim(),
      description: description.trim() || null,
      from_name: fromName.trim(),
      from_address: fromAddress.trim(),
      reply_to: replyTo.trim() || null,
      host: host.trim(),
      port: Number(port),
      encryption,
      username: username.trim() || null,
      is_default: isDefault,
    }
    if (existing) {
      if (removePassword) body.password = null
      else if (password !== '') body.password = password
    } else {
      body.password = password !== '' ? password : null
    }
    try {
      await (existing ? mailAccountsApi.update(orgId, existing.id, body) : mailAccountsApi.create(orgId, body))
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={existing ? `Edit ${existing.name}` : 'Add mail account'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <MailErrorBanner error={error} />
        <div className="field">
          <label htmlFor="mc-name">Account name *</label>
          <input id="mc-name" required maxLength={100} placeholder="Sales desk, Support, Billing…" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="mc-desc">Description (optional)</label>
          <input id="mc-desc" maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div className="field">
            <label htmlFor="mc-from-name">From name *</label>
            <input id="mc-from-name" required maxLength={255} placeholder="Acme Sales" value={fromName} onChange={(e) => setFromName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mc-from-addr">From email address *</label>
            <input id="mc-from-addr" type="email" required maxLength={255} placeholder="sales@acme.com" value={fromAddress} onChange={(e) => setFromAddress(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="mc-reply-to">Reply-To (optional)</label>
          <input id="mc-reply-to" type="email" maxLength={255} placeholder="replies@acme.com" value={replyTo} onChange={(e) => setReplyTo(e.target.value)} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.2fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="mc-host">SMTP host *</label>
            <input id="mc-host" required maxLength={255} placeholder="smtp.example.com" value={host} onChange={(e) => setHost(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mc-port">Port *</label>
            <select id="mc-port" value={port} onChange={(e) => setPort(e.target.value)}>
              {SMTP_PORTS.map((p) => (
                <option key={p} value={String(p)}>{p}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="mc-enc">Encryption *</label>
            <select id="mc-enc" value={encryption} onChange={(e) => setEncryption(e.target.value)}>
              {ENCRYPTIONS.map(([val, label]) => (
                <option key={val} value={val}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div className="field">
            <label htmlFor="mc-user">SMTP username</label>
            <input id="mc-user" autoComplete="off" maxLength={255} value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mc-pass">SMTP password</label>
            <input
              id="mc-pass"
              type="password"
              autoComplete="new-password"
              maxLength={500}
              disabled={removePassword}
              placeholder={existing ? 'Leave blank to keep the saved password' : 'Optional password / app password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {existing && (
              <>
                <div className="hint">{existing.has_password ? 'A password is saved on the server.' : 'No password is saved.'}</div>
                <label className="inline-check" style={{ marginTop: 6 }}>
                  <input
                    type="checkbox"
                    checked={removePassword}
                    onChange={(e) => {
                      const next = e.target.checked
                      setRemovePassword(next)
                      if (next) setPassword('')
                    }}
                  />
                  <span>Remove saved password</span>
                </label>
              </>
            )}
          </div>
        </div>
        <div className="field">
          <label className="inline-check">
            <input
              type="checkbox"
              checked={isDefault}
              disabled={existing?.status === 'paused'}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            <span>Make this the organization&apos;s default mail account</span>
          </label>
          {existing?.status === 'paused' && (
            <div className="hint">Resume this account before making it the default.</div>
          )}
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : existing ? 'Save changes' : 'Create account'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function TestAccountDialog({ orgId, account, onClose }) {
  const [to, setTo] = useState('')
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setRunning(true)
    setError(null)
    try {
      const res = await mailAccountsApi.test(orgId, account.id, to.trim() ? { to: to.trim() } : {})
      setResult(res)
      invalidate(['mail-accounts', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setRunning(false)
    }
  }

  return (
    <Dialog title={`Test ${account.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <MailErrorBanner error={error} />
        {result && (
          <div className={`alert ${result.ok ? 'success' : 'error'}`} role="status">
            <strong>{result.ok ? 'Connection succeeded' : 'Connection failed'}</strong>
            {result.error ? ` — ${result.error}` : ''}
            <div className="muted small" style={{ marginTop: 4 }}>{formatDateTime(result.tested_at)}</div>
          </div>
        )}
        <div className="field">
          <label htmlFor="mc-test-to">Send a test email to (optional)</label>
          <input
            id="mc-test-to"
            type="email"
            placeholder="Leave blank to check SMTP connection & login only"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={running}>Close</button>
          <button type="submit" className="btn" disabled={running} aria-busy={running}>
            {running ? 'Testing…' : to.trim() ? 'Send test email' : 'Run connection test'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function AssignUsersDialog({ orgId, account, onClose, onSaved }) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(() => new Set((account.users || []).map((u) => u.id)))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const usersQuery = useQuery(
    ['mail-assignable-users', orgId],
    (o) => mailAccountsApi.assignableUsers(orgId, o),
    { enabled: Boolean(orgId) },
  )
  const users = usersQuery.data?.data ?? []
  const q = search.trim().toLowerCase()
  const shown = q ? users.filter((u) => u.name.toLowerCase().includes(q)) : users

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await mailAccountsApi.setUsers(orgId, account.id, [...selected])
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Assign users · ${account.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <MailErrorBanner error={error || usersQuery.error} onRetry={usersQuery.reload} />
        <p className="muted small" style={{ marginTop: 0 }}>
          Chosen people can send from <strong>{account.from_address}</strong>. Administrators who manage mail accounts can use every active account automatically.
        </p>

        <div className="toolbar" style={{ marginBottom: 10 }}>
          <input
            type="search"
            aria-label="Search people"
            placeholder="Search people by name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1 }}
          />
          <button
            type="button"
            className="btn secondary small-btn"
            disabled={shown.length === 0}
            onClick={() => setSelected((prev) => new Set([...prev, ...shown.map((u) => u.id)]))}
          >
            Select shown
          </button>
          <button
            type="button"
            className="btn secondary small-btn"
            disabled={selected.size === 0}
            onClick={() => setSelected(new Set())}
          >
            Clear all
          </button>
        </div>

        <div className="muted small" style={{ marginBottom: 8 }}>
          {selected.size} selected
          {usersQuery.data?.has_more ? ' · Showing first page of active users.' : ''}
        </div>

        {usersQuery.loading ? (
          <PanelSkeleton />
        ) : shown.length === 0 ? (
          <p className="muted small">No matching active users.</p>
        ) : (
          <div style={{ display: 'grid', gap: 6, maxHeight: 300, overflowY: 'auto', padding: '4px 0', marginBottom: 16 }}>
            {shown.map((u) => (
              <label key={u.id} className="inline-check">
                <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
                <span>{u.name}</span>
              </label>
            ))}
          </div>
        )}

        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn" disabled={saving || usersQuery.loading} aria-busy={saving}>
            {saving ? 'Saving…' : 'Save users'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
