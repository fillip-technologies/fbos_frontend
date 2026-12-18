import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { accountPlansApi, customersApi } from '@/features/customers/api.js'
import { formatMoney } from '@/features/customers/utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const PLAN_STATUS_LABELS = {
  draft: 'Draft',
  active: 'Active',
  closed: 'Closed',
}

export default function CustomerAccountPlans({ orgId, customer, baseCurrency = 'INR', ownerName, onCustomerUpdated }) {
  const { user: me } = useAuth()
  const canManageKeyAccounts = hasAccess(me, ACCESS.manageKeyAccounts)
  const canManageCustomers = hasAccess(me, ACCESS.manageCustomers)
  const managerId = customer.account_manager_user_id || customer.owner?.id
  const canEditPlans = canManageKeyAccounts || (canManageCustomers && managerId === me?.id)

  const [markingKey, setMarkingKey] = useState(false)
  const [markError, setMarkError] = useState(null)
  const [planDialog, setPlanDialog] = useState(null) // null | { mode: 'create' } | { mode: 'edit', plan }
  const [reviewPlan, setReviewPlan] = useState(null)

  const plansQ = useQuery(
    ['account-plans', orgId, customer.id],
    ({ signal }) => accountPlansApi.list(orgId, customer.id, { signal }),
    { enabled: Boolean(orgId && customer.id) },
  )
  const plans = plansQ.data ?? []

  async function markAsKeyAccount() {
    setMarkError(null)
    setMarkingKey(true)
    try {
      const updated = await customersApi.update(orgId, customer.id, customer.version, { is_key_account: true })
      onCustomerUpdated?.(updated)
    } catch (err) {
      setMarkError(err)
    } finally {
      setMarkingKey(false)
    }
  }

  return (
    <div>
      {markError && <ErrorBanner error={markError} />}

      {!customer.is_key_account ? (
        <div className="panel">
          <h2 style={{ fontSize: 17, marginTop: 0 }}>Account plan</h2>
          <p className="muted" style={{ marginBottom: 12 }}>
            Account plans and periodic reviews are kept for key accounts.
            {!canManageKeyAccounts && ' Ask an administrator or sales manager with key account permission to mark this customer as a key account.'}
          </p>
          {canManageKeyAccounts && (
            <button type="button" className="btn" disabled={markingKey} onClick={markAsKeyAccount}>
              {markingKey ? 'Updating…' : 'Mark as key account'}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="section-head">
            <div>
              <h2 style={{ fontSize: 17, margin: 0 }}>Account plans</h2>
              <p className="muted small" style={{ margin: '4px 0 0' }}>
                Strategic goals, growth opportunities, risks, and review notes by period. Account manager:{' '}
                <strong>{ownerName(managerId) || 'Customer owner'}</strong>
              </p>
            </div>
            {canEditPlans && (
              <button type="button" className="btn" onClick={() => setPlanDialog({ mode: 'create' })}>
                + Account plan
              </button>
            )}
          </div>

          <ErrorBanner error={plansQ.error} onRetry={plansQ.reload} />

          {plansQ.loading ? (
            <PanelSkeleton panels={2} />
          ) : plans.length === 0 ? (
            <div className="panel center-note">
              No account plans for {customer.name} yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {plans.map((plan) => (
                <div key={plan.id} className="panel">
                  <div className="section-head" style={{ marginBottom: 12 }}>
                    <div>
                      <h3 style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        {plan.period_label}
                        <StatusBadge status={plan.status} label={PLAN_STATUS_LABELS[plan.status] || plan.status} />
                      </h3>
                      <div className="muted small" style={{ marginTop: 4 }}>
                        {plan.revenue_target
                          ? `Revenue target: ${formatMoney(plan.revenue_target)}`
                          : 'No revenue target set'}
                        {plan.next_review_on ? ` · Next review: ${formatDate(plan.next_review_on)}` : ''}
                      </div>
                    </div>
                    {canEditPlans && (
                      <div className="row-actions" style={{ margin: 0, gap: 8 }}>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => setReviewPlan(plan)}
                        >
                          + Log review
                        </button>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => setPlanDialog({ mode: 'edit', plan })}
                        >
                          Edit plan
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="details-grid">
                    <div>
                      <div className="detail-label">Objectives</div>
                      <div className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>
                        {plan.objectives || <span className="muted">—</span>}
                      </div>
                    </div>
                    <div>
                      <div className="detail-label">Opportunities to grow</div>
                      <div className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>
                        {plan.opportunities_to_grow || <span className="muted">—</span>}
                      </div>
                    </div>
                    <div>
                      <div className="detail-label">Risks</div>
                      <div className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>
                        {plan.risks || <span className="muted">—</span>}
                      </div>
                    </div>
                    <div>
                      <div className="detail-label">Relationship notes</div>
                      <div className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>
                        {plan.relationship_notes || <span className="muted">—</span>}
                      </div>
                    </div>
                  </div>

                  <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                    <div className="detail-label" style={{ marginBottom: 6 }}>
                      Reviews ({plan.reviews?.length ?? 0})
                    </div>
                    {(plan.reviews ?? []).length === 0 ? (
                      <p className="muted small" style={{ margin: 0 }}>No reviews recorded yet.</p>
                    ) : (
                      <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {plan.reviews.map((rev) => (
                          <li key={rev.id} className="small">
                            <strong>{formatDate(rev.reviewed_on)}</strong>
                            {' · '}
                            <span className="muted">{ownerName(rev.reviewer_user_id) || 'Reviewer'}</span>
                            {': '}
                            <span>{rev.notes}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {planDialog && (
        <AccountPlanDialog
          orgId={orgId}
          customerId={customer.id}
          baseCurrency={baseCurrency}
          plan={planDialog.plan}
          onClose={() => setPlanDialog(null)}
          onSaved={() => {
            setPlanDialog(null)
            plansQ.reload()
          }}
        />
      )}

      {reviewPlan && (
        <AccountReviewDialog
          orgId={orgId}
          plan={reviewPlan}
          onClose={() => setReviewPlan(null)}
          onSaved={() => {
            setReviewPlan(null)
            plansQ.reload()
          }}
        />
      )}
    </div>
  )
}

function AccountPlanDialog({ orgId, customerId, baseCurrency, plan = null, onClose, onSaved }) {
  const editing = Boolean(plan)
  const [periodLabel, setPeriodLabel] = useState(plan?.period_label || '')
  const [status, setStatus] = useState(plan?.status || 'draft')
  const [amount, setAmount] = useState(plan?.revenue_target?.amount ?? '')
  const [currency, setCurrency] = useState(plan?.revenue_target?.currency || baseCurrency || 'INR')
  const [nextReviewOn, setNextReviewOn] = useState(plan?.next_review_on || '')
  const [objectives, setObjectives] = useState(plan?.objectives || '')
  const [opportunities, setOpportunities] = useState(plan?.opportunities_to_grow || '')
  const [risks, setRisks] = useState(plan?.risks || '')
  const [notes, setNotes] = useState(plan?.relationship_notes || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const targetObj = amount !== '' && amount !== null
        ? { amount: Number(amount), currency: currency.trim() || baseCurrency || 'INR' }
        : null
      if (editing) {
        await accountPlansApi.update(orgId, plan.id, {
          version: plan.version,
          status,
          revenue_target: targetObj,
          next_review_on: nextReviewOn || null,
          objectives: objectives.trim() || null,
          opportunities_to_grow: opportunities.trim() || null,
          risks: risks.trim() || null,
          relationship_notes: notes.trim() || null,
        })
      } else {
        await accountPlansApi.create(orgId, customerId, {
          period_label: periodLabel.trim(),
          status,
          revenue_target: targetObj,
          next_review_on: nextReviewOn || null,
          objectives: objectives.trim() || null,
          opportunities_to_grow: opportunities.trim() || null,
          risks: risks.trim() || null,
          relationship_notes: notes.trim() || null,
        })
      }
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={editing ? `Edit plan: ${plan.period_label}` : 'New account plan'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="ap-period">Period label *</label>
            <input
              id="ap-period"
              required
              disabled={editing}
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder="FY 2026-27"
            />
            {fieldErrors.period_label && <div className="field-error">{fieldErrors.period_label}</div>}
          </div>
          <div className="field">
            <label htmlFor="ap-status">Status</label>
            <select id="ap-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(PLAN_STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="ap-amount">Revenue target</label>
            <input
              id="ap-amount"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="2500000"
            />
          </div>
          <div className="field">
            <label htmlFor="ap-currency">Currency</label>
            <input
              id="ap-currency"
              maxLength={3}
              className="mono-input"
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            />
          </div>
          <div className="field">
            <label htmlFor="ap-review">Next review on</label>
            <input id="ap-review" type="date" value={nextReviewOn} onChange={(e) => setNextReviewOn(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="ap-obj">Objectives</label>
          <textarea id="ap-obj" rows={2} value={objectives} onChange={(e) => setObjectives(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ap-opp">Opportunities to grow</label>
          <textarea id="ap-opp" rows={2} value={opportunities} onChange={(e) => setOpportunities(e.target.value)} />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="ap-risks">Risks</label>
            <textarea id="ap-risks" rows={2} value={risks} onChange={(e) => setRisks(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ap-notes">Relationship notes</label>
            <textarea id="ap-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : editing ? 'Save plan' : 'Create plan'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function AccountReviewDialog({ orgId, plan, onClose, onSaved }) {
  const [reviewedOn, setReviewedOn] = useState('')
  const [notes, setNotes] = useState('')
  const [nextReviewOn, setNextReviewOn] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await accountPlansApi.addReview(orgId, plan.id, {
        ...(reviewedOn ? { reviewed_on: reviewedOn } : {}),
        notes: notes.trim(),
        ...(nextReviewOn ? { next_review_on: nextReviewOn } : {}),
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Log review: ${plan.period_label}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="ar-date">Reviewed on</label>
            <input id="ar-date" type="date" value={reviewedOn} onChange={(e) => setReviewedOn(e.target.value)} />
            <div className="hint">Leave blank to use today.</div>
          </div>
          <div className="field">
            <label htmlFor="ar-next">Set next review date (optional)</label>
            <input id="ar-next" type="date" value={nextReviewOn} onChange={(e) => setNextReviewOn(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="ar-notes">Review notes *</label>
          <textarea
            id="ar-notes"
            required
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key takeaways, stakeholder pulse, next actions…"
          />
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving || !notes.trim()} aria-busy={saving}>
            {saving ? 'Saving…' : 'Save review'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
