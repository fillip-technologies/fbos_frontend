import { useState } from 'react'
import {
  SCOPE_LABELS,
  VAULT_KINDS,
  VAULT_SCOPES,
  generateSecretValue,
  invalidateVault,
  vaultApi,
} from '@/features/vault/api.js'
import useVaultLookups from '@/features/vault/components/useVaultLookups.js'
import '@/features/vault/vault.css'
import { getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import PasswordInput from '@/shared/components/PasswordInput.jsx'

export default function SecretForm({
  orgId,
  secret = null,
  initialRevealed = null,
  initialScope = 'company',
  fixedScope = null,
  fixedClientId = null,
  fixedWorkUnitId = null,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(secret)
  const lookups = useVaultLookups(orgId)

  const [name, setName] = useState(secret?.name || '')
  const [kind, setKind] = useState(secret?.kind || 'login')
  const [scope, setScope] = useState(secret?.scope || fixedScope || initialScope || 'company')
  const [clientId, setClientId] = useState(secret?.client_id || fixedClientId || '')
  const [workUnitId, setWorkUnitId] = useState(secret?.work_unit_id || fixedWorkUnitId || '')
  const [username, setUsername] = useState(secret?.username || '')
  const [url, setUrl] = useState(secret?.url || '')
  const [description, setDescription] = useState(secret?.description || '')
  const [secretValue, setSecretValue] = useState('')
  const [replaceNotes, setReplaceNotes] = useState(!isEdit)
  const [notes, setNotes] = useState(initialRevealed?.notes || '')
  const [replaceExtraFields, setReplaceExtraFields] = useState(!isEdit)
  const [extraFields, setExtraFields] = useState(
    () => (initialRevealed?.extra_fields || []).map((f) => ({ label: f.label || '', value: f.value || '' }))
  )
  // D1: Project team sharing defaults OFF.
  const [shareWithProjectTeam, setShareWithProjectTeam] = useState(false)
  const [localError, setLocalError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const detailIssues = Object.fromEntries(
    (error?.details?.detail?.details || []).filter((d) => d?.field).map((d) => [d.field, d.issue])
  )
  const fieldErrors = { ...detailIssues, ...getFieldErrors(error) }
  const effectiveScope = isEdit ? secret.scope : fixedScope || scope
  const effectiveClientId = fixedClientId || clientId
  const effectiveWorkUnitId = fixedWorkUnitId || workUnitId

  const availableProjects = (lookups.projects || []).filter((p) => {
    if (!fixedClientId) return true
    const cid = p.client?.id ?? p.client_id
    return cid === fixedClientId
  })

  function addExtraRow() {
    setExtraFields((rows) => [...rows, { label: '', value: '' }])
  }

  function updateExtraRow(index, key, value) {
    setExtraFields((rows) => rows.map((row, idx) => (idx === index ? { ...row, [key]: value } : row)))
  }

  function removeExtraRow(index) {
    setExtraFields((rows) => rows.filter((_, idx) => idx !== index))
  }

  function cleanedExtraFields() {
    const out = []
    for (const row of extraFields) {
      const label = row.label.trim()
      const value = row.value
      if (!label && !value) continue
      if (!label || !value) {
        return { error: 'Each custom field needs both a label and a value.' }
      }
      out.push({ label, value })
    }
    return { items: out }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setLocalError(null)
    setError(null)

    const trimmedName = name.trim()
    if (!trimmedName) {
      setLocalError('Enter a secret name.')
      return
    }
    if (!isEdit && !secretValue) {
      setLocalError('Enter or generate a secret value.')
      return
    }
    if (!isEdit && effectiveScope === 'client' && !effectiveClientId) {
      setLocalError('Select the customer for this secret.')
      return
    }
    if (!isEdit && effectiveScope === 'project' && !effectiveWorkUnitId) {
      setLocalError('Select the project for this secret.')
      return
    }

    const extraCheck = !isEdit || replaceExtraFields ? cleanedExtraFields() : { items: undefined }
    if (extraCheck.error) {
      setLocalError(extraCheck.error)
      return
    }

    setSaving(true)
    try {
      let saved
      if (isEdit) {
        const body = {
          name: trimmedName,
          kind,
          username: username.trim() || null,
          url: url.trim() || null,
          description: description.trim() || null,
        }
        if (secretValue) body.secret = secretValue
        if (replaceNotes) {
          const nextNotes = notes.trim() || null
          const prevNotes = initialRevealed?.notes?.trim() || null
          if (!initialRevealed || nextNotes !== prevNotes) body.notes = nextNotes
        }
        if (replaceExtraFields) {
          const prevExtra = initialRevealed?.extra_fields || []
          if (!initialRevealed || JSON.stringify(extraCheck.items) !== JSON.stringify(prevExtra)) {
            body.extra_fields = extraCheck.items
          }
        }
        saved = await vaultApi.update(orgId, secret.id, body)
      } else {
        const body = {
          name: trimmedName,
          kind,
          scope: effectiveScope,
          username: username.trim() || null,
          url: url.trim() || null,
          description: description.trim() || null,
          secret: secretValue,
          notes: notes.trim() || null,
          extra_fields: extraCheck.items,
        }
        if (effectiveScope === 'client') {
          body.client_id = effectiveClientId
        }
        if (effectiveScope === 'project') {
          body.work_unit_id = effectiveWorkUnitId
          body.share_with_project_team = shareWithProjectTeam
        }
        saved = await vaultApi.create(orgId, body)
      }
      invalidateVault(orgId, saved.id)
      onSaved(saved)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog wide title={isEdit ? `Edit ${secret.name}` : 'Add secret'} onClose={() => !saving && onClose()}>
      <form onSubmit={handleSubmit}>
        <ErrorBanner error={error} />
        {localError && <div className="alert error" style={{ marginBottom: 14 }}>{localError}</div>}

        <div className="field">
          <label htmlFor="vault-name">Name</label>
          <input
            id="vault-name"
            required
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Production AWS root, Client cPanel"
          />
          {fieldErrors.name && <div className="field-error">{fieldErrors.name}</div>}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0 14px' }}>
          <div className="field">
            <label htmlFor="vault-kind">Kind</label>
            <select id="vault-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {VAULT_KINDS.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="vault-scope">Scope</label>
            {isEdit || fixedScope ? (
              <input
                id="vault-scope"
                readOnly
                disabled
                value={SCOPE_LABELS[effectiveScope] || effectiveScope}
              />
            ) : (
              <select
                id="vault-scope"
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value)
                  if (e.target.value !== 'client') setClientId('')
                  if (e.target.value !== 'project') {
                    setWorkUnitId('')
                    setShareWithProjectTeam(false)
                  }
                }}
              >
                {VAULT_SCOPES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {!isEdit && effectiveScope === 'client' && (
          <div className="field">
            <label htmlFor="vault-client">Customer</label>
            {fixedClientId ? (
              <input id="vault-client" readOnly disabled value={lookups.customerName(fixedClientId)} />
            ) : lookups.customers === null ? (
              <div className="hint">Customer list is unavailable here. Open the customer&apos;s Credentials tab to add a customer secret.</div>
            ) : (
              <select
                id="vault-client"
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
              >
                <option value="">Select a customer…</option>
                {lookups.customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}
          </div>
        )}

        {!isEdit && effectiveScope === 'project' && (
          <>
            <div className="field">
              <label htmlFor="vault-project">Project</label>
              {fixedWorkUnitId ? (
                <input id="vault-project" readOnly disabled value={lookups.projectName(fixedWorkUnitId)} />
              ) : lookups.projects === null ? (
                <div className="hint">Project list is unavailable here. Open the project&apos;s Credentials tab to add a project secret.</div>
              ) : availableProjects.length === 0 ? (
                <div className="hint">{fixedClientId ? 'No projects found for this customer yet.' : 'No projects available.'}</div>
              ) : (
                <select
                  id="vault-project"
                  required
                  value={workUnitId}
                  onChange={(e) => setWorkUnitId(e.target.value)}
                >
                  <option value="">Select a project…</option>
                  {availableProjects.map((p) => (
                    <option key={p.id} value={p.id}>{p.code ? `${p.code} — ${p.name}` : p.name}</option>
                  ))}
                </select>
              )}
            </div>

            <label className="inline-check" style={{ marginBottom: 16 }}>
              <input
                type="checkbox"
                checked={shareWithProjectTeam}
                onChange={(e) => setShareWithProjectTeam(e.target.checked)}
              />
              Share with project team (View access)
            </label>
          </>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0 14px' }}>
          <div className="field">
            <label htmlFor="vault-username">Username / ID (optional)</label>
            <input
              id="vault-username"
              maxLength={300}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. admin@example.com"
            />
          </div>

          <div className="field">
            <label htmlFor="vault-url">URL (optional)</label>
            <input
              id="vault-url"
              maxLength={500}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="vault-description">Description (optional)</label>
          <input
            id="vault-description"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What this credential is used for"
          />
        </div>

        <div className="field">
          <label htmlFor="vault-secret">
            {isEdit ? 'New secret value (leave blank to keep current)' : 'Secret value'}
          </label>
          <div className="field-action-group">
            <div style={{ flex: 1, minWidth: 0 }}>
              <PasswordInput
                id="vault-secret"
                autoComplete="new-password"
                required={!isEdit}
                maxLength={10000}
                value={secretValue}
                onChange={(e) => setSecretValue(e.target.value)}
                placeholder={isEdit ? 'Enter a new password, token, or key to rotate' : 'Password, API token, SSH key, PIN…'}
              />
            </div>
            <button
              type="button"
              className="btn secondary"
              onClick={() => setSecretValue(generateSecretValue(24))}
            >
              Generate
            </button>
          </div>
          {fieldErrors.secret && <div className="field-error">{fieldErrors.secret}</div>}
        </div>

        <div className="field">
          {isEdit ? (
            <label className="inline-check" style={{ marginBottom: 8 }}>
              <input
                type="checkbox"
                checked={replaceNotes}
                onChange={(e) => setReplaceNotes(e.target.checked)}
              />
              Replace stored notes
            </label>
          ) : (
            <label htmlFor="vault-notes">Encrypted notes (optional)</label>
          )}
          {(!isEdit || replaceNotes) && (
            <textarea
              id="vault-notes"
              rows={3}
              maxLength={10000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Recovery steps, environment notes, backup codes…"
            />
          )}
        </div>

        <div className="field">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
            {isEdit ? (
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={replaceExtraFields}
                  onChange={(e) => setReplaceExtraFields(e.target.checked)}
                />
                Replace custom secret fields
              </label>
            ) : (
              <label style={{ margin: 0 }}>Extra secret fields (optional)</label>
            )}
            {(!isEdit || replaceExtraFields) && (
              <button type="button" className="btn secondary small-btn" onClick={addExtraRow}>
                + Add field
              </button>
            )}
          </div>

          {(!isEdit || replaceExtraFields) && (
            extraFields.length === 0 ? (
              <div className="hint">Add extra key/value secrets such as MFA recovery keys, security PINs, or passphrases.</div>
            ) : (
              extraFields.map((row, index) => (
                <div key={index} className="vault-extra-row">
                  <input
                    aria-label={`Field ${index + 1} label`}
                    placeholder="Label (e.g. Passphrase)"
                    maxLength={120}
                    value={row.label}
                    onChange={(e) => updateExtraRow(index, 'label', e.target.value)}
                  />
                  <PasswordInput
                    aria-label={`Field ${index + 1} value`}
                    placeholder="Secret value"
                    maxLength={5000}
                    value={row.value}
                    onChange={(e) => updateExtraRow(index, 'value', e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn danger-outline small-btn"
                    onClick={() => removeExtraRow(index)}
                  >
                    Remove
                  </button>
                </div>
              ))
            )
          )}
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? (isEdit ? 'Saving…' : 'Creating…') : (isEdit ? 'Save changes' : 'Save secret')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
