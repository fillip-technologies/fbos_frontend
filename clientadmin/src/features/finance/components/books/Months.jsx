import { useState } from 'react'
import { ledgerApi } from '@/features/finance/api.js'
import { invalidateBooks } from '@/features/finance/components/books/ChartOfAccounts.jsx'
import { monthLabel } from '@/features/finance/ledger.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDateTime } from '@/shared/utils/format.js'

// The months of a fiscal year; closing one stops anything dated in it from changing.
export default function Months({ canClose }) {
  const { orgId } = useActiveOrg()
  const [on, setOn] = useState(todayIso())
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const list = useQuery(['finance-periods', orgId, on], ({ signal }) => ledgerApi.periods(orgId, on, { signal }), { enabled: Boolean(orgId) && Boolean(on), keepPrevious: true })
  const rows = list.data?.data ?? []

  async function change(period, status) {
    let reason
    if (status === 'open') {
      reason = window.prompt(`Why open ${monthLabel(period)} again?`)
      if (!reason || !reason.trim()) return
    } else if (!window.confirm(`Close ${monthLabel(period)}? Nothing dated in it can then be recorded or changed until it is opened again.`)) {
      return
    }
    setBusyId(period.id)
    setError(null)
    try {
      await ledgerApi.updatePeriod(orgId, period.id, reason ? { status, reason: reason.trim() } : { status })
      list.reload()
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <div className="toolbar">
        <label className="small muted" htmlFor="mo-on">Fiscal year with</label>
        <input id="mo-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} required />
        {rows[0] && <span className="muted small">Fiscal year {rows[0].fiscal_year}, from the company’s fiscal year start.</span>}
      </div>
      <ErrorBanner error={error || list.error} onRetry={list.error ? list.reload : undefined} />
      <div className={`panel${list.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Month</th><th>Books</th><th>Last change</th><th /></tr></thead>
          <tbody>
            {list.loading ? <TableSkeleton cols={4} /> : rows.map((p) => (
              <tr key={p.id}>
                <td>{monthLabel(p)}</td>
                <td><StatusBadge status={p.status === 'open' ? 'active' : 'closed'} label={p.status === 'open' ? 'Open' : 'Closed'} /></td>
                <td className="small">
                  {p.status === 'closed' && p.closed_at && `Closed ${formatDateTime(p.closed_at)}`}
                  {p.status === 'open' && p.reopened_at && <>Opened again {formatDateTime(p.reopened_at)}: {p.reopen_reason}</>}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {canClose && (
                    <button type="button" className="btn secondary small-btn" disabled={busyId === p.id} aria-busy={busyId === p.id}
                      onClick={() => change(p, p.status === 'open' ? 'closed' : 'open')}>
                      {p.status === 'open' ? 'Close month' : 'Open again'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
