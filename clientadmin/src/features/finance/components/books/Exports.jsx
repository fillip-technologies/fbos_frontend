import { useState } from 'react'
import { exportsApi } from '@/features/money/accountingApi.js'
import { defaultFiscalYearRange } from '@/features/money/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDateTime } from '@/shared/utils/format.js'
import { saveFile } from '@/shared/utils/saveFile.js'

const TARGETS = { tally: { label: 'Tally (XML)', extension: 'zip' }, zoho: { label: 'Zoho Books (CSV)', extension: 'csv' } }

// The books as a file for the accountant's own software.
export default function Exports() {
  const { orgId } = useActiveOrg()
  const initial = defaultFiscalYearRange()
  const [target, setTarget] = useState('tally')
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const list = useQuery(['finance-exports', orgId], ({ signal }) => exportsApi.list(orgId, { signal }), { enabled: Boolean(orgId) })
  const rows = list.data ?? []

  async function run(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      saveFile(`${target}_${from}_${to}.${TARGETS[target].extension}`, await exportsApi.create(orgId, { target, from, to }))
      list.reload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="panel">
        <p className="muted small" style={{ marginTop: 0 }}>
          {target === 'tally'
            ? 'A zip of two files: import the ledgers first, then the vouchers.'
            : 'In Zoho Books, import it under Accountant, Manual journals, and match the columns when asked.'}
          {' '}There is one receivables and one payables ledger, not one per customer or vendor. A range that starts after your
          opening balances leaves them out, so export from the start of your books, or from a year your software already holds.
        </p>
        <ErrorBanner error={error} />
        <form className="toolbar" onSubmit={run}>
          <select aria-label="For" value={target} onChange={(e) => setTarget(e.target.value)}>
            {Object.entries(TARGETS).map(([value, t]) => <option key={value} value={value}>{t.label}</option>)}
          </select>
          <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} required />
          <input type="date" aria-label="To date" value={to} min={from} onChange={(e) => setTo(e.target.value)} required />
          <button className="btn" disabled={busy} aria-busy={busy}>Download</button>
        </form>
      </div>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Made</th><th>For</th><th>Dates</th><th style={{ textAlign: 'right' }}>Entries</th></tr></thead>
          <tbody>
            {list.loading ? <TableSkeleton cols={4} /> : rows.length === 0 ? (
              <tr><td colSpan={4} className="center-note">Nothing exported yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id}>
                <td className="small">{formatDateTime(r.exported_at)}</td>
                <td>{TARGETS[r.target_system]?.label ?? r.target_system}</td>
                <td>{r.period_from} to {r.period_to}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{r.entry_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
