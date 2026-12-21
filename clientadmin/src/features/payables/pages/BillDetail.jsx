import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { DOCUMENT_SUBJECTS } from '@/features/documents/api.js'
import DocumentPanel from '@/features/documents/components/DocumentPanel.jsx'
import { LedgerEntriesLink, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { billsApi } from '@/features/payables/api.js'
import { billStatusLabel } from '@/features/payables/payables.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function BillDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageBills)
  const canApprove = hasAccess(user, ACCESS.approveBills)
  const canPay = hasAccess(user, ACCESS.payBills)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const query = useQuery(['bill', orgId, id], ({ signal }) => billsApi.get(orgId, id, { signal }), { enabled: Boolean(orgId && id) })
  if (query.error && !query.data) return <ErrorBanner error={query.error} onRetry={query.reload} />
  if (!query.data) return <DetailSkeleton />
  const b = query.data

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
          <thead><tr><th>#</th><th>Kind</th><th>Description</th><th>Qty</th><th style={{ textAlign: 'right' }}>Rate</th><th style={{ textAlign: 'right' }}>Taxable</th><th style={{ textAlign: 'right' }}>GST</th><th>ITC</th></tr></thead>
          <tbody>
            {b.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.line_no}</td>
                <td>{l.line_kind === 'asset' ? 'Fixed asset' : 'Expense'}</td>
                <td>{l.description}{l.asset_id ? <> · <Link to={`/assets/${l.asset_id}`}>Asset</Link></> : null}</td>
                <td className="mono">{l.quantity}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(l.unit_price, b.currency)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(l.taxable_amount, b.currency)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(l.tax_amount, b.currency)}</td>
                <td>{l.itc_claimable ? 'Claimable' : 'Blocked'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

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
