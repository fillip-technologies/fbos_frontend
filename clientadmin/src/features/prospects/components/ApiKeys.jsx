import { useRef, useState } from 'react'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import {
  KEY_INFO,
  NEEDS_REENTRY_WORDS,
  canCheckKey,
  checkErrorMessage,
  checkWords,
  hasLimit,
  keySaved,
  keyBody,
  keyErrorMessage,
  keyForm,
  keyProblems,
  keyRows,
  keyState,
  removeWords,
  savedKeyMessage,
} from '@/features/prospects/keys.js'
import { utcDate } from '@/features/prospects/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

// A saved or removed key changes what the whole prospecting area can do: refresh all of it at once.
export function refreshAfterKeyChange(orgId) {
  invalidate(['prospect-keys', orgId])
  invalidate(['prospecting-availability', orgId])
  invalidate(['prospect-sources', orgId])
  invalidate(['prospect-credits', orgId])
}

// The form to add, replace or change the limit. It exists only while it is open, so a typed key is gone when it
// closes. The key lives in this component's state only: never in the query cache, storage, the address or a message.
function KeyEditor({ orgId, item, onDone, onSaved }) {
  const provider = item.provider
  const info = KEY_INFO[provider]
  const [form, setForm] = useState(() => keyForm(item))
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const lock = useRef(false)
  const limited = hasLimit(provider)
  const id = (name) => `key-${provider}-${name}`

  async function save(e) {
    e.preventDefault()
    if (lock.current) return
    const found = keyProblems(provider, form)
    setProblems(found)
    if (Object.keys(found).length) return
    const body = keyBody(provider, form, item)
    if (!body) {
      setMessage('Type a key, or change the limit, then save.')
      return
    }
    lock.current = true
    setBusy(true)
    setMessage(null)
    try {
      await prospectsApi.saveKey(orgId, provider, body)
      // Empty at once: the key is not kept, even in this form.
      setForm((f) => ({ ...f, key: '' }))
      refreshAfterKeyChange(orgId)
      onSaved(Boolean(body.key))
    } catch (err) {
      // What was typed stays, so it can be tried again.
      setMessage(keyErrorMessage(err))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <form className="key-editor" onSubmit={save} autoComplete="off" noValidate>
      {message && <div className="alert error" role="alert">{message}</div>}
      <div className="field">
        <label htmlFor={id('key')}>{keySaved(item) ? 'New key' : 'Key'}</label>
        <input
          id={id('key')}
          type="password"
          autoComplete="new-password"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={form.key}
          aria-invalid={Boolean(problems.key)}
          disabled={busy}
          onChange={(e) => { setForm((f) => ({ ...f, key: e.target.value })); setProblems({}); setMessage(null) }}
          placeholder={keySaved(item) ? 'Paste a new key to replace the saved one' : `Paste the ${info.label} key`}
        />
        {problems.key ? <div className="field-error">{problems.key}</div> : <div className="muted small">It is stored encrypted and never shown again, not even to you.</div>}
      </div>
      {limited && (
        <div className="field">
          <label htmlFor={id('limit')}>{info.limitLabel}</label>
          <input id={id('limit')} inputMode="numeric" value={form.limit} aria-invalid={Boolean(problems.limit)} disabled={busy} style={{ maxWidth: 160 }} onChange={(e) => { setForm((f) => ({ ...f, limit: e.target.value })); setProblems({}); setMessage(null) }} />
          {problems.limit ? <div className="field-error">{problems.limit}</div> : <div className="muted small">{info.limitHint} You can change the limit without typing the key again.</div>}
        </div>
      )}
      <div className="row-actions">
        <button type="submit" className="btn" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : form.key.trim() || !limited ? 'Save key' : 'Save limit'}</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={onDone}>Cancel</button>
      </div>
    </form>
  )
}

function KeyCard({ orgId, item, canManage, personName }) {
  const provider = item.provider
  const info = KEY_INFO[provider]
  const state = keyState(item)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState(null)
  const [checking, setChecking] = useState(false)
  const [check, setCheck] = useState(null)
  const [checkError, setCheckError] = useState(null)
  const [removing, setRemoving] = useState(false)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [removeError, setRemoveError] = useState(null)
  const checkLock = useRef(false)
  const removeLock = useRef(false)

  async function runCheck() {
    if (checkLock.current) return
    checkLock.current = true
    setChecking(true)
    setCheck(null)
    setCheckError(null)
    try {
      setCheck(await prospectsApi.checkKey(orgId, provider))
    } catch (err) {
      setCheckError(err)
    } finally {
      checkLock.current = false
      setChecking(false)
    }
  }

  async function remove() {
    if (removeLock.current) return
    removeLock.current = true
    setRemoveBusy(true)
    setRemoveError(null)
    try {
      await prospectsApi.removeKey(orgId, provider)
      setRemoving(false)
      setCheck(null)
      setNote(`The ${info.label} key was removed.`)
      refreshAfterKeyChange(orgId)
    } catch (err) {
      setRemoveError(err)
    } finally {
      removeLock.current = false
      setRemoveBusy(false)
    }
  }

  const who = item.updated_by ? personName?.(item.updated_by) : null
  const when = item.updated_at ? formatDateTime(utcDate(item.updated_at)) : null
  const checked = check ? checkWords(check) : null
  const usable = item.configured && !item.needs_reentry

  return (
    <div className="source-card key-card">
      <div className="key-head">
        <div>
          <strong>{info.label}</strong>
          <div className="muted small">{info.use}</div>
          <div className="muted small">{info.cost}</div>
          <div className="small"><a href={info.url} target="_blank" rel="noopener noreferrer">{info.linkLabel} (opens in a new tab)</a></div>
        </div>
        <div className="small key-state">
          <span className={state.tone === 'warning' ? 'overdue' : state.tone === 'none' ? 'muted' : ''}>{state.text}</span>
          {keySaved(item) && (who || when) && <div className="muted">{[who && `by ${who}`, when].filter(Boolean).join(', ')}</div>}
          {hasLimit(provider) && item.monthly_limit != null && <div className="muted">Limit {Number(item.monthly_limit).toLocaleString('en-IN')} a month</div>}
        </div>
      </div>
      {item.needs_reentry && <div className="alert warning" role="status">{NEEDS_REENTRY_WORDS}</div>}
      {note && <div className="alert success" role="status">{note}</div>}
      {checked && <div className={`alert ${checked.tone === 'success' ? 'success' : checked.tone === 'error' ? 'error' : 'warning'}`} role="status">{checked.text}</div>}
      {checkError && <div className="alert error" role="alert">{checkErrorMessage(checkError)}</div>}
      {canManage ? (
        <div className="row-actions" style={{ marginTop: 8 }}>
          {!open && (
            <button type="button" className="btn secondary" aria-expanded={false} onClick={() => { setOpen(true); setNote(null) }}>
              {item.needs_reentry ? 'Enter the key again' : keySaved(item) ? 'Replace key' : 'Add key'}
            </button>
          )}
          {usable && canCheckKey(provider) && <button type="button" className="btn secondary" disabled={checking} aria-busy={checking} onClick={runCheck}>{checking ? 'Checking…' : 'Check key'}</button>}
          {keySaved(item) && <button type="button" className="btn danger-outline" onClick={() => { setRemoveError(null); setRemoving(true) }}>Remove key</button>}
        </div>
      ) : (
        <p className="muted small" style={{ margin: '8px 0 0' }}>Only a prospecting manager can add or change keys.</p>
      )}
      {canManage && open && (
        <KeyEditor
          orgId={orgId}
          item={item}
          onDone={() => setOpen(false)}
          onSaved={(savedKey) => {
            setCheck(null)
            setNote(savedKeyMessage(provider, savedKey))
            setOpen(false)
          }}
        />
      )}
      {removing && (
        <Dialog title={`Remove the ${info.label} key`} onClose={() => !removeBusy && setRemoving(false)}>
          <p style={{ marginTop: 0 }}>Remove the saved {info.label} key for this company?</p>
          <p className="muted small">{removeWords(provider)}</p>
          {removeError && <div className="alert error" role="alert">{keyErrorMessage(removeError)}</div>}
          <div className="row-actions">
            <button type="button" className="btn danger" disabled={removeBusy} aria-busy={removeBusy} onClick={remove}>{removeBusy ? 'Removing…' : 'Remove key'}</button>
            <button type="button" className="btn secondary" disabled={removeBusy} onClick={() => setRemoving(false)}>Cancel</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

// The company's own keys. The section is keyed by company by its parent: switching company drops everything typed,
// every answer and every open dialog, so one company's key state can never show under another.
export default function ApiKeys({ canManage, personName }) {
  const { orgId } = useActiveOrg()
  const { data, error, loading, reload } = useQuery(['prospect-keys', orgId], ({ signal }) => prospectsApi.keys(orgId, { signal }), { enabled: Boolean(orgId), staleTime: 0 })
  // Cards only once the list has really loaded: a failed load must not look like "Not added" with Add buttons.
  const rows = Array.isArray(data) ? keyRows(data) : null
  return (
    <div className="panel">
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17 }}>API keys</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Each company uses its own keys, so one company never spends another’s credits. A key is stored encrypted and never shown again; only its last four characters are.
          </p>
        </div>
      </div>
      {error && (
        <div className="alert error" role="alert">
          <span>The keys couldn’t be loaded right now.</span>
          <button type="button" className="btn secondary" style={{ marginLeft: 12 }} onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {loading && !rows ? (
        <PanelSkeleton lines={3} />
      ) : !rows ? null : (
        <div className="source-list">
          {rows.map((item) => <KeyCard key={item.provider} orgId={orgId} item={item} canManage={canManage} personName={personName} />)}
        </div>
      )}
    </div>
  )
}
