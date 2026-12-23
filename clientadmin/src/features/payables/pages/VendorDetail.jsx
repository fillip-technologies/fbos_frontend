import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { billsApi, vendorCreditsApi, vendorPaymentsApi, vendorsApi } from '@/features/payables/api.js'
import VendorFormDialog from '@/features/payables/components/VendorFormDialog.jsx'
import { billStatusLabel } from '@/features/payables/payables.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function VendorDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageVendors)
  const canBills = hasAccess(user, ACCESS.bills)
  const canWriteBills = hasAccess(user, ACCESS.manageBills)
  const canPay = hasAccess(user, ACCESS.payBills)
  const [editing, setEditing] = useState(false)
  const [actionError, setActionError] = useState(null)

  const vendorQ = useQuery(['vendor', orgId, id], ({ signal }) => vendorsApi.get(orgId, id, { signal }), { enabled: Boolean(orgId && id) })
  const billsQ = useQuery(['bills', orgId, { vendor_id: id }], ({ signal }) => billsApi.list(orgId, { vendor_id: id, limit: 50 }, { signal }), { enabled: Boolean(orgId && id && canBills) })
  const paysQ = useQuery(['vendor-payments', orgId, { vendor_id: id }], ({ signal }) => vendorPaymentsApi.list(orgId, { vendor_id: id, limit: 50 }, { signal }), { enabled: Boolean(orgId && id && canBills) })
  const creditsQ = useQuery(['vendor-credits', orgId, { vendor_id: id }], ({ signal }) => vendorCreditsApi.list(orgId, { vendor_id: id, limit: 50 }, { signal }), { enabled: Boolean(orgId && id && canBills) })

  if (vendorQ.error && !vendorQ.data) return <ErrorBanner error={vendorQ.error} onRetry={vendorQ.reload} />
  if (!vendorQ.data) return <DetailSkeleton />
  const v = vendorQ.data

  async function deactivate() {
    setActionError(null)
    try {
      const updated = await vendorsApi.deactivate(orgId, v.id)
      vendorQ.setData(updated)
      invalidate(['vendors', orgId])
    } catch (err) {
      setActionError(err)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{v.name}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className="mono">{v.code}</span> · {v.vendor_type} {v.is_msme ? '· MSME' : ''}
          </p>
        </div>
        <div className="row-actions">
          {canWriteBills && <Link className="btn secondary" to={`/bills/new?vendor=${v.id}`}>+ New bill</Link>}
          {canPay && <Link className="btn" to={`/pay-bills?vendor=${v.id}`}>Pay bills</Link>}
          {canWrite && <button className="btn secondary" onClick={() => setEditing(true)}>Edit</button>}
          {canWrite && v.status === 'active' && <button className="btn secondary" onClick={deactivate}>Deactivate</button>}
        </div>
      </div>

      <ErrorBanner error={actionError} />

      <div className="panel">
        <div className="grid-2">
          <div><div className="muted small">Balance owed</div><div className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{money(v.balance_owed, 'INR')}</div></div>
          <div><div className="muted small">Advance balance</div><div className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{money(v.advance_balance, 'INR')}</div></div>
          <div><div className="muted small">GSTIN / State</div><div className="mono">{v.gstin || 'Unregistered'} {v.state_code ? `(${v.state_code})` : ''}</div></div>
          <div><div className="muted small">PAN / Default TDS</div><div className="mono">{v.pan || (v.has_pan ? '—' : 'No PAN (20%)')} · {v.default_tds_section || 'None'}</div></div>
          <div><div className="muted small">Terms</div><div>{v.payment_terms_days != null ? `${v.payment_terms_days} days` : 'Company default'} {v.udyam_no ? `· ${v.udyam_no}` : ''}</div></div>
          <div><div className="muted small">Contact</div><div>{v.contact_name || '—'} {v.email ? `· ${v.email}` : ''} {v.phone ? `· ${v.phone}` : ''}</div></div>
          <div><div className="muted small">Bank</div><div className="mono">{v.ifsc || '—'} {v.account_last4 ? `•••• ${v.account_last4}` : ''}</div></div>
          <div><div className="muted small">Status</div><StatusBadge value={v.status} /></div>
        </div>
      </div>

      {canBills && (
        <>
          <div className="panel">
            <h2 style={{ marginTop: 0, fontSize: 16 }}>Bills</h2>
            {(billsQ.data?.data ?? []).length === 0 ? <p className="muted small">No bills yet.</p> : (
              <table className="table">
                <thead><tr><th>Bill</th><th>Date</th><th>Due</th><th>Status</th><th style={{ textAlign: 'right' }}>Total</th><th style={{ textAlign: 'right' }}>Balance</th></tr></thead>
                <tbody>
                  {billsQ.data.data.map((b) => (
                    <tr key={b.id}>
                      <td><Link to={`/bills/${b.id}`} className="mono">{b.bill_no}</Link></td>
                      <td>{b.bill_date}</td>
                      <td>{b.due_date}</td>
                      <td><StatusBadge value={b.status} label={billStatusLabel(b.status)} /></td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(b.net_payable, b.currency)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(b.balance_due, b.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="panel">
            <h2 style={{ marginTop: 0, fontSize: 16 }}>Payments & advances</h2>
            {(paysQ.data?.data ?? []).length === 0 ? <p className="muted small">No payments yet.</p> : (
              <table className="table">
                <thead><tr><th>Date</th><th>Mode</th><th>Reference</th><th style={{ textAlign: 'right' }}>Amount</th><th style={{ textAlign: 'right' }}>Advance left</th></tr></thead>
                <tbody>
                  {paysQ.data.data.map((p) => (
                    <tr key={p.id}>
                      <td>{p.payment_date}</td>
                      <td>{p.mode}</td>
                      <td className="mono">{p.reference || '—'}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(p.amount, p.currency)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(p.unallocated_amount, p.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="panel">
            <h2 style={{ marginTop: 0, fontSize: 16 }}>Vendor credits</h2>
            {(creditsQ.data?.data ?? []).length === 0 ? <p className="muted small">No credits yet.</p> : (
              <table className="table">
                <thead><tr><th>Number</th><th>Date</th><th>Status</th><th style={{ textAlign: 'right' }}>Total</th><th style={{ textAlign: 'right' }}>Unapplied</th></tr></thead>
                <tbody>
                  {creditsQ.data.data.map((c) => (
                    <tr key={c.id}>
                      <td className="mono">{c.credit_no}</td>
                      <td>{c.credit_date}</td>
                      <td><StatusBadge value={c.status} /></td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(c.grand_total, c.currency)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(c.unapplied_amount, c.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {editing && (
        <VendorFormDialog
          orgId={orgId}
          vendor={v}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false)
            vendorQ.setData(saved)
            invalidate(['vendors', orgId])
          }}
        />
      )}
    </div>
  )
}
