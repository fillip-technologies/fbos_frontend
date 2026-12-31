import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { billsApi, vendorCreditsApi, vendorPaymentsApi, vendorsApi } from '@/features/payables/api.js'
import VendorFormDialog from '@/features/payables/components/VendorFormDialog.jsx'
import { billStatusLabel, creditStatusLabel, paymentModeLabel, tdsSectionLabel, vendorTypeLabel } from '@/features/payables/payables.js'
import '@/features/payables/payables.css'
import { copyAndScheduleWipe } from '@/features/vault/clipboard.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

export default function VendorDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageVendors)
  const canBills = hasAccess(user, ACCESS.bills)
  const canWriteBills = hasAccess(user, ACCESS.manageBills)
  const canPay = hasAccess(user, ACCESS.payBills)
  const canRevealBank = canWrite || canPay
  const [editing, setEditing] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [revealedAccount, setRevealedAccount] = useState(null)
  const [revealing, setRevealing] = useState(false)
  const [revealError, setRevealError] = useState(null)
  const [copied, setCopied] = useState(false)
  const revealReqRef = useRef(0)
  const copyTimerRef = useRef(null)

  function clearRevealed() {
    revealReqRef.current += 1
    clearTimeout(copyTimerRef.current)
    setRevealedAccount(null)
    setRevealing(false)
    setRevealError(null)
    setCopied(false)
  }

  useEffect(() => {
    clearRevealed()
    return () => {
      revealReqRef.current += 1
      clearTimeout(copyTimerRef.current)
    }
  }, [orgId, id])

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

  async function revealAccountNumber() {
    const reqId = ++revealReqRef.current
    setRevealing(true)
    setRevealError(null)
    try {
      const res = await vendorsApi.accountNumber(orgId, v.id)
      if (revealReqRef.current !== reqId) return
      setRevealedAccount(res.account_number)
      setCopied(false)
    } catch (err) {
      if (revealReqRef.current !== reqId) return
      setRevealError(err)
    } finally {
      if (revealReqRef.current === reqId) setRevealing(false)
    }
  }

  async function copyAccountNumber() {
    if (!revealedAccount) return
    clearTimeout(copyTimerRef.current)
    try {
      const ok = await copyAndScheduleWipe(revealedAccount)
      if (!ok) {
        setCopied(false)
        return
      }
      setCopied(true)
      copyTimerRef.current = setTimeout(() => setCopied(false), 3000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {v.name} <StatusBadge status={v.status} />
          </h1>
          <p className="muted small pb-sub">
            <span className="mono">{v.code}</span> · {vendorTypeLabel(v.vendor_type)}{v.is_msme ? ' · MSME' : ''}
          </p>
        </div>
        <div className="row-actions">
          {canWriteBills && <Link className="btn secondary" to={`/bills/new?vendor=${v.id}`}>+ New bill</Link>}
          {canPay && <Link className="btn" to={`/pay-bills?vendor=${v.id}`}>Pay bills</Link>}
          {canWrite && <button type="button" className="btn secondary" onClick={() => setEditing(true)}>Edit</button>}
          {canWrite && v.status === 'active' && <button type="button" className="btn secondary" onClick={deactivate}>Deactivate</button>}
        </div>
      </div>

      <ErrorBanner error={actionError} />

      <div className="panel pb-panel-mb">
        <div className="details-grid">
          <Detail label="Balance owed"><span className="mono pb-balance-value">{money(v.balance_owed, 'INR')}</span></Detail>
          <Detail label="Advance balance"><span className="mono pb-balance-value">{money(v.advance_balance, 'INR')}</span></Detail>
          <Detail label="GSTIN / State">
            <span className="mono">{v.gstin || 'Unregistered'}{v.state_code ? ` (${v.state_code})` : ''}</span>
          </Detail>
          <Detail label="PAN / Default TDS">
            <span className="mono">{v.pan || (v.has_pan ? '—' : 'No PAN (20%)')}</span>
            {v.default_tds_section ? ` · ${tdsSectionLabel(v.default_tds_section)}` : ''}
          </Detail>
          <Detail label="Terms">
            {v.payment_terms_days != null ? `${v.payment_terms_days} days` : 'Company default'}
            {v.udyam_no ? ` · ${v.udyam_no}` : ''}
          </Detail>
          <Detail label="Contact">
            {[v.contact_name, v.email, v.phone].filter(Boolean).join(' · ') || null}
          </Detail>
          <Detail label="Status"><StatusBadge status={v.status} /></Detail>
        </div>
      </div>

      <div className="panel pb-panel-mb">
        <h2 className="pb-section-title">Bank details</h2>
        <ErrorBanner error={revealError} />
        <div className="details-grid">
          <Detail label="Account holder">{v.account_holder_name}</Detail>
          <Detail label="Bank name">{v.bank_name}</Detail>
          <Detail label="Account number">
            {(v.has_account_number || v.account_last4) ? (
              <div>
                <div className="pb-inline-row">
                  <span className="mono">
                    {revealedAccount ?? (v.account_last4 ? `•••• ${v.account_last4}` : '••••')}
                  </span>
                  {v.has_account_number && canRevealBank && (
                    revealedAccount ? (
                      <>
                        <button type="button" className="btn secondary small-btn" onClick={clearRevealed}>Hide</button>
                        <button type="button" className="btn secondary small-btn" onClick={copyAccountNumber}>
                          {copied ? 'Copied' : 'Copy'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn secondary small-btn"
                        disabled={revealing}
                        aria-busy={revealing}
                        onClick={revealAccountNumber}
                      >
                        Show
                      </button>
                    )
                  )}
                </div>
                {!v.has_account_number && v.account_last4 && (
                  <div className="muted small">
                    Only the last 4 digits are saved{canWrite ? '. Edit to add the full number.' : '.'}
                  </div>
                )}
              </div>
            ) : null}
          </Detail>
          <Detail label="IFSC">{v.ifsc ? <span className="mono">{v.ifsc}</span> : null}</Detail>
        </div>
      </div>

      {canBills && (
        <>
          <div className="panel pb-table-panel pb-panel-mb">
            <div className="pb-card-head">
              <h2>Bills</h2>
            </div>
            {(billsQ.data?.data ?? []).length === 0 ? (
              <p className="muted small" style={{ padding: '14px 20px', margin: 0 }}>No bills yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Bill</th>
                    <th>Date</th>
                    <th>Due</th>
                    <th className="pb-num">Total</th>
                    <th className="pb-num">Balance</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {billsQ.data.data.map((b) => (
                    <tr key={b.id} onClick={(e) => { if (!e.target.closest('a, button')) navigate(`/bills/${b.id}`) }}>
                      <td><Link to={`/bills/${b.id}`} className="mono">{b.bill_no}</Link></td>
                      <td className="pb-nowrap">{formatDate(b.bill_date)}</td>
                      <td className="pb-nowrap">{formatDate(b.due_date)}</td>
                      <td className="mono pb-num">{money(b.net_payable, b.currency)}</td>
                      <td className="mono pb-num">{money(b.balance_due, b.currency)}</td>
                      <td><StatusBadge status={b.status} label={billStatusLabel(b.status)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="panel pb-table-panel pb-panel-mb">
            <div className="pb-card-head">
              <h2>Payments &amp; advances</h2>
            </div>
            {(paysQ.data?.data ?? []).length === 0 ? (
              <p className="muted small" style={{ padding: '14px 20px', margin: 0 }}>No payments yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Mode</th>
                    <th>Reference</th>
                    <th className="pb-num">Amount</th>
                    <th className="pb-num">Advance left</th>
                  </tr>
                </thead>
                <tbody>
                  {paysQ.data.data.map((p) => (
                    <tr key={p.id}>
                      <td className="pb-nowrap">{formatDate(p.payment_date)}</td>
                      <td>{paymentModeLabel(p.mode)}</td>
                      <td className="mono">{p.reference || '—'}</td>
                      <td className="mono pb-num">{money(p.amount, p.currency)}</td>
                      <td className="mono pb-num">{money(p.unallocated_amount, p.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="panel pb-table-panel">
            <div className="pb-card-head">
              <h2>Vendor credits</h2>
            </div>
            {(creditsQ.data?.data ?? []).length === 0 ? (
              <p className="muted small" style={{ padding: '14px 20px', margin: 0 }}>No credits yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Number</th>
                    <th>Date</th>
                    <th className="pb-num">Total</th>
                    <th className="pb-num">Unapplied</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {creditsQ.data.data.map((c) => (
                    <tr key={c.id}>
                      <td className="mono">{c.credit_no}</td>
                      <td className="pb-nowrap">{formatDate(c.credit_date)}</td>
                      <td className="mono pb-num">{money(c.grand_total, c.currency)}</td>
                      <td className="mono pb-num">{money(c.unapplied_amount, c.currency)}</td>
                      <td><StatusBadge status={c.status} label={creditStatusLabel(c.status)} /></td>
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
            clearRevealed()
            vendorQ.setData(saved)
            invalidate(['vendors', orgId])
          }}
        />
      )}
    </div>
  )
}
