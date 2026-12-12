import { useCallback, useEffect, useRef, useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import {
  EVENT_LABELS,
  KIND_LABELS,
  LEVEL_LABELS,
  SCOPE_LABELS,
  VAULT_LEVELS,
  invalidateVault,
  safeHttpUrl,
  vaultApi,
} from '@/features/vault/api.js'
import SecretForm from '@/features/vault/components/SecretForm.jsx'
import { VaultAccessBadge } from '@/features/vault/components/SecretList.jsx'
import useVaultLookups from '@/features/vault/components/useVaultLookups.js'
import '@/features/vault/vault.css'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDateTime } from '@/shared/utils/format.js'

const REVEAL_TTL_SECONDS = 30
const BREAK_GLASS_MIN_REASON = 10

export default function SecretDrawer({ orgId, secretId, initialData = null, onClose, onChanged }) {
  const { user: me } = useAuth()
  const lookups = useVaultLookups(orgId)
  const canWritePerm = hasAccess(me, ACCESS.vaultWrite)
  const canManagePerm = hasAccess(me, ACCESS.vaultManage)

  const [tab, setTab] = useState('details')
  const [editing, setEditing] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [actionError, setActionError] = useState(null)

  // Ephemeral decrypted state — NEVER placed into useQuery cache or storage.
  const [revealed, setRevealed] = useState(null)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [reason, setReason] = useState('')
  const [revealing, setRevealing] = useState(false)
  const [revealError, setRevealError] = useState(null)
  const [copiedKey, setCopiedKey] = useState(null)

  const clipboardTimerRef = useRef(null)
  const copiedStatusTimerRef = useRef(null)

  const detailQuery = useQuery(
    ['vault-secret', orgId, secretId],
    ({ signal }) => vaultApi.get(orgId, secretId, { signal }),
    { enabled: Boolean(orgId && secretId) }
  )
  const secret = detailQuery.data || initialData

  const canManageSection = Boolean(secret && (secret.my_level === 'manage' || canManagePerm))
  const canEdit = Boolean(secret && !secret.archived_at && canWritePerm && (secret.my_level === 'edit' || secret.my_level === 'manage'))
  const canArchive = Boolean(secret && !secret.archived_at && canWritePerm && secret.my_level === 'manage')
  const isBreakGlass = Boolean(secret && secret.my_level === null && canManagePerm)
  const canRevealCurrent = Boolean(secret && !secret.archived_at && (secret.my_level !== null || isBreakGlass))

  const clearRevealed = useCallback(() => {
    setRevealed(null)
    setSecondsLeft(0)
    setRevealError(null)
  }, [])

  // Clear decrypted payload when switching secrets or unmounting.
  useEffect(() => {
    setTab('details')
    setEditing(false)
    setConfirmArchive(false)
    setActionError(null)
    setReason('')
    clearRevealed()
  }, [secretId, clearRevealed])

  useEffect(() => () => {
    clearTimeout(clipboardTimerRef.current)
    clearTimeout(copiedStatusTimerRef.current)
  }, [])

  // Auto-hide countdown after reveal (30s).
  useEffect(() => {
    if (secondsLeft <= 0) {
      if (revealed) setRevealed(null)
      return undefined
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft, revealed])

  const handleClose = useCallback(() => {
    clearRevealed()
    setReason('')
    onClose()
  }, [clearRevealed, onClose])

  // Close drawer on Escape.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !editing) handleClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, handleClose])

  async function copyValue(key, value) {
    if (!value) return
    clearTimeout(clipboardTimerRef.current)
    clearTimeout(copiedStatusTimerRef.current)
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value)
      }
      setCopiedKey(key)
      copiedStatusTimerRef.current = setTimeout(() => {
        setCopiedKey((cur) => (cur === key ? null : cur))
      }, 3000)
      clipboardTimerRef.current = setTimeout(() => {
        if (!navigator.clipboard?.readText || !navigator.clipboard?.writeText) return
        navigator.clipboard
          .readText()
          .then((current) => {
            if (current === value) return navigator.clipboard.writeText('')
            return undefined
          })
          .catch(() => {})
      }, REVEAL_TTL_SECONDS * 1000)
    } catch {
      setCopiedKey(null)
    }
  }

  async function handleReveal(version = null) {
    if (!secret) return
    setRevealing(true)
    setRevealError(null)
    try {
      const body = {}
      if (isBreakGlass) body.reason = reason.trim()
      if (version !== null) body.version = version
      const res = await vaultApi.reveal(orgId, secret.id, body)
      setRevealed(res)
      setSecondsLeft(REVEAL_TTL_SECONDS)
      if (isBreakGlass) setReason('')
      invalidateVault(orgId, secret.id)
    } catch (err) {
      setRevealError(err)
    } finally {
      setRevealing(false)
    }
  }

  async function handleArchive() {
    if (!secret) return
    setArchiving(true)
    setActionError(null)
    try {
      await vaultApi.archive(orgId, secret.id)
      clearRevealed()
      invalidateVault(orgId, secret.id)
      onChanged?.()
      handleClose()
    } catch (err) {
      setActionError(err)
      setArchiving(false)
    }
  }

  const trimmedReasonLen = reason.trim().length

  return (
    <div className="vault-drawer-wrap" role="dialog" aria-modal="true" aria-label={secret?.name || 'Secret details'}>
      <button type="button" className="vault-drawer-shade" aria-label="Close" onClick={handleClose} />
      <aside className="vault-drawer">
        <div className="vault-drawer-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2>{secret?.name || 'Credential'}</h2>
              {secret?.archived_at && <span className="badge archived">Archived</span>}
              {secret && <VaultAccessBadge level={secret.my_level} canManage={canManagePerm} />}
            </div>
            {secret && (
              <div className="muted small" style={{ marginTop: 4 }}>
                {KIND_LABELS[secret.kind] || secret.kind} · {SCOPE_LABELS[secret.scope] || secret.scope} · v{secret.current_version ?? 1}
              </div>
            )}
          </div>
          <div className="row-actions" style={{ flexShrink: 0 }}>
            {canEdit && (
              <button type="button" className="btn secondary small-btn" onClick={() => setEditing(true)}>
                Edit
              </button>
            )}
            {canArchive && !confirmArchive && (
              <button type="button" className="btn danger-outline small-btn" onClick={() => setConfirmArchive(true)}>
                Archive
              </button>
            )}
            <button type="button" className="btn secondary small-btn" onClick={handleClose} aria-label="Close">
              ✕
            </button>
          </div>
        </div>

        <div className="vault-drawer-body">
          {detailQuery.loading && !secret ? (
            <PanelSkeleton lines={6} />
          ) : !secret ? (
            <ErrorBanner error={detailQuery.error} onRetry={detailQuery.reload} />
          ) : (
            <>
              <ErrorBanner error={actionError || detailQuery.error} onRetry={detailQuery.reload} />

              {confirmArchive && (
                <div className="alert warn" style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <span>Archive <strong>{secret.name}</strong>? Archived secrets cannot be revealed.</span>
                  <div className="row-actions">
                    <button type="button" className="btn secondary small-btn" disabled={archiving} onClick={() => setConfirmArchive(false)}>
                      Cancel
                    </button>
                    <button type="button" className="btn danger small-btn" disabled={archiving} onClick={handleArchive}>
                      {archiving ? 'Archiving…' : 'Confirm archive'}
                    </button>
                  </div>
                </div>
              )}

              {revealed && (
                <div className="vault-revealed-box" style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    <strong>Decrypted value (v{revealed.version})</strong>
                    <div className="row-actions">
                      <span className="muted small">Hiding in {secondsLeft}s</span>
                      <button type="button" className="btn secondary small-btn" onClick={clearRevealed}>
                        Hide now
                      </button>
                    </div>
                  </div>

                  <div style={{ marginBottom: revealed.notes || revealed.extra_fields?.length ? 12 : 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span className="muted small">Secret</span>
                      <button type="button" className="btn secondary small-btn" onClick={() => copyValue('secret', revealed.secret)}>
                        {copiedKey === 'secret' ? 'Copied (30s wipe)' : 'Copy'}
                      </button>
                    </div>
                    <pre className="vault-secret-pre">{revealed.secret}</pre>
                  </div>

                  {revealed.notes && (
                    <div style={{ marginBottom: revealed.extra_fields?.length ? 12 : 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span className="muted small">Notes</span>
                        <button type="button" className="btn secondary small-btn" onClick={() => copyValue('notes', revealed.notes)}>
                          {copiedKey === 'notes' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <pre className="vault-secret-pre">{revealed.notes}</pre>
                    </div>
                  )}

                  {revealed.extra_fields?.length > 0 && (
                    <div>
                      <div className="muted small" style={{ marginBottom: 6 }}>Extra fields</div>
                      {revealed.extra_fields.map((ef, idx) => (
                        <div key={`${ef.label}-${idx}`} style={{ marginBottom: 8 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <span className="small"><strong>{ef.label}</strong></span>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              onClick={() => copyValue(`extra-${idx}`, ef.value)}
                            >
                              {copiedKey === `extra-${idx}` ? 'Copied (30s wipe)' : 'Copy'}
                            </button>
                          </div>
                          <pre className="vault-secret-pre">{ef.value}</pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="version-tabs" role="tablist" style={{ marginBottom: 16 }}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'details'}
                  className={`version-tab${tab === 'details' ? ' active' : ''}`}
                  onClick={() => setTab('details')}
                >
                  Details
                </button>
                {canManageSection && (
                  <>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'sharing'}
                      className={`version-tab${tab === 'sharing' ? ' active' : ''}`}
                      onClick={() => setTab('sharing')}
                    >
                      Sharing
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'versions'}
                      className={`version-tab${tab === 'versions' ? ' active' : ''}`}
                      onClick={() => setTab('versions')}
                    >
                      History
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'events'}
                      className={`version-tab${tab === 'events' ? ' active' : ''}`}
                      onClick={() => setTab('events')}
                    >
                      Access log
                    </button>
                  </>
                )}
              </div>

              {tab === 'details' && (
                <>
                  <div className="panel" style={{ marginBottom: 16 }}>
                    <div className="vault-meta-grid">
                      <MetaItem label="Scope" value={SCOPE_LABELS[secret.scope] || secret.scope} />
                      {secret.client_id && (
                        <MetaItem
                          label="Customer"
                          value={lookups.customerName(secret.client_id, secret.client_name)}
                        />
                      )}
                      {secret.work_unit_id && (
                        <MetaItem
                          label="Project"
                          value={lookups.projectName(secret.work_unit_id, secret.project_name)}
                        />
                      )}
                      <MetaItem
                        label="Username / ID"
                        value={secret.username ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span className="mono">{secret.username}</span>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              onClick={() => copyValue('username', secret.username)}
                            >
                              {copiedKey === 'username' ? 'Copied' : 'Copy'}
                            </button>
                          </span>
                        ) : null}
                      />
                      <MetaItem
                        label="URL"
                        value={(() => {
                          const href = safeHttpUrl(secret.url)
                          if (href) {
                            return <a href={href} target="_blank" rel="noopener noreferrer">{secret.url}</a>
                          }
                          return secret.url || null
                        })()}
                      />
                      <MetaItem label="Current version" value={`v${secret.current_version ?? 1}`} />
                      <MetaItem label="Created by" value={lookups.userName(secret.created_by)} />
                      <MetaItem label="Last updated" value={formatDateTime(secret.updated_at)} />
                    </div>
                    {secret.description && (
                      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                        <div className="muted small" style={{ marginBottom: 4 }}>Description</div>
                        <div>{secret.description}</div>
                      </div>
                    )}
                  </div>

                  {!secret.archived_at && canRevealCurrent && !revealed && (
                    <div className="panel">
                      <ErrorBanner error={revealError} />
                      {isBreakGlass ? (
                        <div>
                          <div className="alert warn" style={{ marginBottom: 12 }}>
                            You do not have an access grant on this secret. Revealing records a break-glass event and notifies managers.
                          </div>
                          <div className="field">
                            <label htmlFor="vault-break-glass-reason">Reason for break-glass reveal (min {BREAK_GLASS_MIN_REASON} characters)</label>
                            <textarea
                              id="vault-break-glass-reason"
                              rows={3}
                              maxLength={500}
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              placeholder="Explain why you need emergency access to this secret…"
                            />
                            <div className="hint">{trimmedReasonLen} / 500 characters (minimum {BREAK_GLASS_MIN_REASON})</div>
                          </div>
                          <button
                            type="button"
                            className="btn"
                            disabled={revealing || trimmedReasonLen < BREAK_GLASS_MIN_REASON}
                            onClick={() => handleReveal(null)}
                          >
                            {revealing ? 'Revealing…' : 'Break-glass reveal'}
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                          <span className="muted small">Decrypted values are never cached and auto-hide after {REVEAL_TTL_SECONDS}s.</span>
                          <button
                            type="button"
                            className="btn"
                            disabled={revealing}
                            onClick={() => handleReveal(null)}
                          >
                            {revealing ? 'Revealing…' : 'Reveal secret'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {tab === 'sharing' && canManageSection && (
                <SharingTab orgId={orgId} secret={secret} lookups={lookups} />
              )}

              {tab === 'versions' && canManageSection && (
                <VersionsTab
                  orgId={orgId}
                  secret={secret}
                  lookups={lookups}
                  revealing={revealing}
                  revealError={revealError}
                  onRevealVersion={(v) => handleReveal(v)}
                />
              )}

              {tab === 'events' && canManageSection && (
                <AccessLogTab orgId={orgId} secretId={secret.id} lookups={lookups} />
              )}
            </>
          )}
        </div>
      </aside>

      {editing && secret && (
        <SecretForm
          orgId={orgId}
          secret={secret}
          initialRevealed={revealed?.version === secret.current_version ? revealed : null}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            clearRevealed()
            detailQuery.reload()
            onChanged?.()
          }}
        />
      )}
    </div>
  )
}

function MetaItem({ label, value }) {
  return (
    <div className="vault-meta-item">
      <div className="detail-label">{label}</div>
      <div className="detail-value">{value || <span className="muted">—</span>}</div>
    </div>
  )
}

function SharingTab({ orgId, secret, lookups }) {
  const [principalType, setPrincipalType] = useState('user')
  const [principalId, setPrincipalId] = useState('')
  const [level, setLevel] = useState('view')
  const [validTo, setValidTo] = useState('')
  const [saving, setSaving] = useState(false)
  const [busyGrantId, setBusyGrantId] = useState(null)
  const [formError, setFormError] = useState(null)

  const grantsQuery = useQuery(
    ['vault-grants', orgId, secret.id],
    ({ signal }) => vaultApi.grants(orgId, secret.id, { signal }),
    { enabled: Boolean(orgId && secret.id) }
  )
  const grants = grantsQuery.data ?? []

  function principalLabel(grant) {
    if (grant.principal_type === 'user') return lookups.userName(grant.principal_id)
    if (grant.principal_type === 'org_unit') return lookups.unitName(grant.principal_id)
    if (grant.principal_type === 'project_team') return lookups.projectName(grant.principal_id, secret.project_name)
    return grant.principal_id
  }

  function typeLabel(type) {
    if (type === 'user') return 'Person'
    if (type === 'org_unit') return 'Org unit'
    if (type === 'project_team') return 'Project team'
    return type
  }

  async function handleAddGrant(e) {
    e.preventDefault()
    setFormError(null)
    const targetId = principalType === 'project_team' ? secret.work_unit_id : principalId
    if (!targetId) return

    setSaving(true)
    try {
      const body = {
        principal_type: principalType,
        principal_id: targetId,
        level,
      }
      if (validTo) {
        body.valid_to = new Date(`${validTo}T23:59:59`).toISOString()
      }
      await vaultApi.addGrant(orgId, secret.id, body)
      setPrincipalId('')
      setValidTo('')
      invalidateVault(orgId, secret.id)
      grantsQuery.reload()
    } catch (err) {
      setFormError(err)
    } finally {
      setSaving(false)
    }
  }

  async function handleRemove(grantId) {
    setFormError(null)
    setBusyGrantId(grantId)
    try {
      await vaultApi.removeGrant(orgId, secret.id, grantId)
      invalidateVault(orgId, secret.id)
      grantsQuery.reload()
    } catch (err) {
      setFormError(err)
    } finally {
      setBusyGrantId(null)
    }
  }

  const canSubmit =
    !secret.archived_at &&
    (principalType === 'project_team' ? Boolean(secret.work_unit_id) : Boolean(principalId))
  const detailIssues = Object.fromEntries(
    (formError?.details?.detail?.details || []).filter((d) => d?.field).map((d) => [d.field, d.issue])
  )
  const fieldErrors = { ...detailIssues, ...getFieldErrors(formError) }

  return (
    <div>
      {secret.my_level !== 'manage' && (
        <div className="alert info" style={{ marginBottom: 14 }}>
          You are managing sharing via vault administrator rights. Changes notify active managers, and granting yourself access is blocked.
        </div>
      )}

      <ErrorBanner error={formError || grantsQuery.error} onRetry={grantsQuery.reload} />

      {!secret.archived_at && (
        <form className="panel" style={{ marginBottom: 16 }} onSubmit={handleAddGrant}>
          <div className="vault-share-form">
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="share-type">Principal type</label>
              <select
                id="share-type"
                value={principalType}
                onChange={(e) => {
                  setPrincipalType(e.target.value)
                  setPrincipalId('')
                }}
              >
                <option value="user">Person</option>
                <option value="org_unit">Org unit</option>
                {secret.scope === 'project' && <option value="project_team">Project team</option>}
              </select>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="share-principal">Who</label>
              {principalType === 'project_team' ? (
                <input
                  id="share-principal"
                  readOnly
                  disabled
                  value={lookups.projectName(secret.work_unit_id, secret.project_name)}
                />
              ) : principalType === 'user' ? (
                lookups.users === null ? (
                  <input id="share-principal" readOnly disabled value="No user list permission" />
                ) : (
                  <select id="share-principal" required value={principalId} onChange={(e) => setPrincipalId(e.target.value)}>
                    <option value="">Select person…</option>
                    {lookups.users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name || u.email}</option>
                    ))}
                  </select>
                )
              ) : lookups.units === null ? (
                <input id="share-principal" readOnly disabled value="No org-unit list permission" />
              ) : (
                <select id="share-principal" required value={principalId} onChange={(e) => setPrincipalId(e.target.value)}>
                  <option value="">Select unit…</option>
                  {lookups.units.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="share-level">Level</label>
              <select id="share-level" value={level} onChange={(e) => setLevel(e.target.value)}>
                {VAULT_LEVELS.map((l) => (
                  <option key={l.value} value={l.value}>{l.label}</option>
                ))}
              </select>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="share-valid-to">Expires (optional)</label>
              <input
                id="share-valid-to"
                type="date"
                min={todayIso()}
                value={validTo}
                onChange={(e) => setValidTo(e.target.value)}
              />
              {fieldErrors.valid_to && <div className="field-error">{fieldErrors.valid_to}</div>}
            </div>
          </div>

          <div className="row-actions" style={{ marginTop: 12 }}>
            <button type="submit" className="btn small-btn" disabled={saving || !canSubmit}>
              {saving ? 'Adding…' : 'Grant access'}
            </button>
          </div>
        </form>
      )}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Who</th>
              <th>Type</th>
              <th>Level</th>
              <th>Expires</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {grantsQuery.loading ? (
              <TableSkeleton cols={5} rows={3} />
            ) : grants.length === 0 ? (
              <tr><td colSpan={5} className="center-note">No explicit grants yet.</td></tr>
            ) : (
              grants.map((g) => (
                <tr key={g.id}>
                  <td>
                    <div>{principalLabel(g)}</div>
                    <div className="muted small">by {lookups.userName(g.granted_by)}</div>
                  </td>
                  <td>{typeLabel(g.principal_type)}</td>
                  <td><VaultAccessBadge level={g.level} canManage={false} /></td>
                  <td className="small muted">{g.valid_to ? formatDateTime(g.valid_to) : 'Never'}</td>
                  <td style={{ textAlign: 'right' }}>
                    {!secret.archived_at && (
                      <button
                        type="button"
                        className="btn danger-outline small-btn"
                        disabled={busyGrantId === g.id}
                        onClick={() => handleRemove(g.id)}
                      >
                        {busyGrantId === g.id ? 'Removing…' : 'Revoke'}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function VersionsTab({ orgId, secret, lookups, revealing, revealError, onRevealVersion }) {
  const versionsQuery = useQuery(
    ['vault-versions', orgId, secret.id],
    ({ signal }) => vaultApi.versions(orgId, secret.id, { signal }),
    { enabled: Boolean(orgId && secret.id) }
  )
  const versions = versionsQuery.data ?? []
  const canRevealVersion = secret.my_level === 'manage' && !secret.archived_at

  return (
    <div>
      <ErrorBanner error={revealError || versionsQuery.error} onRetry={versionsQuery.reload} />
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Version</th>
              <th>Saved by</th>
              <th>Saved at</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {versionsQuery.loading ? (
              <TableSkeleton cols={4} rows={3} />
            ) : versions.length === 0 ? (
              <tr><td colSpan={4} className="center-note">No saved versions yet.</td></tr>
            ) : (
              versions.map((v) => (
                <tr key={v.id}>
                  <td className="mono">
                    v{v.version}
                    {v.version === secret.current_version && <span className="badge active" style={{ marginLeft: 8 }}>Current</span>}
                  </td>
                  <td>{lookups.userName(v.created_by)}</td>
                  <td className="small muted">{formatDateTime(v.created_at)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {canRevealVersion && (
                      <button
                        type="button"
                        className="btn secondary small-btn"
                        disabled={revealing}
                        onClick={() => onRevealVersion(v.version)}
                      >
                        Reveal v{v.version}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AccessLogTab({ orgId, secretId, lookups }) {
  const paging = useNumberedPaging(15)
  const { page, limit } = paging

  const eventsQuery = useQuery(
    ['vault-events', orgId, secretId, { page, limit }],
    ({ signal }) => vaultApi.accessEvents(orgId, secretId, { page, limit }, { signal }),
    { enabled: Boolean(orgId && secretId), keepPrevious: true }
  )
  const events = eventsQuery.data?.data ?? []

  return (
    <div>
      <ErrorBanner error={eventsQuery.error} onRetry={eventsQuery.reload} />
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>User</th>
              <th>Event</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {eventsQuery.loading ? (
              <TableSkeleton cols={4} rows={5} />
            ) : events.length === 0 ? (
              <tr><td colSpan={4} className="center-note">No access events recorded yet.</td></tr>
            ) : (
              events.map((ev) => (
                <tr key={ev.id}>
                  <td className="small muted" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(ev.created_at)}</td>
                  <td>{lookups.userName(ev.user_id)}</td>
                  <td>
                    <span className={`badge ${ev.action === 'break_glass_reveal' ? 'amber' : ev.action === 'reveal_denied' ? 'red' : ''}`}>
                      {EVENT_LABELS[ev.action] || ev.action}
                    </span>
                    {ev.version != null && <span className="mono muted" style={{ marginLeft: 6 }}>v{ev.version}</span>}
                  </td>
                  <td className="small">
                    {ev.reason && <div>{ev.reason}</div>}
                    {ev.detail && <div className="muted">{ev.detail}</div>}
                    {!ev.reason && !ev.detail && <span className="muted">—</span>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(eventsQuery.data)} />
    </div>
  )
}
