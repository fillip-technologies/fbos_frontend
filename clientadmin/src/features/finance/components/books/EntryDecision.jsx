import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import { invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { decisionRights, isDayShut } from '@/features/finance/ledger.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// Approve or reject a waiting entry. An entry whose day has since been locked or closed can only be rejected.
export default function EntryDecision({ orgId, entry, onDone }) {
  const { user } = useAuth()
  const rights = decisionRights(entry, user?.id, hasAccess(user, ACCESS.approveJournals))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')

  if (!rights.reject) return null

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setRejecting(false)
      invalidateBooks(orgId)
      onDone?.()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    // Clicks stay here: in the queue the row around this opens the entry.
    <div onClick={(e) => e.stopPropagation()}>
      <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
        {rights.approve && (
          <button type="button" className="btn small-btn" disabled={busy} aria-busy={busy} onClick={() => run(() => ledgerApi.approveEntry(orgId, entry.id))}>
            Approve
          </button>
        )}
        <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>
      </div>
      {rights.own && <p className="hint" style={{ margin: '4px 0 0' }}>You made this, so someone else approves it.</p>}
      {!rejecting && <ErrorBanner error={error} />}
      {!rejecting && isDayShut(error?.code) && (
        <p className="hint" style={{ margin: '4px 0 0' }}>It cannot be approved while that day is shut. Reject it, or open the day again first.</p>
      )}
      {rejecting && (
        <Dialog title="Reject entry" onClose={() => setRejecting(false)}>
          <form onSubmit={(e) => { e.preventDefault(); run(() => ledgerApi.rejectEntry(orgId, entry.id, reason.trim())) }}>
            <ErrorBanner error={error} />
            <div className="field">
              <label htmlFor={`reject-${entry.id}`}>Why</label>
              <textarea id={`reject-${entry.id}`} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={500} rows={3} />
              <div className="hint">The person who made the entry can read this.</div>
            </div>
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn secondary" onClick={() => setRejecting(false)}>Cancel</button>
              <button className="btn" disabled={busy || reason.trim().length < 3} aria-busy={busy}>Reject entry</button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
