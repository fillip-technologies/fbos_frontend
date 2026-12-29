import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { LedgerEntriesLink, MoneyAccountSelect, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { statutoryApi } from '@/features/payables/api.js'
import { STATUTORY_KINDS, statutoryKindLabel, TDS_SECTIONS, tdsSectionLabel } from '@/features/payables/payables.js'
import '@/features/payables/payables.css'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

function RecordStatutoryDialog({ orgId, onClose, onSaved }) {
  const [kind, setKind] = useState('tds')
  const [tdsSection, setTdsSection] = useState('PROFESSIONAL_FEES')
  const [periodMonth, setPeriodMonth] = useState(todayIso().slice(0, 7))
  const [paymentDate, setPaymentDate] = useState(todayIso())
  const [accountId, setAccountId] = useState('')
  const [challanNo, setChallanNo] = useState('')
  const [bsrCode, setBsrCode] = useState('')
  const [amount, setAmount] = useState('')
  const [interest, setInterest] = useState('0')
  const [lateFee, setLateFee] = useState('0')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await statutoryApi.create(orgId, {
        kind,
        tds_section: kind === 'tds' ? tdsSection : null,
        period_month: periodMonth,
        payment_date: paymentDate,
        paid_from_account_id: accountId || null,
        challan_no: challanNo.trim() || null,
        bsr_code: bsrCode.trim() || null,
        amount: String(amount),
        interest: String(interest || '0'),
        late_fee: String(lateFee || '0'),
      })
      onSaved()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title="Record statutory payment" onClose={() => !busy && onClose()} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="sp-kind">Kind</label>
            <select id="sp-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {STATUTORY_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </div>
          {kind === 'tds' && (
            <div className="field">
              <label htmlFor="sp-sec">TDS section</label>
              <select id="sp-sec" value={tdsSection} onChange={(e) => setTdsSection(e.target.value)}>
                {TDS_SECTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor="sp-month">Period month</label>
            <input id="sp-month" type="month" value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="sp-date">Deposit date</label>
            <input id="sp-date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} required />
          </div>
          <MoneyAccountSelect orgId={orgId} id="sp-acct" label="Paid from" value={accountId} onChange={(e) => setAccountId(e.target.value)} />
          <div className="field">
            <label htmlFor="sp-chl">Challan no.</label>
            <input id="sp-chl" value={challanNo} onChange={(e) => setChallanNo(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sp-bsr">BSR code</label>
            <input id="sp-bsr" value={bsrCode} onChange={(e) => setBsrCode(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sp-amt">Tax / contribution amount</label>
            <input id="sp-amt" type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="sp-int">Interest</label>
            <input id="sp-int" type="number" step="0.01" min="0" value={interest} onChange={(e) => setInterest(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sp-fee">Late fee</label>
            <input id="sp-fee" type="number" step="0.01" min="0" value={lateFee} onChange={(e) => setLateFee(e.target.value)} />
          </div>
        </div>
        <div className="pb-dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>Record deposit</button>
        </div>
      </form>
    </Dialog>
  )
}

export default function StatutoryPayments() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageStatutoryPayments)
  const paging = useNumberedPaging()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState(null)

  const query = useQuery(
    ['statutory-payments', orgId, { page: paging.page, limit: paging.limit }],
    ({ signal }) => statutoryApi.list(orgId, { page: paging.page, limit: paging.limit }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = query.data?.data ?? []
  const colCount = canWrite ? 7 : 6

  async function remove(id) {
    setError(null)
    try {
      await statutoryApi.remove(orgId, id)
      invalidate(['statutory-payments', orgId])
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Statutory payments</h1>
          <p className="muted small pb-sub">
            Record TDS (Challan 281), provident fund, ESI and professional tax deposits to clear payables.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => paging.reset()} />
          {canWrite && <button type="button" className="btn" onClick={() => setCreating(true)}>+ Record payment</button>}
        </div>
      </div>

      <ErrorBanner error={error || query.error} onRetry={query.reload} />

      <div className={`panel pb-table-panel${query.refreshing ? ' is-refreshing' : ''}`}>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Kind</th>
              <th>Period</th>
              <th>Challan / BSR</th>
              <th className="pb-num">Total paid</th>
              <th>Ledger</th>
              {canWrite && <th />}
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={colCount} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="center-note">
                  {canWrite
                    ? 'No statutory deposits recorded yet. Use “+ Record payment” to log a deposit.'
                    : 'No statutory deposits recorded yet.'}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td className="pb-nowrap">{formatDate(r.payment_date)}</td>
                  <td>
                    {statutoryKindLabel(r.kind)}
                    {r.tds_section ? <div className="muted small">{tdsSectionLabel(r.tds_section)}</div> : null}
                  </td>
                  <td className="mono pb-nowrap">{r.period_month}</td>
                  <td className="mono pb-nowrap">{r.challan_no || '—'}{r.bsr_code ? ` / ${r.bsr_code}` : ''}</td>
                  <td className="mono pb-num">{money(r.total_paid, 'INR')}</td>
                  <td><LedgerEntriesLink entries={r.ledger_entries} /></td>
                  {canWrite && (
                    <td className="pb-num">
                      <button type="button" className="btn secondary small-btn" onClick={() => remove(r.id)}>Delete</button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(query.data)} disabled={query.loading || query.refreshing} />

      {creating && (
        <RecordStatutoryDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            invalidate(['statutory-payments', orgId])
            invalidateBooks(orgId)
          }}
        />
      )}
    </div>
  )
}
