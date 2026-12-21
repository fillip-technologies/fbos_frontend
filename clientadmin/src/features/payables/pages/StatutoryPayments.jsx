import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { LedgerEntriesLink, MoneyAccountSelect, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { statutoryApi } from '@/features/payables/api.js'
import { STATUTORY_KINDS, TDS_SECTIONS } from '@/features/payables/payables.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'

export default function StatutoryPayments() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageStatutoryPayments)
  const paging = useNumberedPaging()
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

  const query = useQuery(
    ['statutory-payments', orgId, { page: paging.page, limit: paging.limit }],
    ({ signal }) => statutoryApi.list(orgId, { page: paging.page, limit: paging.limit }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = query.data?.data ?? []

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
      setAmount('')
      setInterest('0')
      setLateFee('0')
      setChallanNo('')
      setBsrCode('')
      invalidate(['statutory-payments', orgId])
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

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
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Record TDS (Challan 281), provident fund, ESI and professional tax deposits to clear payables.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <ErrorBanner error={error || query.error} />

      {canWrite && (
        <form className="panel" onSubmit={submit}>
          <h2 style={{ marginTop: 0, fontSize: 16 }}>Record statutory deposit</h2>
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
            <div className="field" style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}><label htmlFor="sp-int">Interest</label><input id="sp-int" type="number" step="0.01" min="0" value={interest} onChange={(e) => setInterest(e.target.value)} /></div>
              <div style={{ flex: 1 }}><label htmlFor="sp-fee">Late fee</label><input id="sp-fee" type="number" step="0.01" min="0" value={lateFee} onChange={(e) => setLateFee(e.target.value)} /></div>
            </div>
          </div>
          <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="submit" className="btn" disabled={busy}>Record deposit</button>
          </div>
        </form>
      )}

      <div className="panel">
        {query.loading && !query.data ? <TableSkeleton rows={4} cols={6} /> : rows.length === 0 ? (
          <p className="muted">No statutory deposits recorded yet.</p>
        ) : (
          <>
            <table className="table">
              <thead><tr><th>Date</th><th>Kind</th><th>Period</th><th>Challan / BSR</th><th style={{ textAlign: 'right' }}>Total paid</th><th>Ledger</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.payment_date}</td>
                    <td>{r.kind.toUpperCase()}{r.tds_section ? ` · ${r.tds_section}` : ''}</td>
                    <td className="mono">{r.period_month}</td>
                    <td className="mono">{r.challan_no || '—'}{r.bsr_code ? ` / ${r.bsr_code}` : ''}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(r.total_paid, 'INR')}</td>
                    <td><LedgerEntriesLink entries={r.ledger_entries} /></td>
                    <td>{canWrite && <button className="btn secondary" onClick={() => remove(r.id)}>Delete</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager paging={paging} meta={query.data?.page} busy={query.refreshing} />
          </>
        )}
      </div>
    </div>
  )
}
