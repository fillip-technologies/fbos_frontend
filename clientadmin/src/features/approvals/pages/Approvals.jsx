import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '@/features/approvals/approvals.css'
import { approvalRequestsApi } from '@/features/approvals/api.js'
import { campaignsApi } from '@/features/marketing/api.js'
import { unavailableInboxSources } from '@/features/approvals/approvals.js'
import useApprovals from '@/features/approvals/useApprovals.js'
import { tasksApi } from '@/features/delivery/api.js'
import TeamDrawer from '@/features/delivery/components/TeamDrawer.jsx'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { formatDay } from '@/features/delivery/utils.js'
import { ExpenseDecisionDialog } from '@/features/finance/components/ExpenseForm.jsx'
import { money } from '@/features/finance/utils.js'
import { disposalsApi, purchaseOrdersApi, repairsApi, transfersApi } from '@/features/inventory/api.js'
import { formatMoneyValue } from '@/features/inventory/utils.js'
import { approveLeaveRequest, approveReimbursement } from '@/features/people/api.js'
import { quotationsApi } from '@/features/sales/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// Unified Approvals Dashboard fed by Gateway /api/bff/v1/approvals/inbox + claims/inventory.
const KINDS = [
  ['quotations', 'Quotation & discount approvals'],
  ['campaigns', 'Campaign approvals'],
  ['expenses', 'Expense approvals'],
  ['leave', 'Leave approvals'],
  ['roles', 'Salary & role approvals'],
  ['budgets', 'Budget approvals'],
  ['targets', 'KPI target approvals'],
  ['tasks', 'Task reviews'],
  ['claims', 'Reimbursement approvals'],
  ['purchases', 'Purchase approvals'],
  ['transfers', 'Stock transfer approvals'],
  ['repairs', 'Repair approvals'],
  ['disposals', 'Disposal approvals'],
  ['steps', 'Other approvals'],
]

export default function Approvals() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const { items, queries, sources, total, loading } = useApprovals()
  const [params, setParams] = useSearchParams()
  const [reviewTask, setReviewTask] = useState(null)
  const [deciding, setDeciding] = useState(null) // { expense, decision }
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')

  const canSeeControlSetup = hasAccess(me, ACCESS.decideRequests)
  const refresh = () => invalidate(['attention', orgId])
  const closeDrawer = useCallback(() => {
    setReviewTask(null)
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

  async function resolveQuotationTarget(row) {
    if (row.version != null) return { id: row.subject_id, version: Number(row.version) }
    return quotationsApi.get(orgId, row.subject_id)
  }

  async function sendBackQuotation(row) {
    const reason = window.prompt(`Why do you send "${row.title}" back to its author?`)?.trim()
    if (!reason) return
    await act(
      row.id,
      null,
      async () => quotationsApi.sendBack(orgId, await resolveQuotationTarget(row), { reason }),
      `Sent "${row.title}" back to author.`,
    )
  }

  const decideControl = (row, decision, comment) =>
    act(
      row.id,
      decision === 'approve' ? `Approve "${row.title}"?` : null,
      async () => {
        await approvalRequestsApi.decide(orgId, row.id, {
          decision,
          comment,
          ...(row.version != null ? { subject_version: row.version } : {}),
        })
        await approvalRequestsApi.takeUp(orgId, { type: row.kind, id: row.subject_id }).catch(() => null)
        invalidate(['budget', orgId])
        invalidate(['budgets', orgId])
      },
      decision === 'approve' ? 'Approved.' : 'Rejected.',
    )

  function rejectControl(row) {
    const reason = window.prompt(`Why do you reject "${row.title}"?`)?.trim()
    if (reason) decideControl(row, 'reject', reason)
  }

  async function openTaskReview(row) {
    setBusy(row.id)
    setError(null)
    try {
      const task = await tasksApi.get(orgId, row.subject_id)
      setReviewTask(task)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  const asked = params.get('kind')
  const shown = KINDS.filter(([key]) => (items[key]?.length ?? 0) > 0 && (!asked || asked === key))
  const unavailable = unavailableInboxSources(sources)
  const failed = [queries.inbox, queries.claims, queries.purchases, queries.transfers, queries.repairs, queries.disposals].find((q) => q.error)

  const approveBtn = (id, question, call, done) => (
    <button type="button" className="btn small-btn" disabled={busy === id} onClick={() => act(id, question, call, done)}>
      Approve
    </button>
  )

  const metaLine = (row) =>
    [
      row.requested_by?.name && `Asked by ${row.requested_by.name}`,
      row.step && `Step: ${row.step}`,
      row.amount != null && money(row.amount, row.currency || 'INR'),
      row.requested_at && formatDay(row.requested_at),
    ]
      .filter(Boolean)
      .join(' · ')

  const openLink = (row, label = 'Open') => (
    <Link className="btn secondary small-btn" to={row.link || '/approvals'}>{label}</Link>
  )

  const rows = {
    quotations: items.quotations.map((q) => (
      <Row key={q.id} title={q.title} sub={metaLine(q)}>
        {openLink(q)}
        <button
          type="button"
          className="btn secondary small-btn"
          disabled={busy === q.id}
          onClick={() => sendBackQuotation(q)}
        >
          Send back…
        </button>
        {approveBtn(
          q.id,
          `Approve "${q.title}"?`,
          async () => quotationsApi.approve(orgId, await resolveQuotationTarget(q)),
          `Approved "${q.title}".`,
        )}
      </Row>
    )),
    campaigns: (items.campaigns || []).map((c) => (
      <Row key={c.id} title={c.title} sub={metaLine(c)}>
        {openLink(c)}
        <button
          type="button"
          className="btn secondary small-btn"
          disabled={busy === c.id}
          onClick={() => {
            const reason = window.prompt(`Why do you send "${c.title}" back?`)?.trim()
            if (reason) {
              act(
                c.id,
                null,
                async () => {
                  const cur = await campaignsApi.get(orgId, c.subject_id)
                  const out = await campaignsApi.sendBack(orgId, cur.id, cur.version, reason)
                  invalidate(['campaigns', orgId])
                  return out
                },
                `Sent "${c.title}" back.`,
              )
            }
          }}
        >
          Send back…
        </button>
        {approveBtn(
          c.id,
          `Approve "${c.title}"?`,
          async () => {
            const cur = await campaignsApi.get(orgId, c.subject_id)
            const out = await campaignsApi.approve(orgId, cur.id, cur.version)
            invalidate(['campaigns', orgId])
            return out
          },
          `Approved "${c.title}".`,
        )}
      </Row>
    )),
    expenses: items.expenses.map((x) => (
      <Row key={x.id} title={x.title} sub={metaLine(x)}>
        {openLink(x)}
        <button
          type="button"
          className="btn danger-outline small-btn"
          disabled={busy === x.id}
          onClick={() =>
            setDeciding({
              expense: {
                id: x.subject_id,
                description: x.title,
                total: x.amount ?? 0,
                currency: x.currency || 'INR',
              },
              decision: 'reject',
            })
          }
        >
          Reject
        </button>
        <button
          type="button"
          className="btn small-btn"
          disabled={busy === x.id}
          onClick={() =>
            setDeciding({
              expense: {
                id: x.subject_id,
                description: x.title,
                total: x.amount ?? 0,
                currency: x.currency || 'INR',
              },
              decision: 'approve',
            })
          }
        >
          Approve
        </button>
      </Row>
    )),
    leave: items.leave.map((r) => (
      <Row key={r.id} title={r.title} sub={metaLine(r)}>
        {openLink(r)}
        <button
          type="button"
          className="btn danger-outline small-btn"
          disabled={busy === r.id}
          onClick={() => act(r.id, `Reject "${r.title}"?`, () => approveLeaveRequest(r.subject_id, false), 'Leave rejected.')}
        >
          Reject
        </button>
        {approveBtn(
          r.id,
          `Approve "${r.title}"?`,
          () => approveLeaveRequest(r.subject_id, true),
          'Leave approved.',
        )}
      </Row>
    )),
    roles: items.roles.map((r) => (
      <Row key={r.id} title={r.title} sub={metaLine(r)}>
        {openLink(r, 'Review & decide')}
      </Row>
    )),
    budgets: items.budgets.map((r) => (
      <Row key={r.id} title={r.title} sub={metaLine(r)}>
        {openLink(r)}
        <button type="button" className="btn danger-outline small-btn" disabled={busy === r.id} onClick={() => rejectControl(r)}>Reject</button>
        <button type="button" className="btn small-btn" disabled={busy === r.id} onClick={() => decideControl(r, 'approve')}>Approve</button>
      </Row>
    )),
    targets: items.targets.map((r) => (
      <Row key={r.id} title={r.title} sub={metaLine(r)}>
        {openLink(r)}
        <button type="button" className="btn danger-outline small-btn" disabled={busy === r.id} onClick={() => rejectControl(r)}>Reject</button>
        <button type="button" className="btn small-btn" disabled={busy === r.id} onClick={() => decideControl(r, 'approve')}>Approve</button>
      </Row>
    )),
    steps: items.steps.map((r) => (
      <Row key={r.id} title={r.title} sub={metaLine(r)}>
        {openLink(r)}
        <button type="button" className="btn danger-outline small-btn" disabled={busy === r.id} onClick={() => rejectControl(r)}>Reject</button>
        <button type="button" className="btn small-btn" disabled={busy === r.id} onClick={() => decideControl(r, 'approve')}>Approve</button>
      </Row>
    )),
    tasks: items.tasks.map((t) => (
      <Row key={t.id} title={t.title} sub={metaLine(t)}>
        {openLink(t)}
        <button type="button" className="btn small-btn" disabled={busy === t.id} onClick={() => openTaskReview(t)}>
          Review
        </button>
      </Row>
    )),
    claims: items.claims.map((c) => {
      const amt = money(c.amount, c.currency)
      return (
        <Row key={c.id} title={`${c.claim_code} · ${amt}`} sub={`${c.category.replace(/_/g, ' ')} · spent ${formatDay(c.spent_date)}${c.description ? ` · ${c.description}` : ''}`}>
          <button type="button" className="btn danger-outline small-btn" disabled={busy === c.id} onClick={() => act(c.id, `Reject claim ${c.claim_code} for ${amt}?`, () => approveReimbursement(c.id, false), 'Claim rejected.')}>Reject</button>
          {approveBtn(c.id, `Approve claim ${c.claim_code} for ${amt}?`, () => approveReimbursement(c.id, true), 'Claim approved.')}
        </Row>
      )
    }),
    purchases: items.purchases.map((po) => (
      <Row key={po.id} title={`${po.po_number} · ${po.vendor?.name ?? ''}`} sub={[formatMoneyValue(po.total_amount), po.order_date && `ordered ${formatDay(po.order_date)}`].filter(Boolean).join(' · ')}>
        <Link className="btn secondary small-btn" to={`/inventory/purchase-orders/${po.id}`}>Open</Link>
        {approveBtn(po.id, `Approve purchase order ${po.po_number}?`, async () => purchaseOrdersApi.move(orgId, await purchaseOrdersApi.get(orgId, po.id), 'approve'), `Purchase order ${po.po_number} approved.`)}
      </Row>
    )),
    transfers: items.transfers.map((t) => (
      <Row key={t.id} title={t.transfer_number} sub={[t.from_location?.name, t.to_location?.name].filter(Boolean).join(' → ')}>
        <Link className="btn secondary small-btn" to={`/inventory/transfers/${t.id}`}>Open</Link>
        {approveBtn(t.id, `Approve stock transfer ${t.transfer_number}?`, async () => transfersApi.approve(orgId, await transfersApi.get(orgId, t.id)), `Transfer ${t.transfer_number} approved.`)}
      </Row>
    )),
    repairs: items.repairs.map((r) => (
      <Row key={r.id} title={`${r.repair_number} · ${r.device?.code ?? ''}`} sub={r.vendor?.name ?? 'In-house bench'}>
        <Link className="btn secondary small-btn" to="/inventory/repairs">Open</Link>
        {approveBtn(r.id, `Approve repair ${r.repair_number}?`, async () => repairsApi.approve(orgId, await repairsApi.get(orgId, r.id)), `Repair ${r.repair_number} approved.`)}
      </Row>
    )),
    disposals: items.disposals.map((d) => (
      <Row key={d.id} title={d.device?.code ?? 'A device'} sub={d.reason ?? ''}>
        <button type="button" className="btn danger-outline small-btn" disabled={busy === d.id} onClick={() => act(d.id, `Reject disposal of ${d.device?.code}?`, () => disposalsApi.decide(orgId, d.id, false), 'Disposal rejected.')}>Reject</button>
        {approveBtn(d.id, `Approve disposal of ${d.device?.code}?`, () => disposalsApi.decide(orgId, d.id, true), 'Disposal approved.')}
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
        {canSeeControlSetup && (
          <div className="row-actions" style={{ margin: 0 }}>
            <Link className="btn secondary small-btn" to="/approvals/delegations">My delegations</Link>
            <Link className="btn secondary small-btn" to="/approvals/policies">Approval policies</Link>
          </div>
        )}
      </div>

      <div className="tab-bar ap-tabs" role="tablist">
        {[['', 'All', total], ...KINDS.filter(([key]) => (items[key]?.length ?? 0) > 0 || asked === key).map(([key, label]) => [key, label.replace(/ approvals$/, ''), items[key].length])].map(([key, label, count]) => (
          <button key={key || 'all'} type="button" role="tab" aria-selected={(asked ?? '') === key} className={(asked ?? '') === key ? 'active' : ''} onClick={() => setParams(key ? { kind: key } : {}, { replace: true })}>
            {label} <span className="ap-count">{count}</span>
          </button>
        ))}
      </div>

      {notice && <div className="alert success">{notice}</div>}
      {unavailable.length > 0 && (
        <div className="alert warning small">Some approval sources could not be reached right now ({unavailable.join(', ')}). Showing everything else.</div>
      )}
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
            <ul className="panel ap-list">{rows[key]}</ul>
          </section>
        ))
      )}

      {reviewTask && (
        <TeamDrawer
          orgId={orgId}
          names={names}
          title="Tasks to check"
          initialTaskId={reviewTask.id}
          tasks={[reviewTask]}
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
        {sub && <small>{sub}</small>}
      </span>
      <span className="row-actions">{children}</span>
    </li>
  )
}
