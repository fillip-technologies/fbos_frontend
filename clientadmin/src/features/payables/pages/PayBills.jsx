import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MoneyAccountSelect, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { billsApi, vendorPaymentsApi, vendorsApi } from '@/features/payables/api.js'
import { fromPaise, paymentModeLabel, toPaise, validateAdvanceAllocation, validateAllocations } from '@/features/payables/payables.js'
import '@/features/payables/payables.css'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

export default function PayBills() {
  const { orgId } = useActiveOrg()
  const [search, setSearch] = useSearchParams()
  const [vendorId, setVendorId] = useState(search.get('vendor') || '')
  const [paymentDate, setPaymentDate] = useState(todayIso())
  const [accountId, setAccountId] = useState('')
  const [amount, setAmount] = useState('')
  const [mode, setMode] = useState('bank_transfer')
  const [reference, setReference] = useState('')
  const [allocMap, setAllocMap] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const [advPaymentId, setAdvPaymentId] = useState('')
  const [advDate, setAdvDate] = useState(todayIso())
  const [advAllocMap, setAdvAllocMap] = useState({})
  const [advBusy, setAdvBusy] = useState(false)

  const vendorsQ = useLookup(['vendors', orgId, 'options'], ({ signal }) => vendorsApi.list(orgId, { status: 'active', limit: 100 }, { signal }), { enabled: Boolean(orgId) })
  const billsQ = useQuery(
    ['bills', orgId, { vendor_id: vendorId, status: 'open,partially_paid' }],
    ({ signal }) => billsApi.list(orgId, { vendor_id: vendorId, status: 'open,partially_paid', limit: 100 }, { signal }),
    { enabled: Boolean(orgId && vendorId) },
  )
  const vendorDetailQ = useQuery(
    ['vendor', orgId, vendorId],
    ({ signal }) => vendorsApi.get(orgId, vendorId, { signal }),
    { enabled: Boolean(orgId && vendorId) },
  )
  const paymentsQ = useQuery(
    ['vendor-payments', orgId, { vendor_id: vendorId }],
    ({ signal }) => vendorPaymentsApi.list(orgId, { vendor_id: vendorId, limit: 100 }, { signal }),
    { enabled: Boolean(orgId && vendorId) },
  )

  const vendors = vendorsQ.data?.data ?? []
  const openBills = billsQ.data?.data ?? []
  const advancePayments = (paymentsQ.data?.data ?? []).filter((p) => toPaise(p.unallocated_amount) > 0)
  const activeAdvance = advancePayments.find((p) => p.id === advPaymentId) || advancePayments[0] || null
  const check = validateAllocations(amount, openBills, allocMap)
  const advCheck = validateAdvanceAllocation(activeAdvance?.unallocated_amount || '0', openBills, advAllocMap)

  function pickVendor(id) {
    setVendorId(id)
    setAllocMap({})
    setAdvPaymentId('')
    setAdvAllocMap({})
    setDone(null)
    setError(null)
    if (id) setSearch({ vendor: id })
    else setSearch({})
  }

  function fillBill(bill) {
    setAllocMap((prev) => ({ ...prev, [bill.id]: bill.balance_due }))
  }

  function fillAdvanceBill(bill) {
    if (!activeAdvance) return
    const otherAllocated = openBills
      .filter((b) => b.id !== bill.id)
      .reduce((acc, b) => acc + toPaise(advAllocMap[b.id]), 0)
    const avail = Math.max(0, toPaise(activeAdvance.unallocated_amount) - otherAllocated)
    const maxForBill = Math.min(toPaise(bill.balance_due), avail)
    setAdvAllocMap((prev) => ({ ...prev, [bill.id]: maxForBill > 0 ? fromPaise(maxForBill) : '' }))
  }

  async function applyAdvance(e) {
    e.preventDefault()
    if (!activeAdvance) return
    if (!advCheck.ok) { setError({ message: advCheck.error }); return }
    setAdvBusy(true)
    setError(null)
    setDone(null)
    try {
      const allocations = openBills
        .map((b) => ({ bill_id: b.id, amount: advAllocMap[b.id] }))
        .filter((a) => a.amount && toPaise(a.amount) > 0)
      await vendorPaymentsApi.allocate(orgId, activeAdvance.id, {
        applied_on: advDate || todayIso(),
        allocations,
      })
      setDone(`Applied ${money(advCheck.allocated, activeAdvance.currency)} from vendor advance.`)
      setAdvAllocMap({})
      invalidate(['bills', orgId])
      invalidate(['bills-aging', orgId])
      invalidate(['vendor', orgId, vendorId])
      invalidate(['vendors', orgId])
      invalidate(['vendor-payments', orgId])
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    } finally {
      setAdvBusy(false)
    }
  }

  async function submit(e) {
    e.preventDefault()
    if (!check.ok) { setError({ message: check.error }); return }
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const allocations = openBills
        .map((b) => ({ bill_id: b.id, amount: allocMap[b.id] }))
        .filter((a) => a.amount && Number(a.amount) > 0)
      const saved = await vendorPaymentsApi.create(orgId, {
        vendor_id: vendorId,
        payment_date: paymentDate,
        paid_from_account_id: accountId || null,
        amount: String(amount),
        mode,
        reference: reference.trim() || null,
        allocations,
      })
      setDone(`Recorded payment of ${money(saved.amount, saved.currency)}. Unallocated advance: ${money(saved.unallocated_amount, saved.currency)}.`)
      setAmount('')
      setReference('')
      setAllocMap({})
      invalidate(['bills', orgId])
      invalidate(['bills-aging', orgId])
      invalidate(['vendor', orgId, vendorId])
      invalidate(['vendors', orgId])
      invalidate(['vendor-payments', orgId])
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
          <h1>Pay bills</h1>
          <p className="muted small pb-sub">
            Settle one or many bills for a vendor in a single payment; any extra becomes a vendor advance.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <ErrorBanner error={error} />
      {done && <div className="alert success pb-panel-mb">{done}</div>}

      <form className="panel" onSubmit={submit}>
        <section className="pb-section">
          <h2 className="pb-section-title">Payment</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="pb-vendor">Vendor</label>
              <select id="pb-vendor" value={vendorId} onChange={(e) => pickVendor(e.target.value)} required>
                <option value="">Choose vendor…</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
              {vendorDetailQ.data && (
                <div className="hint">
                  Total owed: {money(vendorDetailQ.data.balance_owed, 'INR')} · Advance available: {money(vendorDetailQ.data.advance_balance, 'INR')}
                </div>
              )}
            </div>
            <div className="field">
              <label htmlFor="pb-date">Payment date</label>
              <input id="pb-date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="pb-amount">Amount paid</label>
              <input id="pb-amount" type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <MoneyAccountSelect orgId={orgId} id="pb-acct" label="Paid from" value={accountId} onChange={(e) => setAccountId(e.target.value)} />
            <div className="field">
              <label htmlFor="pb-mode">Mode</label>
              <select id="pb-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="bank_transfer">Bank transfer</option>
                <option value="neft">NEFT</option>
                <option value="rtgs">RTGS</option>
                <option value="imps">IMPS</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="pb-ref">Reference / UTR</label>
              <input id="pb-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} />
            </div>
          </div>
        </section>

        {vendorId && (
          <section className="pb-section">
            <h2 className="pb-section-title">Open bills</h2>
            {openBills.length === 0 ? (
              <p className="muted small">No unpaid bills for this vendor. The entire payment will be recorded as a vendor advance.</p>
            ) : (
              <div className="pb-lines-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Bill</th>
                      <th>Due</th>
                      <th className="pb-num">Balance</th>
                      <th className="pb-num">Pay now</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {openBills.map((b) => (
                      <tr key={b.id}>
                        <td><Link to={`/bills/${b.id}`} className="mono">{b.bill_no}</Link></td>
                        <td className="pb-nowrap">{formatDate(b.due_date)}</td>
                        <td className="mono pb-num">{money(b.balance_due, b.currency)}</td>
                        <td className="pb-num">
                          <input
                            className="pb-alloc-input"
                            aria-label={`Pay now for ${b.bill_no}`}
                            type="number"
                            step="0.01"
                            min="0"
                            max={b.balance_due}
                            value={allocMap[b.id] ?? ''}
                            onChange={(e) => setAllocMap((prev) => ({ ...prev, [b.id]: e.target.value }))}
                            placeholder="0.00"
                          />
                        </td>
                        <td className="pb-nowrap">
                          <button type="button" className="btn secondary small-btn" onClick={() => fillBill(b)}>Full</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="pb-summary-line">
              <span>Amount paid: <strong className="mono">{money(amount || '0', 'INR')}</strong></span>
              <span>Allocated: <strong className="mono">{money(check.allocated, 'INR')}</strong></span>
              <span>Vendor advance: <strong className="mono">{money(check.advance, 'INR')}</strong></span>
            </div>
          </section>
        )}

        <div className="pb-form-actions">
          <button type="submit" className="btn" disabled={busy || !vendorId} aria-busy={busy}>Record payment</button>
        </div>
      </form>

      {vendorId && advancePayments.length > 0 && openBills.length > 0 && (
        <form className="panel pb-panel-gap" onSubmit={applyAdvance}>
          <section className="pb-section">
            <h2 className="pb-section-title">Use advance</h2>
            <p className="muted small pb-sub" style={{ marginBottom: 12 }}>
              Apply an unallocated vendor payment or advance to open bills without recording a new payment.
            </p>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="adv-pay">Advance payment</label>
                <select
                  id="adv-pay"
                  value={activeAdvance?.id || ''}
                  onChange={(e) => { setAdvPaymentId(e.target.value); setAdvAllocMap({}) }}
                >
                  {advancePayments.map((p) => (
                    <option key={p.id} value={p.id}>
                      {formatDate(p.payment_date)} · {paymentModeLabel(p.mode)}{p.reference ? ` (${p.reference})` : ''} · {money(p.unallocated_amount, p.currency)} left
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="adv-date">Applied date</label>
                <input id="adv-date" type="date" value={advDate} onChange={(e) => setAdvDate(e.target.value)} required />
              </div>
            </div>
          </section>
          <section className="pb-section">
            <div className="pb-lines-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Bill</th>
                    <th>Due</th>
                    <th className="pb-num">Balance</th>
                    <th className="pb-num">Use advance</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {openBills.map((b) => (
                    <tr key={b.id}>
                      <td><Link to={`/bills/${b.id}`} className="mono">{b.bill_no}</Link></td>
                      <td className="pb-nowrap">{formatDate(b.due_date)}</td>
                      <td className="mono pb-num">{money(b.balance_due, b.currency)}</td>
                      <td className="pb-num">
                        <input
                          className="pb-alloc-input"
                          aria-label={`Use advance for ${b.bill_no}`}
                          type="number"
                          step="0.01"
                          min="0"
                          max={b.balance_due}
                          value={advAllocMap[b.id] ?? ''}
                          onChange={(e) => setAdvAllocMap((prev) => ({ ...prev, [b.id]: e.target.value }))}
                          placeholder="0.00"
                        />
                      </td>
                      <td className="pb-nowrap">
                        <button type="button" className="btn secondary small-btn" onClick={() => fillAdvanceBill(b)}>Max</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pb-summary-line">
              <span>To apply: <strong className="mono">{money(advCheck.allocated, activeAdvance?.currency || 'INR')}</strong></span>
              <span>Left on advance: <strong className="mono">{money(advCheck.remaining, activeAdvance?.currency || 'INR')}</strong></span>
            </div>
          </section>
          <div className="pb-form-actions">
            <button type="submit" className="btn" disabled={advBusy || !advCheck.ok} aria-busy={advBusy}>Apply advance</button>
          </div>
        </form>
      )}
    </div>
  )
}
