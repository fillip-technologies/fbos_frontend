import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { subscriptionsApi } from '@/features/recurring/api.js'
import { billingLabel, MANAGED_BY_LABELS, periodLabel, renewalBadge, sourceLabel } from '@/features/recurring/rules.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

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
    } catch (err) {
      setActionError(err)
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

  if (query.loading && !sub) return <PanelSkeleton />
  if (query.error) return <ErrorBanner error={query.error} onRetry={query.reload} />
  if (!sub) return null

  const badge = renewalBadge(sub.renewal_date || sub.end_date)
  const ms = sub.margin_summary

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="muted small" style={{ marginBottom: 4 }}>
            <Link to="/subscriptions">Subscriptions</Link> / {sub.name}
          </div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {sub.name}
            <StatusBadge status={sub.status} />
            <span className="badge muted">{sourceLabel(sub.source)}</span>
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Customer: <Link to={`/customers/${sub.customer_id}`}>{sub.customer_name || sub.customer_id}</Link>
            {sub.vendor_name ? ` · Provider: ${sub.vendor_name}` : ''}
            {sub.category ? ` · ${sub.category}` : ''}
          </p>
        </div>
        <div className="row-actions">
          {readOnly && sub.contract_id && (
            <Link className="btn secondary" to={`/contracts/${sub.contract_id}`}>Open contract</Link>
          )}
          {canEdit && <Link className="btn secondary" to={`/subscriptions/${sub.id}/edit`}>Edit</Link>}
          {canEdit && sub.status === 'active' && (
            <button type="button" className="btn secondary" disabled={busy} onClick={() => runAction(() => subscriptionsApi.pause(orgId, sub.id))}>Pause</button>
          )}
          {canEdit && sub.status === 'paused' && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              title="Paused periods are not billed. Resuming restarts billing from the current period."
              onClick={() => runAction(() => subscriptionsApi.resume(orgId, sub.id))}
            >
              Resume
            </button>
          )}
          {canEdit && sub.status !== 'cancelled' && ['month', 'quarter', 'half_year', 'year'].includes(sub.period) && (
            <button type="button" className="btn secondary" disabled={busy} onClick={() => runAction(() => subscriptionsApi.renew(orgId, sub.id, { apply_uplift: true }))}>Renew</button>
          )}
          {canEdit && sub.status !== 'cancelled' && (
            <button
              type="button"
              className="btn danger"
              disabled={busy}
              onClick={() => {
                if (!window.confirm(`Cancel "${sub.name}"?`)) return
                runAction(() => subscriptionsApi.cancel(orgId, sub.id, {}))
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {readOnly && (
        <div className="panel" style={{ borderLeft: '3px solid var(--accent)' }}>
          This subscription is mirrored from a contract. To change its fee, dates or status, change it on the contract.
        </div>
      )}
      {canEdit && sub.status === 'paused' && sub.billing === 'invoice' && (
        <div className="panel" style={{ borderLeft: '3px solid var(--accent)' }}>
          This subscription is paused. Paused periods are not billed — resuming restarts billing from the current period.
        </div>
      )}
      {warnings.length > 0 && (
        <div className="panel" style={{ borderLeft: '3px solid var(--warn, #d97706)' }}>
          {warnings.map((w, idx) => <div key={idx}>{w}</div>)}
        </div>
      )}
      <ErrorBanner error={actionError} />

      <div className="grid-2" style={{ gap: 16 }}>
        <div className="panel">
          <h3>Details</h3>
          <dl className="kv-list">
            <dt>Billing</dt><dd>{billingLabel(sub.billing)}</dd>
            <dt>Period</dt><dd>{periodLabel(sub.period)} ({sub.bill_timing})</dd>
            <dt>Period amount</dt><dd className="mono">{money(sub.period_amount, sub.currency)}</dd>
            <dt>MRR</dt><dd className="mono">{sub.billing === 'none' ? '—' : money(sub.monthly_value, sub.currency)}</dd>
            <dt>Managed by</dt><dd>{MANAGED_BY_LABELS[sub.managed_by] || sub.managed_by}</dd>
            <dt>Start date</dt><dd className="mono">{sub.start_date || '—'}</dd>
            <dt>End date</dt><dd className="mono">{sub.end_date || '—'}</dd>
            <dt>Next bill date</dt><dd className="mono">{sub.next_bill_date || '—'}</dd>
            <dt>Billed through</dt><dd className="mono">{sub.billed_through || '—'}</dd>
            <dt>Renewal date</dt>
            <dd className="mono">
              {sub.renewal_date || '—'} {badge && <span className={`badge ${badge.tone}`}>{badge.label}</span>}
              {sub.auto_renew ? ' (auto-renew)' : ''}
            </dd>
            {sub.reference_no && (<><dt>Reference</dt><dd className="mono">{sub.reference_no}</dd></>)}
            {sub.notes && (<><dt>Notes</dt><dd>{sub.notes}</dd></>)}
          </dl>
        </div>

        {ms && (
          <div className="panel">
            <h3>Margin summary</h3>
            <dl className="kv-list">
              <dt>Expected monthly revenue</dt><dd className="mono">{money(ms.expected_revenue_monthly, ms.currency)}</dd>
              <dt>Linked recurring bills / mo</dt><dd className="mono">{money(ms.linked_bill_cost_monthly, ms.currency)}</dd>
              <dt>Expected cost / mo</dt><dd className="mono">{ms.expected_cost_monthly != null ? money(ms.expected_cost_monthly, ms.currency) : '—'}</dd>
              {ms.has_ledger_access ? (
                <>
                  <dt>Posted income</dt><dd className="mono">{money(ms.ledger_income ?? 0, ms.currency)}</dd>
                  <dt>Posted expense</dt><dd className="mono">{money(ms.ledger_expense ?? 0, ms.currency)}</dd>
                  <dt>Posted margin</dt><dd className="mono" style={{ fontWeight: 600 }}>{money(ms.ledger_margin ?? 0, ms.currency)}</dd>
                </>
              ) : (
                <><dt>Ledger figures</dt><dd className="muted small">Requires ledger read permission</dd></>
              )}
            </dl>
          </div>
        )}
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <h3>Items</h3>
        {sub.items.length === 0 ? <p className="muted small">No items.</p> : (
          <table className="data-table">
            <thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit price</th><th>Tax category</th></tr></thead>
            <tbody>
              {sub.items.map((item) => (
                <tr key={item.id}>
                  <td>{item.line_no}</td>
                  <td>{item.description}</td>
                  <td className="mono">{item.quantity}</td>
                  <td className="mono">{money(item.unit_price, sub.currency)}</td>
                  <td className="small">{item.tax_category_code || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <h3>Charges for next invoice</h3>
        {sub.charges.length === 0 ? <p className="muted small">No extra charges.</p> : (
          <table className="data-table">
            <thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {sub.charges.map((ch) => (
                <tr key={ch.id}>
                  <td>{ch.description}</td>
                  <td className="mono">{ch.quantity}</td>
                  <td className="mono">{money(ch.unit_price, sub.currency)}</td>
                  <td>{ch.period_id ? <span className="badge muted">Billed</span> : <span className="badge info">Pending</span>}</td>
                  <td style={{ textAlign: 'right' }}>
                    {canEdit && !ch.period_id && (
                      <button
                        type="button"
                        className="btn-link danger"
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
          <form onSubmit={addCharge} className="row-actions" style={{ marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
            <input type="text" placeholder="Extra GB, setup fee…" value={chargeDesc} onChange={(e) => setChargeDesc(e.target.value)} style={{ flex: 2, minWidth: 180 }} required />
            <input type="number" step="0.001" min="0.001" value={chargeQty} onChange={(e) => setChargeQty(e.target.value)} style={{ width: 90 }} aria-label="Quantity" />
            <input type="number" step="0.01" min="0" placeholder="Price" value={chargePrice} onChange={(e) => setChargePrice(e.target.value)} style={{ width: 120 }} required aria-label="Unit price" />
            <button type="submit" className="btn secondary" disabled={busy}>+ Add charge</button>
          </form>
        )}
      </div>

      <div className="grid-2" style={{ gap: 16, marginTop: 16 }}>
        <div className="panel">
          <h3>Billing periods</h3>
          {sub.periods.length === 0 ? <p className="muted small">No periods billed yet.</p> : (
            <table className="data-table">
              <thead><tr><th>Period</th><th>Status</th><th>Invoice</th></tr></thead>
              <tbody>
                {sub.periods.map((p) => (
                  <tr key={p.id}>
                    <td className="mono small">{p.period_start} – {p.period_end}</td>
                    <td><StatusBadge status={p.status} />{p.error && <div className="muted small">{p.error}</div>}</td>
                    <td>{p.invoice_id ? <Link to={`/invoices/${p.invoice_id}`}>View invoice</Link> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="panel">
          <h3>Linked recurring bill lines</h3>
          {sub.linked_recurring_bill_lines.length === 0 ? <p className="muted small">No recurring bills linked to this subscription.</p> : (
            <table className="data-table">
              <thead><tr><th>Recurring bill</th><th>Line</th><th>Monthly</th></tr></thead>
              <tbody>
                {sub.linked_recurring_bill_lines.map((l) => (
                  <tr key={l.line_id}>
                    <td>
                      <Link to={`/recurring-bills/${l.recurring_bill_id}/edit`}>{l.recurring_bill_name}</Link>
                      <div className="muted small">{l.vendor_name || ''}</div>
                    </td>
                    <td>{l.description}</td>
                    <td className="mono">{money(l.monthly_amount, l.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
