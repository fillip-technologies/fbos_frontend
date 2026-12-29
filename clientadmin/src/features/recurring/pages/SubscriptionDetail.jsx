import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import '@/features/payables/payables.css'
import { subscriptionsApi } from '@/features/recurring/api.js'
import {
  billingLabel,
  billTimingLabel,
  MANAGED_BY_LABELS,
  periodLabel,
  renewalBadge,
  renewalBadgeClass,
  sourceLabel,
  STATUS_LABELS,
} from '@/features/recurring/rules.js'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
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

export default function SubscriptionDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageSubscriptions)
  const [actionError, setActionError] = useState(null)
  const [warnings, setWarnings] = useState([])
  const [busy, setBusy] = useState(false)
  const [chargeDesc, setChargeDesc] = useState('')
  const [chargeQty, setChargeQty] = useState('1')
  const [chargePrice, setChargePrice] = useState('')
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false)
  const [cancelError, setCancelError] = useState(null)

  const query = useQuery(
    ['subscription', orgId, id],
    ({ signal }) => subscriptionsApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const sub = query.data
  const readOnly = sub?.source === 'contract_term'
  const canEdit = canWrite && !readOnly

  async function runAction(fn) {
    setActionError(null)
    setBusy(true)
    try {
      const res = await fn()
      if (res?.warnings?.length) setWarnings(res.warnings)
      query.reload()
      return true
    } catch (err) {
      setActionError(err)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function confirmCancel(e) {
    e.preventDefault()
    setCancelError(null)
    setBusy(true)
    try {
      const res = await subscriptionsApi.cancel(orgId, sub.id, {})
      if (res?.warnings?.length) setWarnings(res.warnings)
      setCancelDialogOpen(false)
      query.reload()
    } catch (err) {
      setCancelError(err)
    } finally {
      setBusy(false)
    }
  }

  async function addCharge(e) {
    e.preventDefault()
    if (!chargeDesc.trim() || !chargePrice) return
    await runAction(async () => {
      await subscriptionsApi.addCharge(orgId, id, {
        description: chargeDesc.trim(),
        quantity: Number(chargeQty) || 1,
        unit_price: chargePrice,
      })
      setChargeDesc('')
      setChargeQty('1')
      setChargePrice('')
    })
  }

  if (query.loading && !sub) return <DetailSkeleton />
  if (query.error && !sub) return <ErrorBanner error={query.error} onRetry={query.reload} />
  if (!sub) return null

  const rawBadge = renewalBadge(sub.renewal_date || sub.end_date)
  const badge = rawBadge && rawBadge.days <= 30 ? rawBadge : null
  const ms = sub.margin_summary
  const canRenew = canEdit && sub.status !== 'cancelled' && ['month', 'quarter', 'half_year', 'year'].includes(sub.period)
  const canPause = canEdit && sub.status === 'active'
  const canResume = canEdit && sub.status === 'paused'
  const canCancel = canEdit && sub.status !== 'cancelled'
  const hasMore = canPause || canResume || canCancel

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {sub.name} <StatusBadge status={sub.status} label={STATUS_LABELS[sub.status]} />
          </h1>
          <p className="muted small pb-sub">
            Customer: <Link to={`/customers/${sub.customer_id}`}>{sub.customer_name || sub.customer_id}</Link>
            {sub.vendor_name ? ` · Provider: ${sub.vendor_name}` : ''}
            {sub.category ? ` · ${sub.category}` : ''}
            {` · ${sourceLabel(sub.source)}`}
          </p>
        </div>
        <div className="row-actions">
          {readOnly && sub.contract_id && (
            <Link className="btn secondary" to={`/contracts/${sub.contract_id}`}>Open contract</Link>
          )}
          {hasMore && (
            <MoreMenu>
              {canPause && (
                <button
                  type="button"
                  className="more-menu-item"
                  disabled={busy}
                  onClick={() => runAction(() => subscriptionsApi.pause(orgId, sub.id))}
                >
                  Pause
                </button>
              )}
              {canResume && (
                <button
                  type="button"
                  className="more-menu-item"
                  disabled={busy}
                  title="Paused periods are not billed. Resuming restarts billing from the current period."
                  onClick={() => runAction(() => subscriptionsApi.resume(orgId, sub.id))}
                >
                  Resume
                </button>
              )}
              {canCancel && (
                <button
                  type="button"
                  className="more-menu-item"
                  disabled={busy}
                  onClick={() => {
                    setCancelError(null)
                    setCancelDialogOpen(true)
                  }}
                >
                  Cancel subscription
                </button>
              )}
            </MoreMenu>
          )}
          {canEdit && <Link className="btn secondary" to={`/subscriptions/${sub.id}/edit`}>Edit</Link>}
          {canRenew && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              aria-busy={busy}
              onClick={() => runAction(() => subscriptionsApi.renew(orgId, sub.id, { apply_uplift: true }))}
            >
              Renew
            </button>
          )}
        </div>
      </div>

      {(readOnly || (canEdit && sub.status === 'paused' && sub.billing === 'invoice') || warnings.length > 0) && (
        <div className="pb-alert-stack">
          {readOnly && (
            <div className="alert info">
              This subscription is mirrored from a contract. To change its fee, dates or status, change it on the contract.
            </div>
          )}
          {canEdit && sub.status === 'paused' && sub.billing === 'invoice' && (
            <div className="alert info">
              This subscription is paused. Paused periods are not billed — resuming restarts billing from the current period.
            </div>
          )}
          {warnings.length > 0 && (
            <div className="alert warning">
              {warnings.map((w, idx) => <div key={idx}>{w}</div>)}
            </div>
          )}
        </div>
      )}

      <ErrorBanner error={actionError || query.error} onRetry={query.reload} />

      <div className="panel pb-panel-mb">
        <h2 className="pb-section-title">Details</h2>
        <div className="details-grid">
          <Detail label="Billing">{billingLabel(sub.billing)}</Detail>
          <Detail label="Period">{`${periodLabel(sub.period)} (${billTimingLabel(sub.bill_timing)})`}</Detail>
          <Detail label="Period amount"><span className="mono">{money(sub.period_amount, sub.currency)}</span></Detail>
          <Detail label="MRR"><span className="mono">{sub.billing === 'none' ? '—' : money(sub.monthly_value, sub.currency)}</span></Detail>
          <Detail label="Managed by">{MANAGED_BY_LABELS[sub.managed_by] || sub.managed_by}</Detail>
          <Detail label="Start date">{formatDate(sub.start_date)}</Detail>
          <Detail label="End date">
            {formatDate(sub.end_date)}
            {!sub.renewal_date && badge && <> <span className={`badge ${renewalBadgeClass(badge.tone)}`}>{badge.label}</span></>}
          </Detail>
          <Detail label="Next bill date">{formatDate(sub.next_bill_date)}</Detail>
          <Detail label="Billed through">{formatDate(sub.billed_through)}</Detail>
          <Detail label="Renewal date">
            {sub.renewal_date ? (
              <>
                {formatDate(sub.renewal_date)}
                {badge && <> <span className={`badge ${renewalBadgeClass(badge.tone)}`}>{badge.label}</span></>}
                {sub.auto_renew ? ' (auto-renew)' : ''}
              </>
            ) : null}
          </Detail>
          {sub.reference_no && <Detail label="Reference"><span className="mono">{sub.reference_no}</span></Detail>}
          {sub.notes && <Detail label="Notes">{sub.notes}</Detail>}
        </div>
      </div>

      {ms && (
        <div className="panel pb-panel-mb">
          <h2 className="pb-section-title">Margin summary</h2>
          <div className="details-grid">
            <Detail label="Expected monthly revenue"><span className="mono">{money(ms.expected_revenue_monthly, ms.currency)}</span></Detail>
            <Detail label="Linked recurring bills / mo"><span className="mono">{money(ms.linked_bill_cost_monthly, ms.currency)}</span></Detail>
            <Detail label="Expected cost / mo">
              {ms.expected_cost_monthly != null ? <span className="mono">{money(ms.expected_cost_monthly, ms.currency)}</span> : null}
            </Detail>
            {ms.has_ledger_access ? (
              <>
                <Detail label="Posted income"><span className="mono">{money(ms.ledger_income ?? 0, ms.currency)}</span></Detail>
                <Detail label="Posted expense"><span className="mono">{money(ms.ledger_expense ?? 0, ms.currency)}</span></Detail>
                <Detail label="Posted margin"><strong className="mono">{money(ms.ledger_margin ?? 0, ms.currency)}</strong></Detail>
              </>
            ) : (
              <Detail label="Ledger figures"><span className="muted small">Requires ledger read permission</span></Detail>
            )}
          </div>
        </div>
      )}

      <div className="panel pb-table-panel pb-panel-mb">
        <div className="pb-card-head">
          <h2>Items</h2>
        </div>
        {sub.items.length === 0 ? (
          <p className="muted small pb-empty-pad">No items.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Description</th>
                <th className="pb-num">Qty</th>
                <th className="pb-num">Unit price</th>
                <th>Tax category</th>
              </tr>
            </thead>
            <tbody>
              {sub.items.map((item) => (
                <tr key={item.id}>
                  <td>{item.line_no}</td>
                  <td>{item.description}</td>
                  <td className="mono pb-num">{item.quantity}</td>
                  <td className="mono pb-num">{money(item.unit_price, sub.currency)}</td>
                  <td className="small">{item.tax_category_code || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="panel pb-table-panel pb-panel-mb">
        <div className="pb-card-head">
          <h2>Charges for next invoice</h2>
        </div>
        {sub.charges.length === 0 ? (
          <p className="muted small pb-empty-pad">No extra charges.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Description</th>
                <th className="pb-num">Qty</th>
                <th className="pb-num">Unit price</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sub.charges.map((ch) => (
                <tr key={ch.id}>
                  <td>{ch.description}</td>
                  <td className="mono pb-num">{ch.quantity}</td>
                  <td className="mono pb-num">{money(ch.unit_price, sub.currency)}</td>
                  <td>
                    <StatusBadge
                      status={ch.period_id ? 'inactive' : 'open'}
                      label={ch.period_id ? 'Billed' : 'Pending'}
                    />
                  </td>
                  <td className="pb-num">
                    {canEdit && !ch.period_id && (
                      <button
                        type="button"
                        className="link-btn danger"
                        onClick={() => runAction(() => subscriptionsApi.removeCharge(orgId, sub.id, ch.id))}
                      >
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {canEdit && (
          <form onSubmit={addCharge} className="pb-add-charge">
            <div className="field">
              <label htmlFor="sc-desc">Description</label>
              <input
                id="sc-desc"
                type="text"
                placeholder="Extra GB, setup fee…"
                value={chargeDesc}
                onChange={(e) => setChargeDesc(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="sc-qty">Quantity</label>
              <input
                id="sc-qty"
                type="number"
                step="0.001"
                min="0.001"
                value={chargeQty}
                onChange={(e) => setChargeQty(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="sc-price">Unit price</label>
              <input
                id="sc-price"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={chargePrice}
                onChange={(e) => setChargePrice(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn secondary" disabled={busy}>+ Add charge</button>
          </form>
        )}
      </div>

      <div className="pb-col-panels">
        <div className="panel pb-table-panel">
          <div className="pb-card-head">
            <h2>Billing periods</h2>
          </div>
          {sub.periods.length === 0 ? (
            <p className="muted small pb-empty-pad">No periods billed yet.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Status</th>
                  <th>Invoice</th>
                </tr>
              </thead>
              <tbody>
                {sub.periods.map((p) => (
                  <tr key={p.id}>
                    <td className="pb-nowrap">{formatDate(p.period_start)} – {formatDate(p.period_end)}</td>
                    <td>
                      <StatusBadge status={p.status} />
                      {p.error && <div className="muted small">{p.error}</div>}
                    </td>
                    <td>{p.invoice_id ? <Link to={`/invoices/${p.invoice_id}`}>View invoice</Link> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="panel pb-table-panel">
          <div className="pb-card-head">
            <h2>Linked recurring bill lines</h2>
          </div>
          {sub.linked_recurring_bill_lines.length === 0 ? (
            <p className="muted small pb-empty-pad">No recurring bills linked to this subscription.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Recurring bill</th>
                  <th>Line</th>
                  <th className="pb-num">Monthly</th>
                </tr>
              </thead>
              <tbody>
                {sub.linked_recurring_bill_lines.map((l) => (
                  <tr key={l.line_id}>
                    <td>
                      <Link to={`/recurring-bills/${l.recurring_bill_id}/edit`}>{l.recurring_bill_name}</Link>
                      {l.vendor_name && <div className="muted small">{l.vendor_name}</div>}
                    </td>
                    <td>{l.description}</td>
                    <td className="mono pb-num">{money(l.monthly_amount, l.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {cancelDialogOpen && (
        <Dialog
          title="Cancel subscription"
          onClose={() => !busy && setCancelDialogOpen(false)}
        >
          <form onSubmit={confirmCancel}>
            <p className="pb-panel-note">
              Cancel <strong>{sub.name}</strong>? Future periods will no longer be billed.
            </p>
            <ErrorBanner error={cancelError} />
            <div className="pb-dialog-actions">
              <button type="button" className="btn secondary" onClick={() => setCancelDialogOpen(false)} disabled={busy}>
                Keep active
              </button>
              <button type="submit" className="btn danger" disabled={busy} aria-busy={busy}>
                Cancel subscription
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
