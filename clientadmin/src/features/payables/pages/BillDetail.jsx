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
import { billStatusLabel, billTotalsRows, fromPaise, tdsSectionLabel, toPaise, validateCreditApplication } from '@/features/payables/payables.js'
import '@/features/payables/payables.css'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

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
  // null | { kind: 'reject' | 'void', text: '' }
  const [promptDialog, setPromptDialog] = useState(null)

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
  const canEdit = canWrite && ['draft', 'awaiting_approval', 'open'].includes(b.status)
  const canVoid = canWrite && b.status !== 'void' && Number(b.paid_amount) === 0 && Number(b.credit_applied) === 0
  const availableCredits = (creditsQ.data?.data ?? []).filter((c) => toPaise(c.unapplied_amount) > 0)
  const selectedCredit = availableCredits.find((c) => c.id === creditId) || null
  const creditCheck = selectedCredit
    ? validateCreditApplication(selectedCredit.unapplied_amount, b.balance_due, creditAmount)
    : { ok: false, error: 'Choose a vendor credit.' }
  const totalsRows = billTotalsRows(b, { includeBalance: true })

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
      return true
    } catch (err) {
      setError(err)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function submitPromptDialog(e) {
    e.preventDefault()
    if (!promptDialog) return
    const text = promptDialog.text
    const ok = promptDialog.kind === 'reject'
      ? await run(() => billsApi.decide(orgId, b.id, { decision: 'reject', comment: text }))
      : await run(() => billsApi.void(orgId, b.id, text))
    if (ok) setPromptDialog(null)
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            <span className="mono">{b.bill_no}</span>{' '}
            <StatusBadge status={b.status} label={billStatusLabel(b.status)} />
          </h1>
          <p className="muted small pb-sub">
            {b.vendor ? <Link to={`/vendors/${b.vendor.id}`}>{b.vendor.name}</Link> : 'Vendor'}
            {b.vendor_invoice_no ? <> · Invoice <span className="mono">{b.vendor_invoice_no}</span></> : null}
          </p>
        </div>
        <div className="row-actions">
          {(canEdit || canVoid) && (
            <MoreMenu>
              {canEdit && <Link className="more-menu-item" to={`/bills/${b.id}/edit`}>Edit</Link>}
              {canVoid && (
                <button
                  type="button"
                  className="more-menu-item"
                  disabled={busy}
                  onClick={() => { setError(null); setPromptDialog({ kind: 'void', text: '' }) }}
                >
                  Void
                </button>
              )}
            </MoreMenu>
          )}
          {canApprove && b.status === 'awaiting_approval' && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => { setError(null); setPromptDialog({ kind: 'reject', text: '' }) }}
            >
              Reject
            </button>
          )}
          {canWrite && (b.status === 'draft' || b.status === 'rejected') && (
            <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => run(() => billsApi.submit(orgId, b.id))}>
              Submit
            </button>
          )}
          {canApprove && b.status === 'awaiting_approval' && (
            <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => run(() => billsApi.decide(orgId, b.id, { decision: 'approve' }))}>
              Approve
            </button>
          )}
          {canPay && (b.status === 'open' || b.status === 'partially_paid') && (
            <Link className="btn" to={`/pay-bills?vendor=${b.vendor_id}`}>Pay bill</Link>
          )}
        </div>
      </div>

      <ErrorBanner error={promptDialog ? null : error} />
      {b.msme_warning && (
        <div className="alert warning pb-panel-mb">
          MSME vendor: due date is more than 45 days after the bill date.
        </div>
      )}

      <div className="panel pb-panel-mb">
        <div className="details-grid">
          <Detail label="Bill date">{formatDate(b.bill_date)}</Detail>
          <Detail label="Due date">{formatDate(b.due_date)}</Detail>
          <Detail label="Vendor invoice no.">{b.vendor_invoice_no && <span className="mono">{b.vendor_invoice_no}</span>}</Detail>
          <Detail label="Posted to accounts"><LedgerEntriesLink entries={b.ledger_entries} /></Detail>
          <Detail label="Reverse charge">{b.reverse_charge ? 'Yes (self-assessed)' : 'No'}</Detail>
          <Detail label="TDS section">{b.tds_section ? tdsSectionLabel(b.tds_section) : null}</Detail>
          <Detail label="Net payable"><span className="mono">{money(b.net_payable, b.currency)}</span></Detail>
          <Detail label="Balance due"><strong className="mono">{money(b.balance_due, b.currency)}</strong></Detail>
        </div>
        {b.tds_threshold_hint && <p className="hint" style={{ marginBottom: 0 }}>{b.tds_threshold_hint}</p>}
      </div>

      <div className="panel pb-table-panel pb-panel-mb">
        <div className="pb-card-head">
          <h2>Lines</h2>
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Kind</th>
              <th>Description</th>
              <th className="pb-num">Qty</th>
              <th className="pb-num">Rate</th>
              <th className="pb-num">Taxable</th>
              <th className="pb-num">GST</th>
              <th>ITC</th>
              {canCapitalise && <th />}
            </tr>
          </thead>
          <tbody>
            {b.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.line_no}</td>
                <td>{l.line_kind === 'asset' ? 'Fixed asset' : 'Expense'}</td>
                <td>
                  {l.description}
                  {l.asset_id ? <> · <Link to={`/assets/${l.asset_id}`}>Asset</Link></> : null}
                  {l.subscription_id ? <> · <Link to={`/subscriptions/${l.subscription_id}`}>Subscription</Link></> : null}
                </td>
                <td className="mono pb-num">{l.quantity}</td>
                <td className="mono pb-num">{money(l.unit_price, b.currency)}</td>
                <td className="mono pb-num">{money(l.taxable_amount, b.currency)}</td>
                <td className="mono pb-num">{money(l.tax_amount, b.currency)}</td>
                <td>{l.itc_claimable ? 'Claimable' : 'Blocked'}</td>
                {canCapitalise && (
                  <td className="pb-nowrap">
                    <button type="button" className="link-btn" onClick={() => setCapitalising(l)}>Make fixed asset</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pb-totals-wrap">
          <table className="pb-totals" aria-label="Bill totals">
            <tbody>
              {totalsRows.map((row) => (
                <tr key={row.key} className={row.strong ? 'is-strong' : undefined}>
                  <td className={row.strong ? undefined : 'muted'}>{row.label}</td>
                  <td className="mono">{row.negative ? '− ' : ''}{money(row.amount, b.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {capitalising && (
        <MakeFixedAsset
          orgId={orgId}
          line={capitalising}
          billDate={b.bill_date}
          onClose={() => setCapitalising(null)}
          onDone={() => { setCapitalising(null); invalidateBooks(orgId); query.reload() }}
        />
      )}

      {canApplyCredit && availableCredits.length > 0 && (
        <form className="panel pb-panel-mb" onSubmit={applyCredit}>
          <h2 className="pb-section-title">Apply vendor credit</h2>
          <div className="pb-apply-row">
            <div className="field">
              <label htmlFor="bd-credit">Credit note</label>
              <select id="bd-credit" value={creditId} onChange={(e) => pickCredit(e.target.value)} required>
                <option value="">Choose credit…</option>
                {availableCredits.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.credit_no} · {formatDate(c.credit_date)} · {money(c.unapplied_amount, c.currency)} left
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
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
            <div className="field">
              <label htmlFor="bd-credit-date">Applied date</label>
              <input id="bd-credit-date" type="date" value={creditDate} onChange={(e) => setCreditDate(e.target.value)} required />
            </div>
            <div className="field">
              <button type="submit" className="btn" disabled={busy || !creditCheck.ok} aria-busy={busy}>
                Apply to bill
              </button>
            </div>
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

      {promptDialog && (
        <Dialog
          title={promptDialog.kind === 'reject' ? 'Reject bill' : 'Void bill'}
          onClose={() => !busy && setPromptDialog(null)}
        >
          <form onSubmit={submitPromptDialog}>
            <ErrorBanner error={error} />
            <div className="field">
              <label htmlFor="bd-reason">
                {promptDialog.kind === 'reject' ? 'Reason for rejecting this bill' : 'Reason for voiding this bill (optional)'}
              </label>
              <textarea
                id="bd-reason"
                rows={3}
                autoFocus
                value={promptDialog.text}
                onChange={(e) => setPromptDialog((prev) => ({ ...prev, text: e.target.value }))}
              />
            </div>
            <div className="pb-dialog-actions">
              <button type="button" className="btn secondary" onClick={() => setPromptDialog(null)} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="btn danger" disabled={busy} aria-busy={busy}>
                {promptDialog.kind === 'reject' ? 'Reject bill' : 'Void bill'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
