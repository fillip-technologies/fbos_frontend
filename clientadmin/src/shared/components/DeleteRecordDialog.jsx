import { useEffect, useState } from 'react'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { canSubmitDelete, requiresNameConfirmation } from '@/shared/utils/deleteRecord.js'

// Shared permanent-deletion modal: previews blockers, cascade deletes, and unlinks before deleting.
export default function DeleteRecordDialog({ title, fallbackName = '', loadImpact, onDelete, onDeleted, onClose }) {
  const [impact, setImpact] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [typedName, setTypedName] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(null)
    setImpact(null)
    setTypedName('')
    setDeleteError(null)

    loadImpact({ signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setImpact(res)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && err?.name !== 'AbortError') {
          setLoadError(err)
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [loadImpact])

  const submitReady = canSubmitDelete({ loading, loadError, impact, typedName, busy })
  const displayName = impact?.name || fallbackName
  const needsName = impact?.can_delete && requiresNameConfirmation(impact.subject_type)

  const handleConfirm = async (e) => {
    e.preventDefault()
    if (!submitReady) return
    setBusy(true)
    setDeleteError(null)
    try {
      await onDelete()
      onDeleted()
    } catch (err) {
      setDeleteError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title={title} onClose={() => !busy && onClose()}>
      <p className="dialog-intro">
        This permanently deletes <strong>{displayName || 'this record'}</strong> and cannot be undone.
      </p>

      {loading && <PanelSkeleton rows={3} />}
      <ErrorBanner error={loadError} />

      {!loading && !loadError && impact && (
        <form onSubmit={handleConfirm}>
          {!impact.can_delete && impact.blockers?.length > 0 && (
            <div className="alert error" role="alert" style={{ marginBottom: 14 }}>
              <strong>Cannot delete this record</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {impact.blockers.map((b, idx) => (
                  <li key={`${b.code}-${idx}`}>{b.message}</li>
                ))}
              </ul>
            </div>
          )}

          {impact.deletes?.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 4 }}>Will be permanently deleted</div>
              <ul className="muted small" style={{ margin: 0, paddingLeft: 18 }}>
                {impact.deletes.map((row) => (
                  <li key={row.kind}>
                    {row.label}
                    {row.count > 0 ? `: ${row.count}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {impact.unlinks?.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 4 }}>Will be kept (link removed)</div>
              <ul className="muted small" style={{ margin: 0, paddingLeft: 18 }}>
                {impact.unlinks.map((row) => (
                  <li key={row.kind}>
                    {row.label}: {row.count}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {impact.can_delete && impact.deletes?.length === 0 && impact.unlinks?.length === 0 && (
            <p className="muted small" style={{ margin: '0 0 12px' }}>
              No linked records elsewhere were found.
            </p>
          )}

          {needsName && (
            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="delete-confirm-name">
                Type <strong>{impact.name}</strong> to confirm <span className="req">*</span>
              </label>
              <input
                id="delete-confirm-name"
                type="text"
                autoComplete="off"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                disabled={busy}
                placeholder={impact.name}
              />
            </div>
          )}

          <ErrorBanner error={deleteError} />

          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn danger" disabled={!submitReady} aria-busy={busy}>
              {busy ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </form>
      )}

      {(loading || loadError) && (
        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>
      )}
    </Dialog>
  )
}
