import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { DOCUMENT_SUBJECTS } from '@/features/documents/api.js'
import DocumentPanel from '@/features/documents/components/DocumentPanel.jsx'
import MakeFixedAsset from '@/features/money/components/MakeFixedAsset.jsx'
import { LedgerEntriesLink, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { billsApi, vendorCreditsApi } from '@/features/payables/api.js'
import { billStatusLabel, fromPaise, toPaise, validateCreditApplication } from '@/features/payables/payables.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'

export default function BillDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageBills)
  const canApprove = hasAccess(user, ACCESS.approveBills)
  const canPay = hasAccess(user, ACCESS.payBills)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [creditId, setCreditId] = useState('')
  const [creditAmount, setCreditAmount] = useState('')
  const [creditDate, setCreditDate] = useState(todayIso())
  const [capitalising, setCapitalising] = useState(null)

  const query = useQuery(['bill', orgId, id], ({ signal }) => billsApi.get(orgId, id, { signal }), { enabled: Boolean(orgId && id) })
  const billVendorId = query.data?.vendor_id
  const canApplyCredit = Boolean(
    canPay && query.data && ['open', 'partially_paid'].includes(query.data.status) && toPaise(query.data.balance_due) > 0,
  )
  const creditsQ = useQuery(
    ['vendor-credits', orgId, { vendor_id: billVendorId }],
    ({ signal }) => vendorCreditsApi.list(orgId, { vendor_id: billVendorId, limit: 100 }, { signal }),
    { enabled: Boolean(orgId && billVendorId && canApplyCredit) },
  )
  if (query.error && !query.data) return <ErrorBanner error={query.error} onRetry={query.reload} />
  if (!query.data) return <DetailSkeleton />
  const b = query.data
  const canCapitalise = ['open', 'partially_paid', 'paid'].includes(b.status)
    && hasAccess(user, ACCESS.manageBooks) && hasAccess(user, ACCESS.writeJournals)
  const availableCredits = (creditsQ.data?.data ?? []).filter((c) => toPaise(c.unapplied_amount) > 0)
  const selectedCredit = availableCredits.find((c) => c.id === creditId) || null
  const creditCheck = selectedCredit
    ? validateCreditApplication(selectedCredit.unapplied_amount, b.balance_due, creditAmount)
    : { ok: false, error: 'Choose a vendor credit.' }

  function pickCredit(cid) {
    setCreditId(cid)
    const c = availableCredits.find((x) => x.id === cid)
    if (c) {
      const suggested = Math.min(toPaise(c.unapplied_amount), toPaise(b.balance_due))
      setCreditAmount(suggested > 0 ? fromPaise(suggested) : '')
    } else {
      setCreditAmount('')
    }
  }

  async function applyCredit(e) {
    e.preventDefault()
    if (!selectedCredit || !creditCheck.ok) { setError({ message: creditCheck.error }); return }
    setBusy(true)
    setError(null)
    try {
      await vendorCreditsApi.apply(orgId, selectedCredit.id, {
        bill_id: b.id,
        amount: creditCheck.amount,
        applied_on: creditDate || todayIso(),
      })
      const updated = await billsApi.get(orgId, b.id)
      query.setData(updated)
      setCreditId('')
      setCreditAmount('')
      invalidate(['bills', orgId])
      invalidate(['bills-aging', orgId])
      invalidate(['vendor-credits', orgId])
      invalidate(['vendors', orgId])
      invalidate(['vendor', orgId, b.vendor_id])
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      const updated = await action()
      query.setData(updated)
      invalidate(['bills', orgId])
      invalidate(['bills-aging', orgId])
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="mono">{b.bill_no}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {b.vendor ? <Link to={`/vendors/${b.vendor.id}`}>{b.vendor.name}</Link> : 'Vendor'}
            {b.vendor_invoice_no ? ` · Invoice ${b.vendor_invoice_no}` : ''}
          </p>
        </div>
        <div className="row-actions">
          <StatusBadge value={b.status} label={billStatusLabel(b.status)} />
          {canWrite && (b.status === 'draft' || b.status === 'rejected') && (
            <button className="btn" disabled={busy} onClick={() => run(() => billsApi.submit(orgId, b.id))}>Submit</button>
          )}
          {canApprove && b.status === 'awaiting_approval' && (
            <>
              <button className="btn" disabled={busy} onClick={() => run(() => billsApi.decide(orgId, b.id, { decision: 'approve' }))}>Approve</button>
              <button className="btn secondary" disabled={busy} onClick={() => {
                const comment = window.prompt('Reason for rejecting this bill:')
                if (comment !== null) run(() => billsApi.decide(orgId, b.id, { decision: 'reject', comment }))
              }}>Reject</button>
            </>
          )}
          {canPay && (b.status === 'open' || b.status === 'partially_paid') && (
            <Link className="btn" to={`/pay-bills?vendor=${b.vendor_id}`}>Pay bill</Link>
          )}
          {canWrite && ['draft', 'awaiting_approval', 'open'].includes(b.status) && (
            <Link className="btn secondary" to={`/bills/${b.id}/edit`}>Edit</Link>
          )}
          {canWrite && b.status !== 'void' && Number(b.paid_amount) === 0 && Number(b.credit_applied) === 0 && (
            <button className="btn secondary" disabled={busy} onClick={() => {
              const reason = window.prompt('Reason for voiding this bill (optional):')
              if (reason !== null) run(() => billsApi.void(orgId, b.id, reason))
            }}>Void</button>
          )}
        </div>
      </div>

      <ErrorBanner error={error} />
      {b.msme_warning && <div className="panel" style={{ borderLeft: '4px solid #f59e0b' }}>MSME vendor: due date is more than 45 days after the bill date.</div>}

      <div className="panel">
        <div className="grid-2">
          <div><div className="muted small">Bill date / Due date</div><div>{b.bill_date} → {b.due_date}</div></div>
          <div><div className="muted small">Posted to accounts</div><LedgerEntriesLink entries={b.ledger_entries} /></div>
          <div><div className="muted small">Taxable</div><div className="mono">{money(b.taxable_total, b.currency)}</div></div>
          <div><div className="muted small">GST {b.reverse_charge ? '(Reverse charge)' : ''}</div><div className="mono">{money(b.tax_total, b.currency)} (CGST {money(b.cgst_total, b.currency)} · SGST {money(b.sgst_total, b.currency)} · IGST {money(b.igst_total, b.currency)})</div></div>
          <div><div className="muted small">TDS {b.tds_section ? `(${b.tds_section})` : ''}</div><div className="mono">{money(b.tds_amount, b.currency)}</div></div>
          <div><div className="muted small">Net payable / Balance due</div><div className="mono"><strong>{money(b.net_payable, b.currency)}</strong> / {money(b.balance_due, b.currency)}</div></div>
        </div>
        {b.tds_threshold_hint && <p className="hint" style={{ marginBottom: 0 }}>{b.tds_threshold_hint}</p>}
      </div>

      <div className="panel">
        <h2 style={{ marginTop: 0, fontSize: 16 }}>Lines</h2>
        <table className="table">
          <thead><tr><th>#</th><th>Kind</th><th>Description</th><th>Qty</th><th style={{ textAlign: 'right' }}>Rate</th><th style={{ textAlign: 'right' }}>Taxable</th><th style={{ textAlign: 'right' }}>GST</th><th>ITC</th>{canCapitalise && <th />}</tr></thead>
          <tbody>
            {b.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.line_no}</td>
                <td>{l.line_kind === 'asset' ? 'Fixed asset' : 'Expense'}</td>
                <td>{l.description}{l.asset_id ? <> · <Link to={`/assets/${l.asset_id}`}>Asset</Link></> : null}{l.subscription_id ? <> · <Link to={`/subscriptions/${l.subscription_id}`}>Subscription</Link></> : null}</td>
                <td className="mono">{l.quantity}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(l.unit_price, b.currency)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(l.taxable_amount, b.currency)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(l.tax_amount, b.currency)}</td>
                <td>{l.itc_claimable ? 'Claimable' : 'Blocked'}</td>
                {canCapitalise && (
                  <td><button type="button" className="link-btn" onClick={() => setCapitalising(l)}>Make fixed asset</button></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {capitalising && (
        <MakeFixedAsset orgId={orgId} line={capitalising} billDate={b.bill_date} onClose={() => setCapitalising(null)}
          onDone={() => { setCapitalising(null); invalidateBooks(orgId); query.reload() }} />
      )}

      {canApplyCredit && availableCredits.length > 0 && (
        <form className="panel" onSubmit={applyCredit}>
          <h2 style={{ marginTop: 0, fontSize: 16 }}>Apply vendor credit</h2>
          <div className="row-actions" style={{ flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
            <div className="field" style={{ minWidth: 240, flex: 1 }}>
              <label htmlFor="bd-credit">Credit note</label>
              <select id="bd-credit" value={creditId} onChange={(e) => pickCredit(e.target.value)} required>
                <option value="">Choose credit…</option>
                {availableCredits.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.credit_no} · {c.credit_date} · {money(c.unapplied_amount, c.currency)} left
                  </option>
                ))}
              </select>
            </div>
            <div className="field" style={{ width: 150 }}>
              <label htmlFor="bd-credit-amt">Amount</label>
              <input
                id="bd-credit-amt"
                type="number"
                step="0.01"
                min="0.01"
                value={creditAmount}
                onChange={(e) => setCreditAmount(e.target.value)}
                required
              />
            </div>
            <div className="field" style={{ width: 160 }}>
              <label htmlFor="bd-credit-date">Applied date</label>
              <input id="bd-credit-date" type="date" value={creditDate} onChange={(e) => setCreditDate(e.target.value)} required />
            </div>
            <button type="submit" className="btn" disabled={busy || !creditCheck.ok} aria-busy={busy}>
              Apply to bill
            </button>
          </div>
        </form>
      )}

      <DocumentPanel
        orgId={orgId}
        subjectType={DOCUMENT_SUBJECTS.bill}
        subjectId={b.id}
        canAttach={canWrite}
        title="Vendor invoice & attachments"
        emptyText="No vendor invoice PDF attached yet."
      />
    </div>
  )
}
