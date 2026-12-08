import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '@/features/approvals/approvals.css'
import { approvalRequestsApi } from '@/features/approvals/api.js'
import useApprovals from '@/features/approvals/useApprovals.js'
import TeamDrawer from '@/features/delivery/components/TeamDrawer.jsx'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { formatDay } from '@/features/delivery/utils.js'
import { ExpenseDecisionDialog } from '@/features/finance/components/ExpenseForm.jsx'
import { money } from '@/features/finance/utils.js'
import { disposalsApi, purchaseOrdersApi, repairsApi, transfersApi } from '@/features/inventory/api.js'
import { formatMoneyValue } from '@/features/inventory/utils.js'
import { approveLeaveRequest, approveReimbursement, getWorkers } from '@/features/people/api.js'
import RoleChangeList from '@/features/people/components/RoleChangeList.jsx'
import { quotationsApi } from '@/features/sales/api.js'
import { formatMoney } from '@/features/customers/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useLookup } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// The Approval Dashboard: one place for the decisions waiting on you, each with its buttons. Names
// follow the enterprise plan (1.4). Every button calls what the record's own page calls.
const KINDS = [
  ['purchases', 'Purchase approvals'],
  ['leave', 'Leave approvals'],
  ['roles', 'Salary & role approvals'],
  ['quotations', 'Quotation & discount approvals'],
  ['expenses', 'Expense approvals'],
  ['claims', 'Reimbursement approvals'],
  ['tasks', 'Task reviews'],
  ['transfers', 'Stock transfer approvals'],
  ['repairs', 'Repair approvals'],
  ['disposals', 'Disposal approvals'],
  ['budgets', 'Budget approvals'],
  ['targets', 'KPI target approvals'],
  ['steps', 'Other approvals'],
]
const toList = (res) => (Array.isArray(res) ? res : res?.data ?? [])

export default function Approvals() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const { items, queries, on, total, loading } = useApprovals()
  const [params, setParams] = useSearchParams()
  const [taskId, setTaskId] = useState(null)
  const [deciding, setDeciding] = useState(null) // { expense, decision }
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')

  const workers = useLookup(['workers', orgId, 'names'], () => getWorkers({ limit: 100 }), {
    enabled: Boolean(orgId) && items.leave.length + items.claims.length > 0 && hasAccess(me, ACCESS.people),
  })
  const workerName = new Map(toList(workers.data).map((w) => [w.id, w.full_name ?? w.name]))

  const refresh = () => invalidate(['attention', orgId])
  const closeDrawer = useCallback(() => {
    setTaskId(null)
    invalidate(['attention', orgId])
  }, [orgId])

  async function act(key, question, call, done) {
    if (question && !window.confirm(question)) return
    setBusy(key)
    setError(null)
    setNotice('')
    try {
      await call()
      setNotice(done)
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  // Budgets, KPI targets and other requests kept by Control.
  const decide = (request, decision, comment) =>
    act(
      request.id,
      decision === 'approve' ? `Approve "${request.title}"?` : null,
      async () => {
        await approvalRequestsApi.decide(orgId, request.id, { decision, comment })
        // The decision is saved either way; the record catches up when next opened if this fails.
        await approvalRequestsApi.takeUp(orgId, request.subject).catch(() => null)
        invalidate(['budget', orgId])
        invalidate(['budgets', orgId])
      },
      decision === 'approve' ? 'Approved.' : 'Rejected.',
    )
  function reject(request) {
    const reason = window.prompt(`Why do you reject "${request.title}"?`)?.trim()
    if (reason) decide(request, 'reject', reason)
  }
  const requestRow = (r) => (
    <Row key={r.id} title={r.title} sub={`Asked by ${r.requested_by?.name ?? 'someone'}${r.reason ? ` · ${r.reason}` : ''}`}>
      {r.subject?.type === 'management.budget' && <Link className="btn secondary small-btn" to={`/budgets/${r.subject.id}`}>Open</Link>}
      <button type="button" className="btn danger-outline small-btn" disabled={busy === r.id} onClick={() => reject(r)}>Reject</button>
      <button type="button" className="btn small-btn" disabled={busy === r.id} onClick={() => decide(r, 'approve')}>Approve</button>
    </Row>
  )

  const asked = params.get('kind')
  const kinds = KINDS.filter(([key]) => on[key])
  const shown = kinds.filter(([key]) => items[key].length > 0 && (!asked || asked === key))
  const failed = kinds.map(([key]) => queries[key]).find((q) => q.error)

  // One Approve button for the records that only need a yes here.
  const approve = (record, question, call, done) => (
    <button type="button" className="btn small-btn" disabled={busy === record.id} onClick={() => act(record.id, question, call, done)}>Approve</button>
  )

  const rows = {
    budgets: items.budgets.map(requestRow),
    targets: items.targets.map(requestRow),
    steps: items.steps.map(requestRow),
    claims: items.claims.map((c) => {
      const who = workerName.get(c.worker_id) ?? 'An employee'
      const amount = money(c.amount, c.currency)
      return (
        <Row key={c.id} title={`${who} · ${amount}`} sub={`${c.claim_code} · ${c.category.replace(/_/g, ' ')} · spent ${formatDay(c.spent_date)}${c.description ? ` · ${c.description}` : ''}`}>
          <button type="button" className="btn danger-outline small-btn" disabled={busy === c.id} onClick={() => act(c.id, `Reject the claim of ${who} for ${amount}?`, () => approveReimbursement(c.id, false), 'Claim rejected.')}>Reject</button>
          {approve(c, `Approve the claim of ${who} for ${amount}?`, () => approveReimbursement(c.id, true), 'Claim approved.')}
        </Row>
      )
    }),
    purchases: items.purchases.map((po) => (
      <Row key={po.id} title={`${po.po_number} · ${po.vendor?.name ?? ''}`} sub={[formatMoneyValue(po.total_amount), po.order_date && `ordered ${formatDay(po.order_date)}`].filter(Boolean).join(' · ')}>
        <Link className="btn secondary small-btn" to={`/inventory/purchase-orders/${po.id}`}>Open</Link>
        {approve(po, `Approve purchase order ${po.po_number}?`, async () => purchaseOrdersApi.move(orgId, await purchaseOrdersApi.get(orgId, po.id), 'approve'), `Purchase order ${po.po_number} approved.`)}
      </Row>
    )),
    transfers: items.transfers.map((t) => (
      <Row key={t.id} title={t.transfer_number} sub={[t.from_location?.name, t.to_location?.name].filter(Boolean).join(' → ')}>
        <Link className="btn secondary small-btn" to={`/inventory/transfers/${t.id}`}>Open</Link>
        {approve(t, `Approve stock transfer ${t.transfer_number}?`, async () => transfersApi.approve(orgId, await transfersApi.get(orgId, t.id)), `Transfer ${t.transfer_number} approved.`)}
      </Row>
    )),
    repairs: items.repairs.map((r) => (
      <Row key={r.id} title={`${r.repair_number} · ${r.device?.code ?? ''}`} sub={r.vendor?.name ?? 'In-house bench'}>
        <Link className="btn secondary small-btn" to="/inventory/repairs">Open</Link>
        {approve(r, `Approve repair ${r.repair_number}?`, async () => repairsApi.approve(orgId, await repairsApi.get(orgId, r.id)), `Repair ${r.repair_number} approved.`)}
      </Row>
    )),
    disposals: items.disposals.map((d) => (
      <Row key={d.id} title={d.device?.code ?? 'A device'} sub={d.reason ?? ''}>
        <button type="button" className="btn danger-outline small-btn" disabled={busy === d.id} onClick={() => act(d.id, `Reject disposal of ${d.device?.code}?`, () => disposalsApi.decide(orgId, d.id, false), 'Disposal rejected.')}>Reject</button>
        {approve(d, `Approve disposal of ${d.device?.code}?`, () => disposalsApi.decide(orgId, d.id, true), 'Disposal approved.')}
      </Row>
    )),
    tasks: items.tasks.map((t) => (
      <Row key={t.id} title={t.title} sub={`${t.code} · handed in by ${names.personName(t.assignee)}${t.due_at ? ` · due ${formatDay(t.due_at)}` : ''}`}>
        <button type="button" className="btn small-btn" onClick={() => setTaskId(t.id)}>Review</button>
      </Row>
    )),
    quotations: items.quotations.map((q) => (
      <Row key={q.id} title={`${q.quote_no} · ${q.client?.name ?? ''}`} sub={`${formatMoney(q.grand_total)}${q.opportunity?.name ? ` · ${q.opportunity.name}` : ''} · discount needs approval`}>
        <Link className="btn secondary small-btn" to={`/quotations/${q.id}`}>Open</Link>
        <button
          type="button"
          className="btn small-btn"
          disabled={busy === q.id}
          onClick={() => act(q.id, `Approve quotation ${q.quote_no} for ${formatMoney(q.grand_total)}?`, async () => quotationsApi.approve(orgId, await quotationsApi.get(orgId, q.id)), `Quotation ${q.quote_no} approved.`)}
        >
          Approve
        </button>
      </Row>
    )),
    leave: items.leave.map((r) => {
      const who = workerName.get(r.worker_id) ?? 'An employee'
      const span = `${formatDay(r.start_date)} to ${formatDay(r.end_date)}`
      return (
        <Row key={r.id} title={`${who} · ${r.days_count} ${Number(r.days_count) === 1 ? 'day' : 'days'}`} sub={`${span}${r.reason ? ` · ${r.reason}` : ''}`}>
          <button type="button" className="btn danger-outline small-btn" disabled={busy === r.id} onClick={() => act(r.id, `Reject leave of ${who}, ${span}?`, () => approveLeaveRequest(r.id, false), 'Leave rejected.')}>Reject</button>
          <button type="button" className="btn small-btn" disabled={busy === r.id} onClick={() => act(r.id, `Approve leave of ${who}, ${span}?`, () => approveLeaveRequest(r.id, true), 'Leave approved.')}>Approve</button>
        </Row>
      )
    }),
    expenses: items.expenses.map((x) => (
      <Row key={x.id} title={x.description} sub={`${money(x.total, x.currency)}${x.vendor_name ? ` · ${x.vendor_name}` : ''}`}>
        <Link className="btn secondary small-btn" to={`/expenses/${x.id}`}>Open</Link>
        <button type="button" className="btn danger-outline small-btn" onClick={() => setDeciding({ expense: x, decision: 'reject' })}>Reject</button>
        <button type="button" className="btn small-btn" onClick={() => setDeciding({ expense: x, decision: 'approve' })}>Approve</button>
      </Row>
    )),
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Approval Dashboard</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>Only what is waiting for your decision.</p>
        </div>
      </div>

      <div className="tab-bar ap-tabs" role="tablist">
        {[['', 'All', total], ...kinds.filter(([key]) => items[key].length > 0 || asked === key).map(([key, label]) => [key, label.replace(/ approvals$/, ''), items[key].length])].map(([key, label, count]) => (
          <button key={key || 'all'} type="button" role="tab" aria-selected={(asked ?? '') === key} className={(asked ?? '') === key ? 'active' : ''} onClick={() => setParams(key ? { kind: key } : {}, { replace: true })}>
            {label} <span className="ap-count">{count}</span>
          </button>
        ))}
      </div>

      {notice && <div className="alert success">{notice}</div>}
      <ErrorBanner error={error} />
      {failed && <ErrorBanner error={failed.error} onRetry={failed.reload} />}

      {loading && total === 0 ? (
        <PanelSkeleton />
      ) : shown.length === 0 ? (
        <div className="panel center-note">Nothing is waiting for your decision.</div>
      ) : (
        shown.map(([key, label]) => (
          <section key={key} className="ap-section">
            <h2>{label}</h2>
            {key === 'roles' ? (
              <RoleChangeList changes={items.roles} me={me} canApprove decideOnly showWorker unitName={(id) => names.units?.find((u) => u.id === id)?.name ?? '—'} onChanged={refresh} />
            ) : (
              <ul className="panel ap-list">{rows[key]}</ul>
            )}
          </section>
        ))
      )}

      {taskId && (
        <TeamDrawer
          orgId={orgId}
          names={names}
          title="Tasks to check"
          initialTaskId={taskId}
          tasks={items.tasks}
          onClose={closeDrawer}
        />
      )}
      {deciding && (
        <ExpenseDecisionDialog
          orgId={orgId}
          expense={deciding.expense}
          decision={deciding.decision}
          onClose={() => setDeciding(null)}
          onDecided={() => {
            setNotice(deciding.decision === 'approve' ? 'Expense approved.' : 'Expense rejected.')
            setDeciding(null)
            refresh()
          }}
        />
      )}
    </div>
  )
}

function Row({ title, sub, children }) {
  return (
    <li>
      <span className="ap-text">
        <strong>{title}</strong>
        <small>{sub}</small>
      </span>
      <span className="row-actions">{children}</span>
    </li>
  )
}
