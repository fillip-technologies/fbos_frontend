import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import { LedgerEntriesLink, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { billsApi, vendorCreditsApi, vendorsApi } from '@/features/payables/api.js'
import { creditStatusLabel, fromPaise, toPaise, validateCreditApplication } from '@/features/payables/payables.js'
import '@/features/payables/payables.css'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

function NewCreditDialog({ orgId, vendors, accounts, onClose, onSaved }) {
  const [vendorId, setVendorId] = useState('')
  const [noteNo, setNoteNo] = useState('')
  const [creditDate, setCreditDate] = useState(todayIso())
  const [accountId, setAccountId] = useState('')
  const [description, setDescription] = useState('')
  const [taxable, setTaxable] = useState('')
  const [cgst, setCgst] = useState('0')
  const [sgst, setSgst] = useState('0')
  const [igst, setIgst] = useState('0')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await vendorCreditsApi.create(orgId, {
        vendor_id: vendorId,
        vendor_note_no: noteNo.trim() || null,
        credit_date: creditDate,
        lines: [{
          ledger_account_id: accountId,
          description: description.trim(),
          taxable_amount: String(taxable),
          cgst_amount: String(cgst || '0'),
          sgst_amount: String(sgst || '0'),
          igst_amount: String(igst || '0'),
          itc_claimable: true,
        }],
      })
      onSaved()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title="New vendor credit" onClose={() => !busy && onClose()} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="vc-vendor">Vendor</label>
            <select id="vc-vendor" value={vendorId} onChange={(e) => setVendorId(e.target.value)} required>
              <option value="">Choose vendor…</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="vc-note">Vendor note no.</label>
            <input id="vc-note" value={noteNo} onChange={(e) => setNoteNo(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="vc-date">Credit date</label>
            <input id="vc-date" type="date" value={creditDate} onChange={(e) => setCreditDate(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="vc-acct">Account</label>
            <select id="vc-acct" value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
              <option value="">Choose account…</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
            </select>
          </div>
          <div className="field pb-span-2">
            <label htmlFor="vc-desc">Description</label>
            <input id="vc-desc" value={description} onChange={(e) => setDescription(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="vc-taxable">Taxable amount</label>
            <input id="vc-taxable" type="number" step="0.01" min="0.01" value={taxable} onChange={(e) => setTaxable(e.target.value)} required />
          </div>
          <div className="pb-tax-triple">
            <div className="field">
              <label htmlFor="vc-cgst">CGST</label>
              <input id="vc-cgst" type="number" step="0.01" min="0" value={cgst} onChange={(e) => setCgst(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="vc-sgst">SGST</label>
              <input id="vc-sgst" type="number" step="0.01" min="0" value={sgst} onChange={(e) => setSgst(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="vc-igst">IGST</label>
              <input id="vc-igst" type="number" step="0.01" min="0" value={igst} onChange={(e) => setIgst(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="pb-dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>Record credit</button>
        </div>
      </form>
    </Dialog>
  )
}

export default function VendorCredits() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canPay = hasAccess(user, ACCESS.payBills)
  const paging = useNumberedPaging()
  const [creating, setCreating] = useState(false)
  const [applying, setApplying] = useState(null)

  const query = useQuery(
    ['vendor-credits', orgId, { page: paging.page, limit: paging.limit }],
    ({ signal }) => vendorCreditsApi.list(orgId, { page: paging.page, limit: paging.limit }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const vendorsQ = useLookup(['vendors', orgId, 'options'], ({ signal }) => vendorsApi.list(orgId, { status: 'active', limit: 100 }, { signal }), { enabled: Boolean(orgId && canPay) })
  const accountsQ = useLookup(['finance-ledger-accounts', orgId], ({ signal }) => ledgerApi.accounts(orgId, { activeOnly: true }, { signal }), { enabled: Boolean(orgId && canPay) })

  const rows = query.data?.data ?? []
  const vendors = vendorsQ.data?.data ?? []
  const accounts = (accountsQ.data?.data ?? []).filter((a) => a.account_type === 'expense' || a.sub_type === 'fixed_asset')
  const colCount = canPay ? 8 : 7

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Vendor credits</h1>
          <p className="muted small pb-sub">
            Credit notes from vendors that reduce what the company owes and reverse input GST.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => paging.reset()} />
          {canPay && <button type="button" className="btn" onClick={() => setCreating(true)}>+ New credit</button>}
        </div>
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />

      <div className={`panel pb-table-panel${query.refreshing ? ' is-refreshing' : ''}`}>
        <table>
          <thead>
            <tr>
              <th>Number</th>
              <th>Vendor</th>
              <th>Date</th>
              <th className="pb-num">Total</th>
              <th className="pb-num">Unapplied</th>
              <th>Status</th>
              <th>Ledger</th>
              {canPay && <th />}
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={colCount} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="center-note">
                  {canPay
                    ? 'No vendor credits yet. Use “+ New credit” to record a vendor credit note.'
                    : 'No vendor credits yet.'}
                </td>
              </tr>
            ) : (
              rows.map((c) => (
                <tr key={c.id}>
                  <td className="mono pb-nowrap">{c.credit_no}</td>
                  <td><Link to={`/vendors/${c.vendor_id}`}>{c.vendor_name || 'Vendor'}</Link></td>
                  <td className="pb-nowrap">{formatDate(c.credit_date)}</td>
                  <td className="mono pb-num">{money(c.grand_total, c.currency)}</td>
                  <td className="mono pb-num">{money(c.unapplied_amount, c.currency)}</td>
                  <td><StatusBadge status={c.status} label={creditStatusLabel(c.status)} /></td>
                  <td><LedgerEntriesLink entries={c.ledger_entries} /></td>
                  {canPay && (
                    <td className="pb-num">
                      {toPaise(c.unapplied_amount) > 0 && (
                        <button type="button" className="btn secondary small-btn" onClick={() => setApplying(c)}>
                          Apply to bill
                        </button>
                      )}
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
        <NewCreditDialog
          orgId={orgId}
          vendors={vendors}
          accounts={accounts}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false)
            invalidate(['vendor-credits', orgId])
            invalidateBooks(orgId)
          }}
        />
      )}

      {applying && (
        <ApplyCreditDialog
          orgId={orgId}
          credit={applying}
          onClose={() => setApplying(null)}
          onApplied={() => {
            setApplying(null)
            invalidate(['vendor-credits', orgId])
            invalidate(['bills', orgId])
            invalidate(['bills-aging', orgId])
            invalidate(['vendors', orgId])
            invalidate(['vendor', orgId, applying.vendor_id])
            invalidateBooks(orgId)
          }}
        />
      )}
    </div>
  )
}

function ApplyCreditDialog({ orgId, credit, onClose, onApplied }) {
  const billsQ = useQuery(
    ['bills', orgId, { vendor_id: credit.vendor_id, status: 'open,partially_paid' }],
    ({ signal }) => billsApi.list(orgId, { vendor_id: credit.vendor_id, status: 'open,partially_paid', limit: 100 }, { signal }),
    { enabled: Boolean(orgId && credit.vendor_id) },
  )
  const openBills = billsQ.data?.data ?? []
  const [billId, setBillId] = useState('')
  const [amount, setAmount] = useState('')
  const [appliedOn, setAppliedOn] = useState(todayIso())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const selectedBill = openBills.find((b) => b.id === billId) || null
  const check = selectedBill
    ? validateCreditApplication(credit.unapplied_amount, selectedBill.balance_due, amount)
    : { ok: false, error: 'Choose an open bill.' }

  function pickBill(id) {
    setBillId(id)
    const bill = openBills.find((b) => b.id === id)
    if (bill) {
      const suggested = Math.min(toPaise(credit.unapplied_amount), toPaise(bill.balance_due))
      setAmount(suggested > 0 ? fromPaise(suggested) : '')
    } else {
      setAmount('')
    }
  }

  async function submit(e) {
    e.preventDefault()
    if (!check.ok) { setError({ message: check.error }); return }
    setBusy(true)
    setError(null)
    try {
      await vendorCreditsApi.apply(orgId, credit.id, {
        bill_id: billId,
        amount: check.amount,
        applied_on: appliedOn || todayIso(),
      })
      onApplied()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title={`Apply ${credit.credit_no} to bill`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted small" style={{ marginTop: 0 }}>
          Credit left: <strong className="mono">{money(credit.unapplied_amount, credit.currency)}</strong>
        </p>
        <ErrorBanner error={error || billsQ.error} />
        {openBills.length === 0 ? (
          <p className="muted small">{billsQ.loading ? 'Loading open bills…' : 'No open bills for this vendor.'}</p>
        ) : (
          <div>
            <div className="field">
              <label htmlFor="ac-bill">Open bill</label>
              <select id="ac-bill" value={billId} onChange={(e) => pickBill(e.target.value)} required>
                <option value="">Choose bill…</option>
                {openBills.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bill_no} · due {formatDate(b.due_date)} · {money(b.balance_due, b.currency)} left
                  </option>
                ))}
              </select>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="ac-amount">Amount to apply</label>
                <input
                  id="ac-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="ac-date">Applied date</label>
                <input id="ac-date" type="date" value={appliedOn} onChange={(e) => setAppliedOn(e.target.value)} required />
              </div>
            </div>
          </div>
        )}
        <div className="pb-dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy || !check.ok} aria-busy={busy}>Apply credit</button>
        </div>
      </form>
    </Dialog>
  )
}
