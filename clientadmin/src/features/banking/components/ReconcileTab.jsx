import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { bankingApi } from '@/features/banking/api.js'
import {
  BANK_ONLY_REASONS,
  RECON_STATUS_BADGE,
  RECON_STATUS_LABELS,
  RECORD_TYPE_LABELS,
  latestBalanceOnOrBefore,
} from '@/features/banking/banking.js'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'

export default function ReconcileTab({ initialAccountId = '', canReconcile }) {
  const { orgId } = useActiveOrg()
  const accountsQuery = useLookup(
    ['banking-accounts', orgId],
    ({ signal }) => bankingApi.accounts(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const accounts = accountsQuery.data?.data ?? []
  const [accountId, setAccountId] = useState(initialAccountId)
  const [selectedReconId, setSelectedReconId] = useState(null)
  const [stmtDate, setStmtDate] = useState(todayIso())
  const [stmtBalance, setStmtBalance] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const selectedAccount = accounts.find((a) => a.id === accountId) || accounts[0]
  const activeAccountId = selectedAccount?.id || ''

  useEffect(() => {
    if (!accountId && accounts[0]?.id) {
      setAccountId(accounts[0].id)
    }
  }, [accountId, accounts])

  useEffect(() => {
    if (selectedAccount) {
      if (selectedAccount.last_statement_date) setStmtDate(selectedAccount.last_statement_date)
      setStmtBalance(latestBalanceOnOrBefore(selectedAccount))
    }
  }, [selectedAccount?.id])

  const historyQuery = useQuery(
    ['banking-reconciliations', orgId, activeAccountId],
    ({ signal }) => bankingApi.reconciliations(orgId, activeAccountId, { signal }),
    { enabled: Boolean(orgId && activeAccountId) },
  )
  const history = historyQuery.data?.data ?? []
  const inProgress = history.find((r) => r.status === 'in_progress')
  const detailId = selectedReconId || inProgress?.id || null

  const detailQuery = useQuery(
    ['banking-reconciliation', orgId, detailId],
    ({ signal }) => bankingApi.getReconciliation(orgId, detailId, { signal }),
    { enabled: Boolean(orgId && detailId) },
  )
  const detail = detailQuery.data

  function refreshAll() {
    invalidate(['banking-reconciliations', orgId])
    invalidate(['banking-reconciliation', orgId])
    invalidate(['banking-accounts', orgId])
    invalidate(['banking-transactions', orgId])
  }

  async function start(e) {
    e.preventDefault()
    if (!activeAccountId) return
    setBusy(true)
    setError(null)
    try {
      const created = await bankingApi.startReconciliation(orgId, activeAccountId, {
        statement_date: stmtDate,
        statement_balance: stmtBalance.trim() || '0.00',
      })
      setSelectedReconId(created.id)
      refreshAll()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function finish(id) {
    if (!window.confirm('Finish this reconciliation? Every statement line up to this date will be locked.')) return
    setBusy(true)
    setError(null)
    try {
      await bankingApi.finishReconciliation(orgId, id)
      refreshAll()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function undo(id) {
    const reason = window.prompt('Why undo this finished reconciliation?')
    if (!reason || !reason.trim()) return
    setBusy(true)
    setError(null)
    try {
      await bankingApi.undoReconciliation(orgId, id, reason.trim())
      refreshAll()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (accountsQuery.loading && !accountsQuery.data) return <PanelSkeleton />
  if (accounts.length === 0) return <div className="panel muted">Add a money account first to reconcile it.</div>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="toolbar">
        <label htmlFor="rec-account" className="small muted">Account</label>
        <select id="rec-account" value={activeAccountId} onChange={(e) => { setAccountId(e.target.value); setSelectedReconId(null) }}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name} ({money(a.books_balance)})</option>
          ))}
        </select>
      </div>

      <ErrorBanner error={error || historyQuery.error || detailQuery.error} />

      {canReconcile && !inProgress && (
        <form className="panel" onSubmit={start}>
          <h3 style={{ marginTop: 0 }}>Start reconciliation</h3>
          <p className="muted small" style={{ marginTop: 0 }}>
            Enter the statement closing date and closing balance from your bank statement (pre-filled from the last imported balance).
          </p>
          <div className="row-actions" style={{ flexWrap: 'wrap', gap: 12 }}>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Statement date</span>
              <input type="date" required value={stmtDate} onChange={(e) => setStmtDate(e.target.value)} />
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Statement balance</span>
              <input type="number" step="0.01" required value={stmtBalance} onChange={(e) => setStmtBalance(e.target.value)} placeholder="0.00" />
            </label>
            <button type="submit" className="btn" disabled={busy} aria-busy={busy} style={{ alignSelf: 'flex-end' }}>
              {busy ? 'Starting…' : 'Start reconciliation'}
            </button>
          </div>
        </form>
      )}

      {detail && (
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h3 style={{ margin: 0 }}>
                Statement as of {formatDate(detail.statement_date)}{' '}
                <StatusBadge status={RECON_STATUS_BADGE[detail.status] || 'inactive'} label={RECON_STATUS_LABELS[detail.status] || detail.status} />
              </h3>
              <p className="muted small" style={{ margin: '2px 0 0' }}>
                {detail.money_account_name}
                {detail.finished_at && ` · Finished ${formatDateTime(detail.finished_at)}`}
                {detail.undo_reason && ` · Undone: ${detail.undo_reason}`}
              </p>
            </div>
            <div className="row-actions">
              {canReconcile && detail.status === 'in_progress' && (
                <button type="button" className="btn" disabled={!detail.can_finish || busy} onClick={() => finish(detail.id)}>
                  {busy ? 'Finishing…' : 'Finish reconciliation'}
                </button>
              )}
              {canReconcile && detail.is_latest_finished && (
                <button type="button" className="btn danger-outline" disabled={busy} onClick={() => undo(detail.id)}>
                  Undo reconciliation
                </button>
              )}
            </div>
          </div>

          <div className="kpis">
            <div className="kpi">
              <div className="kpi-label">Statement balance</div>
              <div className="kpi-value mono">{money(detail.statement_balance)}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Books balance</div>
              <div className="kpi-value mono">{money(detail.books_balance)}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Adjusted books</div>
              <div className="kpi-value mono">{money(detail.adjusted_books_balance)}</div>
            </div>
            <div className={`kpi ${detail.difference !== '0.00' ? 'is-bad' : ''}`}>
              <div className="kpi-label">Difference</div>
              <div className="kpi-value mono">{money(detail.difference)}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
            <div className="panel" style={{ padding: 12 }}>
              <h4 style={{ marginTop: 0 }}>In the bank, not in the books ({detail.bank_only?.length ?? 0})</h4>
              {(detail.bank_only?.length ?? 0) === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>None.</p>
              ) : (
                <table>
                  <thead><tr><th>Date</th><th>Description</th><th>Why</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
                  <tbody>
                    {detail.bank_only.map((item) => (
                      <tr key={`${item.bank_transaction_id}-${item.reason}`}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDate(item.txn_date)}</td>
                        <td className="small">{item.description}</td>
                        <td className="small">
                          {BANK_ONLY_REASONS[item.reason] || item.reason}
                          {item.record_date && <div className="muted">{RECORD_TYPE_LABELS[item.record_type] || item.record_type} on {formatDate(item.record_date)}</div>}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {item.direction === 'in' ? '+' : '−'}{money(item.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="panel" style={{ padding: 12 }}>
              <h4 style={{ marginTop: 0 }}>In the books, not in the bank ({detail.books_only?.length ?? 0})</h4>
              {(detail.books_only?.length ?? 0) === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>None.</p>
              ) : (
                <table>
                  <thead><tr><th>Date</th><th>Entry</th><th style={{ textAlign: 'right' }}>Effect</th></tr></thead>
                  <tbody>
                    {detail.books_only.map((item) => (
                      <tr key={`${item.entry_id}-${item.source_id || ''}`}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDate(item.entry_date)}</td>
                        <td className="small">
                          <Link to={`/books/entries/${item.entry_id}`}>{item.entry_no}</Link>
                          <div className="muted">{item.memo || item.source_type}</div>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(item.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <h3 style={{ padding: '14px 16px 0', margin: 0, fontSize: 16 }}>Reconciliation history</h3>
        <table>
          <thead>
            <tr>
              <th>Statement date</th>
              <th style={{ textAlign: 'right' }}>Statement</th>
              <th style={{ textAlign: 'right' }}>Books</th>
              <th style={{ textAlign: 'right' }}>Uncleared</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {historyQuery.loading && !historyQuery.data ? (
              <TableSkeleton cols={6} />
            ) : history.length === 0 ? (
              <tr><td colSpan={6} className="center-note">No reconciliations yet for this account.</td></tr>
            ) : (
              history.map((r) => (
                <tr key={r.id} onClick={() => setSelectedReconId(r.id)} style={{ cursor: 'pointer' }}>
                  <td>{formatDate(r.statement_date)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(r.statement_balance)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(r.books_balance)}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(r.uncleared_total)}</td>
                  <td><StatusBadge status={RECON_STATUS_BADGE[r.status] || 'inactive'} label={RECON_STATUS_LABELS[r.status] || r.status} /></td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" className="link-btn small" onClick={(e) => { e.stopPropagation(); setSelectedReconId(r.id) }}>
                      View
                    </button>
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
