import { useState } from 'react'
import { ledgerApi } from '@/features/finance/api.js'
import { AccountLedger } from '@/features/finance/components/books/ChartOfAccounts.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'

// Each account's balance on one day as a debit or a credit; the two columns must be equal.
export default function TrialBalance() {
  const { orgId } = useActiveOrg()
  const [asOf, setAsOf] = useState(todayIso())
  const [opened, setOpened] = useState(null)
  const trial = useQuery(['finance-trial-balance', orgId, asOf],
    ({ signal }) => ledgerApi.trialBalance(orgId, asOf, { signal }), { enabled: Boolean(orgId) && Boolean(asOf), keepPrevious: true })
  const rows = trial.data?.data ?? []
  const balanced = trial.data && trial.data.total_debit === trial.data.total_credit

  return (
    <>
      <div className="toolbar">
        <label className="small muted" htmlFor="tb-asof">On</label>
        <input id="tb-asof" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} required />
        {trial.data && (
          <span className={balanced ? 'muted small' : 'field-error'}>
            {balanced ? 'Debits equal credits.' : 'Debits and credits differ: tell support, the books should always balance.'}
          </span>
        )}
      </div>
      <ErrorBanner error={trial.error} onRetry={trial.reload} />
      <div className={`panel${trial.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th style={{ width: 90 }}>Code</th><th>Account</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Credit</th></tr>
          </thead>
          <tbody>
            {trial.loading ? <TableSkeleton cols={4} /> : rows.length === 0 ? (
              <tr><td colSpan={4} className="center-note">Nothing in the books on this day yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.account.id} style={{ cursor: 'pointer' }} onClick={() => setOpened(r.account)}>
                <td className="mono">{r.account.code}</td>
                <td>{r.account.name}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{Number(r.debit) ? money(r.debit) : ''}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{Number(r.credit) ? money(r.credit) : ''}</td>
              </tr>
            ))}
          </tbody>
          {trial.data && rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={2} style={{ fontWeight: 700 }}>Total</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(trial.data.total_debit)}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(trial.data.total_credit)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {opened && <AccountLedger orgId={orgId} account={opened} onClose={() => setOpened(null)} />}
    </>
  )
}
