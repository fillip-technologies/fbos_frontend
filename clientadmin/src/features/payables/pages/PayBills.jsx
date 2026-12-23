import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MoneyAccountSelect, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { billsApi, vendorPaymentsApi, vendorsApi } from '@/features/payables/api.js'
import { fromPaise, toPaise, validateAdvanceAllocation, validateAllocations } from '@/features/payables/payables.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'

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
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Settle one or many bills for a vendor in a single payment; any extra becomes a vendor advance.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <ErrorBanner error={error} />
      {done && <div className="panel" style={{ borderLeft: '4px solid #16a34a' }}>{done}</div>}

      <form className="panel" onSubmit={submit}>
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

        {vendorId && (
          <>
            <h2 style={{ fontSize: 15, marginTop: 16 }}>Open bills</h2>
            {openBills.length === 0 ? (
              <p className="muted small">No unpaid bills for this vendor. The entire payment will be recorded as a vendor advance.</p>
            ) : (
              <table className="table">
                <thead><tr><th>Bill</th><th>Due</th><th style={{ textAlign: 'right' }}>Balance</th><th style={{ textAlign: 'right' }}>Pay now</th><th /></tr></thead>
                <tbody>
                  {openBills.map((b) => (
                    <tr key={b.id}>
                      <td><Link to={`/bills/${b.id}`} className="mono">{b.bill_no}</Link></td>
                      <td>{b.due_date}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(b.balance_due, b.currency)}</td>
                      <td style={{ textAlign: 'right', width: 150 }}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={b.balance_due}
                          value={allocMap[b.id] ?? ''}
                          onChange={(e) => setAllocMap((prev) => ({ ...prev, [b.id]: e.target.value }))}
                          placeholder="0.00"
                        />
                      </td>
                      <td><button type="button" className="btn secondary" onClick={() => fillBill(b)}>Full</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="hint">
              Allocated: <strong className="mono">{money(check.allocated, 'INR')}</strong> ·
              Vendor advance: <strong className="mono">{money(check.advance, 'INR')}</strong>
            </p>
          </>
        )}

        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="submit" className="btn" disabled={busy || !vendorId} aria-busy={busy}>Record payment</button>
        </div>
      </form>

      {vendorId && advancePayments.length > 0 && openBills.length > 0 && (
        <form className="panel" onSubmit={applyAdvance} style={{ marginTop: 16 }}>
          <h2 style={{ marginTop: 0, fontSize: 16 }}>Use advance</h2>
          <p className="muted small" style={{ marginTop: 0 }}>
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
                    {p.payment_date} · {p.mode}{p.reference ? ` (${p.reference})` : ''} · {money(p.unallocated_amount, p.currency)} left
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="adv-date">Applied date</label>
              <input id="adv-date" type="date" value={advDate} onChange={(e) => setAdvDate(e.target.value)} required />
            </div>
          </div>
          <table className="table">
            <thead><tr><th>Bill</th><th>Due</th><th style={{ textAlign: 'right' }}>Balance</th><th style={{ textAlign: 'right' }}>Use advance</th><th /></tr></thead>
            <tbody>
              {openBills.map((b) => (
                <tr key={b.id}>
                  <td><Link to={`/bills/${b.id}`} className="mono">{b.bill_no}</Link></td>
                  <td>{b.due_date}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(b.balance_due, b.currency)}</td>
                  <td style={{ textAlign: 'right', width: 150 }}>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={b.balance_due}
                      value={advAllocMap[b.id] ?? ''}
                      onChange={(e) => setAdvAllocMap((prev) => ({ ...prev, [b.id]: e.target.value }))}
                      placeholder="0.00"
                    />
                  </td>
                  <td><button type="button" className="btn secondary" onClick={() => fillAdvanceBill(b)}>Max</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">
            To apply: <strong className="mono">{money(advCheck.allocated, activeAdvance?.currency || 'INR')}</strong> ·
            Left on advance: <strong className="mono">{money(advCheck.remaining, activeAdvance?.currency || 'INR')}</strong>
          </p>
          <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn" disabled={advBusy || !advCheck.ok} aria-busy={advBusy}>Apply advance</button>
          </div>
        </form>
      )}
    </div>
  )
}
