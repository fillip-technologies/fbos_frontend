import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import EntryDecision from '@/features/finance/components/books/EntryDecision.jsx'
import Detail from '@/features/finance/components/Detail.jsx'
import { invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { entryTitle, sourceLabel, sourcePath } from '@/features/finance/ledger.js'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'

// One journal entry: its lines, what made it, and its reversal.
export default function JournalEntryDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const entry = useQuery(['finance-journal-entry', orgId, id], ({ signal }) => ledgerApi.entry(orgId, id, { signal }), { enabled: Boolean(orgId) })
  const [error, setError] = useState(null)
  const [reversing, setReversing] = useState(false)

  if (entry.loading) return <DetailSkeleton />
  if (entry.error) return <ErrorBanner error={entry.error} onRetry={entry.reload} />
  const e = entry.data
  if (!e) return null
  const recordPath = sourcePath(e)
  const isManual = e.source_type === 'manual_journal'
  const canReverse = isManual && e.status === 'posted' && !e.reversal_of_id && hasAccess(user, ACCESS.writeJournals)

  async function reverse() {
    const memo = window.prompt('Why reverse this entry? A mirror entry on the same date takes it back.')
    if (memo === null) return
    setReversing(true)
    setError(null)
    try {
      const reversal = await ledgerApi.reverseEntry(orgId, e.id, memo.trim() ? { memo: memo.trim() } : {})
      invalidateBooks(orgId)
      entry.reload()
      navigate(`/books/entries/${reversal.id}`)
    } catch (err) {
      setError(err)
    } finally {
      setReversing(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className={e.entry_no ? 'mono' : undefined}>{entryTitle(e)}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>{formatDate(e.entry_date)}{e.memo ? `: ${e.memo}` : ''}</p>
        </div>
        <div className="row-actions">
          {e.status === 'reversed' && <StatusBadge status="closed" label="Reversed" />}
          {e.status === 'pending' && <StatusBadge status="pending" label="Not in the books yet" />}
          {e.status === 'rejected' && <StatusBadge status="rejected" label="Rejected" />}
          <EntryDecision orgId={orgId} entry={e} onDone={entry.reload} />
          {canReverse && <button className="btn secondary" onClick={reverse} disabled={reversing} aria-busy={reversing}>Reverse</button>}
        </div>
      </div>
      <ErrorBanner error={error} />

      <div className="panel" style={{ marginBottom: 12 }}>
        <div className="details-grid">
          <Detail label="Made by">
            {e.reversal_of_id ? 'Reversal' : sourceLabel(e.source_type)}
            {recordPath && <> · <Link to={recordPath}>Open the record</Link></>}
          </Detail>
          {e.reversal_of_id && <Detail label="Takes back"><Link to={`/books/entries/${e.reversal_of_id}`}>The original entry</Link></Detail>}
          {e.reversed_by_id && <Detail label="Taken back by"><Link to={`/books/entries/${e.reversed_by_id}`}>Its reversal</Link></Detail>}
          <Detail label="Recorded">{formatDateTime(e.created_at)}</Detail>
          {e.status === 'rejected' && <Detail label="Why it was rejected">{e.reject_reason}</Detail>}
        </div>
      </div>

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th>Account</th><th>Note</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Credit</th></tr>
          </thead>
          <tbody>
            {(e.lines ?? []).map((l) => (
              <tr key={l.id ?? l.line_no}>
                <td><span className="mono">{l.account?.code}</span> {l.account?.name}</td>
                <td className="muted">{l.memo}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{Number(l.debit) ? money(l.debit) : ''}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{Number(l.credit) ? money(l.credit) : ''}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} style={{ fontWeight: 700 }}>Total</td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(e.total, e.currency)}</td>
              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(e.total, e.currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {!isManual && e.status === 'posted' && (
        <p className="hint">This entry follows its record: changing or deleting the record changes the books by itself.</p>
      )}
    </div>
  )
}
