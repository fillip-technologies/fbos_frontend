import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import { budgetsApi } from '@/features/management/api.js'
import { actualSourceNote } from '@/features/management/budgetLines.js'
import LineAccountsDialog from '@/features/management/components/LineAccountsDialog.jsx'
import { BUDGET_STATUS_LABELS, money, percent } from '@/features/management/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

export default function BudgetDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageBudgets)
  // Choosing accounts needs the chart of accounts, which only people who may read the books see.
  const canSeeBooks = hasAccess(user, ACCESS.books)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [category, setCategory] = useState('')
  const [amount, setAmount] = useState('')

  const budget = useQuery(['mgmt-budget', orgId, id], ({ signal }) => budgetsApi.get(orgId, id, { signal }), { enabled: Boolean(orgId) })
  const variance = useQuery(['mgmt-variance', orgId, id], ({ signal }) => budgetsApi.variance(orgId, id, { signal }), {
    // Once approved, the report stands through a revision: it compares against the last approved amounts.
    enabled: Boolean(orgId && (budget.data?.status === 'approved' || budget.data?.revision_no > 1)),
  })
  const actuals = useQuery(['mgmt-budget-actuals', orgId, id], ({ signal }) => budgetsApi.actuals(orgId, id, { signal }), {
    enabled: Boolean(orgId && budget.data),
  })
  const chart = useQuery(['finance-ledger-accounts', orgId, 'budget'], ({ signal }) => ledgerApi.accounts(orgId, { activeOnly: true }, { signal }), {
    enabled: Boolean(orgId && canSeeBooks),
  })
  const accounts = chart.data?.data ?? []
  const b = budget.data

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
      invalidate(['mgmt-budget', orgId, id])
      invalidate(['mgmt-variance', orgId, id])
      invalidate(['mgmt-budgets', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const addLine = (e) => {
    e.preventDefault()
    run(async () => {
      await budgetsApi.addLine(orgId, id, { category: category.trim(), planned_amount: Number(amount) })
      setCategory('')
      setAmount('')
    })
  }

  if (budget.loading && !b) return <DetailSkeleton />
  if (!b) return <ErrorBanner error={budget.error} onRetry={budget.reload} />
  const isDraft = b.status === 'draft'
  const fields = getFieldErrors(error)

  return (
    <div>
      <p className="small"><Link to="/budgets">← Budgets</Link></p>
      <div className="page-head">
        <div>
          <h1>{b.name}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className="mono">{b.code}</span> · {b.fiscal_year?.code} · revision {b.revision_no} · {b.currency}{' '}
            <StatusBadge status={b.status} label={BUDGET_STATUS_LABELS[b.status]} />
          </p>
        </div>
        {canManage && (
          <div className="row-actions">
            {isDraft && <button className="btn" disabled={busy || b.lines.length === 0} onClick={() => run(() => budgetsApi.submit(orgId, id))}>Send for approval</button>}
            {b.status === 'approved' && <button className="btn secondary" disabled={busy} onClick={() => run(() => budgetsApi.revise(orgId, id))}>Revise</button>}
          </div>
        )}
      </div>
      {b.status === 'pending_approval' && (
        <div className="alert">Waiting for approval. The approver decides it on the <Link to="/approvals?kind=budgets">Approval Dashboard</Link>.</div>
      )}
      <ErrorBanner error={error} />
      {b.books_unavailable && (
        <div className="alert">The books can't be read right now, so lines that take their actual from the books show 0. Try again shortly.</div>
      )}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Category</th><th>Planned</th><th>Approved</th><th>Allocated</th><th>Spent</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {b.lines.length === 0 ? <tr><td colSpan={6} className="center-note">No lines yet.</td></tr> : b.lines.map((l) => (
              <tr key={l.id}>
                <td>
                  {l.category}{l.description && <div className="muted small">{l.description}</div>}
                  <div className="muted small">{actualSourceNote(l, accounts)}</div>
                </td>
                <td>{money(l.planned_amount, b.currency)}</td>
                <td>{money(l.approved_amount, b.currency)}</td>
                <td>{money(l.allocated_amount, b.currency)}</td>
                <td>{money(l.actual_amount, b.currency)}</td>
                <td>
                  {canManage && canSeeBooks && (
                    <button type="button" className="btn secondary small-btn" onClick={() => setEditing(l)}>Accounts</button>
                  )}
                </td>
              </tr>
            ))}
            <tr style={{ fontWeight: 600 }}>
              <td>Total</td><td>{money(b.totals.planned, b.currency)}</td><td>{money(b.totals.approved, b.currency)}</td><td /><td>{money(b.totals.actual, b.currency)}</td><td />
            </tr>
          </tbody>
        </table>
      </div>

      {canManage && !canSeeBooks && (
        <p className="muted small" style={{ marginTop: 8 }}>
          A line's Spent figure comes from the ledger accounts chosen for it. Someone who can read the books chooses them.
        </p>
      )}

      {editing && (
        <LineAccountsDialog
          orgId={orgId}
          line={editing}
          accounts={accounts}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            invalidate(['mgmt-budget', orgId, id])
            invalidate(['mgmt-variance', orgId, id])
            invalidate(['mgmt-budgets', orgId])
          }}
        />
      )}

      {canManage && isDraft && (
        <form className="panel" onSubmit={addLine} style={{ marginTop: 16, display: 'flex', gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="l-cat">Category</label>
            <input id="l-cat" value={category} onChange={(e) => setCategory(e.target.value)} required />
            {fields.category && <div className="field-error">{fields.category}</div>}
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="l-amt">Planned amount</label>
            <input id="l-amt" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <button className="btn" disabled={busy}>Add line</button>
        </form>
      )}

      {variance.data && (
        <>
          <h2 style={{ marginTop: 24 }}>Against budget</h2>
          {variance.data.unpriced_bookings > 0 && (
            <div className="alert">{variance.data.unpriced_bookings} booking(s) have no cost rate yet, so committed money is understated.</div>
          )}
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Category</th><th>Approved</th><th>Spent</th><th>Committed</th><th>Available</th><th>Variance</th><th>Last year</th></tr></thead>
              <tbody>
                {[...variance.data.lines, { ...variance.data.totals, category: 'Total' }].map((l) => (
                  <tr key={l.budget_line_id || 'total'}>
                    <td>{l.category}</td>
                    <td>{money(l.approved, b.currency)}</td>
                    <td>{money(l.actual, b.currency)}</td>
                    <td>{money(l.committed, b.currency)}</td>
                    <td>{money(l.available, b.currency)}</td>
                    <td>{money(l.variance_abs, b.currency)} <span className="muted small">{percent(l.variance_pct)}</span></td>
                    <td>{money(l.last_year_actual, b.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <h2 style={{ marginTop: 24 }}>Actuals recorded before the books</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        Kept for history. They count only on lines with no accounts chosen; nothing adds to them any more.
      </p>
      <ErrorBanner error={actuals.error} onRetry={actuals.reload} />
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Date</th><th>Category</th><th>Source</th><th>Amount</th></tr></thead>
          <tbody>
            {actuals.loading ? (
              <TableSkeleton cols={4} rows={3} />
            ) : (actuals.data?.data ?? []).length === 0 ? (
              <tr><td colSpan={4} className="center-note">None.</td></tr>
            ) : (
              actuals.data.data.map((a) => {
                const line = b.lines.find((l) => l.id === a.budget_line_id)
                return (
                  <tr key={a.id}>
                    <td>{formatDate(a.occurred_on)}</td>
                    <td>{line?.category || <span className="mono small">{a.budget_line_id}</span>}</td>
                    <td className="small muted">{a.source_type}</td>
                    <td>{money(a.amount, b.currency)}</td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
