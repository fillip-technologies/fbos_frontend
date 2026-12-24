import { useRef, useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { REJECT_REASON_MAX } from '../../credentials.js'
import Field from '../Field.jsx'
import CountedTextarea from '../warnings/CountedTextarea.jsx'
import '../../credentials.css'

export default function RejectEntryDialog({
  kind,
  entry,
  title,
  client,
  onClose,
  onDone,
  onConflict,
}) {
  const [reason, setReason] = useState('')
  const [clientError, setClientError] = useState('')
  const [serverError, setServerError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [discardAsk, setDiscardAsk] = useState(false)
  const busyRef = useRef(false)

  const serverFieldErrors = getFieldErrors(serverError)
  const dirty = reason.trim().length > 0
  const hrOnly = Boolean(kind === 'document' && entry?.hr_only)

  function requestClose() {
    if (saving || busyRef.current) return
    if (dirty && !discardAsk) {
      setDiscardAsk(true)
      return
    }
    onClose()
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (busyRef.current) return
    const trimmed = reason.trim()
    if (!trimmed) {
      setClientError('Say why this entry is rejected.')
      return
    }
    setClientError('')
    setServerError(null)
    setDiscardAsk(false)
    busyRef.current = true
    setSaving(true)
    try {
      const updated = await client.reject(kind, entry.id, entry.version, trimmed)
      onDone(updated)
    } catch (err) {
      setServerError(err)
      if (err?.code === 'ENTRY_CHANGED') {
        onConflict?.()
      }
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Reject · ${title}`} onClose={requestClose}>
      <form onSubmit={handleSubmit} noValidate>
        <p className="dialog-intro">
          {hrOnly
            ? 'This document is HR only. The employee will not be notified.'
            : 'The employee will see this reason.'}
        </p>

        <ErrorBanner error={serverError} />

        <Field
          label="Reason"
          required
          error={clientError || serverFieldErrors.reason}
          hint={hrOnly ? undefined : 'The employee will see this reason.'}
        >
          <CountedTextarea
            rows={4}
            maxLength={REJECT_REASON_MAX}
            value={reason}
            autoFocus
            onChange={(e) => {
              setReason(e.target.value)
              if (clientError) setClientError('')
              if (discardAsk) setDiscardAsk(false)
            }}
          />
        </Field>

        {discardAsk && (
          <div className="warn-discard-bar" role="alert">
            <span className="small">
              <strong>Discard the rejection reason?</strong> Nothing has been saved.
            </span>
            <div className="row-actions" style={{ margin: 0 }}>
              <button type="button" className="btn secondary small-btn" onClick={() => setDiscardAsk(false)}>
                Keep writing
              </button>
              <button type="button" className="btn danger small-btn" onClick={onClose}>
                Discard
              </button>
            </div>
          </div>
        )}

        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={requestClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn danger" disabled={saving} aria-busy={saving}>
            {saving ? 'Rejecting…' : 'Reject'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
