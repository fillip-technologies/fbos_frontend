import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import { LedgerEntriesLink, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { vendorCreditsApi, vendorsApi } from '@/features/payables/api.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'

export default function VendorCredits() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canPay = hasAccess(user, ACCESS.payBills)
  const paging = useNumberedPaging()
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
      setNoteNo('')
      setDescription('')
      setTaxable('')
      setCgst('0')
      setSgst('0')
      setIgst('0')
      invalidate(['vendor-credits', orgId])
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
          <h1>Vendor credits</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Credit notes from vendors that reduce what the company owes and reverse input GST.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <ErrorBanner error={error || query.error} />

      {canPay && (
        <form className="panel" onSubmit={submit}>
          <h2 style={{ marginTop: 0, fontSize: 16 }}>Record vendor credit</h2>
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
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="vc-desc">Description</label>
              <input id="vc-desc" value={description} onChange={(e) => setDescription(e.target.value)} required />
            </div>
            <div className="field"><label htmlFor="vc-taxable">Taxable amount</label><input id="vc-taxable" type="number" step="0.01" min="0.01" value={taxable} onChange={(e) => setTaxable(e.target.value)} required /></div>
            <div className="field" style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}><label>CGST</label><input type="number" step="0.01" min="0" value={cgst} onChange={(e) => setCgst(e.target.value)} /></div>
              <div style={{ flex: 1 }}><label>SGST</label><input type="number" step="0.01" min="0" value={sgst} onChange={(e) => setSgst(e.target.value)} /></div>
              <div style={{ flex: 1 }}><label>IGST</label><input type="number" step="0.01" min="0" value={igst} onChange={(e) => setIgst(e.target.value)} /></div>
            </div>
          </div>
          <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="submit" className="btn" disabled={busy}>Record credit</button>
          </div>
        </form>
      )}

      <div className="panel">
        {query.loading && !query.data ? <TableSkeleton rows={4} cols={6} /> : rows.length === 0 ? (
          <p className="muted">No vendor credits yet.</p>
        ) : (
          <>
            <table className="table">
              <thead><tr><th>Number</th><th>Vendor</th><th>Date</th><th style={{ textAlign: 'right' }}>Total</th><th style={{ textAlign: 'right' }}>Unapplied</th><th>Status</th><th>Ledger</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.credit_no}</td>
                    <td><Link to={`/vendors/${c.vendor_id}`}>{c.vendor_name || 'Vendor'}</Link></td>
                    <td>{c.credit_date}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(c.grand_total, c.currency)}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(c.unapplied_amount, c.currency)}</td>
                    <td><StatusBadge value={c.status} /></td>
                    <td><LedgerEntriesLink entries={c.ledger_entries} /></td>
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
