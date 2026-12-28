import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { friendlyMessage } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/features/people/people.css'
import {
  approvePayrollRun,
  disbursePayrollRun,
  getPayrollRunReview,
  recalculatePayrollRun,
  reopenPayrollRun,
} from '../api.js'
import {
  filterReviewWorkers,
  formatPeriod,
  formatRunTimestamp,
  payrollPostingMessage,
  RUN_STEPS,
  runStatusLabel,
  runStepState,
  workerAttentionReasons,
  workerNeedsAttention,
} from '../payrollReview.js'
import { formatCurrency } from '../utils.js'

const FORBIDDEN_REVIEW_MSG =
  'Payroll runs cover the whole company, so only people with company-wide payroll access can open them.'

export default function PayrollRunDetail() {
  const { runId } = useParams()
  const { user } = useAuth()
  const { activeOrg, orgId } = useActiveOrg()
  const timeZone = activeOrg?.timezone
  const canManage = hasAccess(user, ACCESS.manageCompensation)
  const canBooks = hasAccess(user, ACCESS.books)

  const reviewQuery = useQuery(
    ['payroll-run-review', orgId, runId],
    ({ signal }) => getPayrollRunReview(runId, { signal }),
    { enabled: Boolean(orgId && runId), staleTime: 0 },
  )

  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [busyAction, setBusyAction] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState('')
  const [confirmKind, setConfirmKind] = useState(null) // 'approve_stale' | 'disburse'

  const review = reviewQuery.data
  const run = review?.run
  const totals = review?.totals
  const workers = Array.isArray(review?.workers) ? review.workers : []
  const unpaidLeaveTypes = Array.isArray(review?.unpaid_leave_types) ? review.unpaid_leave_types : []

  const attentionCount = workers.filter(workerNeedsAttention).length
  const filteredWorkers = filterReviewWorkers(workers, { filter, query })
  const paged = usePageSlice(filteredWorkers)

  // Use the payslips' shared currency for run totals when available, defaulting to INR.
  const runCurrency = workers.find((w) => w.payslip?.currency)?.payslip?.currency || 'INR'

  async function runAction(kind, fn, successMessage) {
    try {
      setBusyAction(kind)
      setActionError(null)
      setNotice('')
      await fn()
      setConfirmKind(null)
      setNotice(successMessage)
      invalidate(['payroll-runs', orgId])
      await reviewQuery.reload()
    } catch (err) {
      setConfirmKind(null)
      setActionError(err)
      if (err?.status === 409) {
        await reviewQuery.reload()
      }
    } finally {
      setBusyAction(null)
    }
  }

  function handleApproveClick() {
    if (review?.needs_recalculation) {
      setConfirmKind('approve_stale')
      return
    }
    runAction('approve', () => approvePayrollRun(runId), 'Payroll run approved.')
  }

  if (reviewQuery.loading && !review) {
    return (
      <div>
        <p className="pr-back">
          <Link to="/people/payroll">← Salary &amp; Reimbursement</Link>
        </p>
        <DetailSkeleton />
      </div>
    )
  }

  if (!review || !run) {
    const loadMsg = reviewQuery.error?.status === 403 ? FORBIDDEN_REVIEW_MSG : null
    return (
      <div>
        <p className="pr-back">
          <Link to="/people/payroll">← Salary &amp; Reimbursement</Link>
        </p>
        <ErrorBanner error={reviewQuery.error} message={loadMsg} onRetry={reviewQuery.reload} />
      </div>
    )
  }

  const period = formatPeriod(run.year, run.month)
  const isCalculated = run.status === 'calculated'
  const isApproved = run.status === 'approved'
  const isPaid = run.status === 'disbursed'
  const hasExtras =
    Number(totals?.total_attendance_cut || 0) > 0 ||
    Number(totals?.total_late_deduction || 0) > 0 ||
    Number(totals?.total_adjustment_earnings || 0) > 0 ||
    Number(totals?.total_adjustment_deductions || 0) > 0

  function stepDate(key) {
    if (key === 'calculated' && run.calculated_at) return formatRunTimestamp(run.calculated_at, timeZone)
    if (key === 'approved' && run.approved_at) return formatRunTimestamp(run.approved_at, timeZone)
    if (key === 'disbursed' && isPaid && run.updated_at) return formatRunTimestamp(run.updated_at, timeZone)
    return null
  }

  return (
    <div>
      <p className="pr-back">
        <Link to="/people/payroll">← Salary &amp; Reimbursement</Link>
      </p>

      <div className="pr-head">
        <div>
          <div className="pr-head-title">
            <h1>{period}</h1>
            <StatusBadge status={run.status} label={runStatusLabel(run.status)} />
          </div>
          <p className="pr-head-meta">
            <span className="mono">{run.payroll_code}</span>
          </p>
        </div>

        <div className="pr-actions">
          {canManage && isCalculated && (
            <>
              <button
                type="button"
                className="btn secondary"
                disabled={Boolean(busyAction)}
                aria-busy={busyAction === 'recalculate'}
                onClick={() => runAction('recalculate', () => recalculatePayrollRun(runId), 'Payroll run recalculated.')}
              >
                {busyAction === 'recalculate' ? 'Recalculating...' : 'Recalculate'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={Boolean(busyAction)}
                aria-busy={busyAction === 'approve'}
                onClick={handleApproveClick}
              >
                {busyAction === 'approve' ? 'Approving...' : 'Approve'}
              </button>
            </>
          )}
          {canManage && isApproved && (
            <>
              <button
                type="button"
                className="btn secondary"
                disabled={Boolean(busyAction)}
                aria-busy={busyAction === 'reopen'}
                onClick={() => runAction('reopen', () => reopenPayrollRun(runId), 'Payroll run reopened for changes.')}
              >
                {busyAction === 'reopen' ? 'Reopening...' : 'Reopen'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={Boolean(busyAction)}
                aria-busy={busyAction === 'disburse'}
                onClick={() => setConfirmKind('disburse')}
              >
                {busyAction === 'disburse' ? 'Disbursing...' : 'Disburse'}
              </button>
            </>
          )}
          {isPaid && canBooks && run.posting_status === 'posted' && (
            <Link className="btn secondary" to={`/books?tab=journal&source_type=payroll_run&source_id=${run.id}`}>
              Posted to accounts
            </Link>
          )}
        </div>
      </div>

      <ol className="pr-steps" aria-label="Payroll status">
        {RUN_STEPS.map((step, index) => {
          const state = runStepState(run.status, step.key)
          const when = stepDate(step.key)
          return (
            <li key={step.key} className={state} aria-current={state === 'here' ? 'step' : undefined}>
              <span className="pr-step-no" aria-hidden="true">{state === 'done' ? '✓' : index + 1}</span>
              <span className="pr-step-copy">
                <strong>{step.label}</strong>
                {when && <span>{when}</span>}
              </span>
            </li>
          )
        })}
      </ol>

      {notice && <div className="alert success" role="status">{notice}</div>}
      <ErrorBanner error={reviewQuery.error} onRetry={reviewQuery.reload} />
      <ErrorBanner
        error={actionError}
        message={
          actionError?.status === 409
            ? `${friendlyMessage(actionError)} The latest figures have been reloaded.`
            : null
        }
      />

      {review.needs_recalculation && (
        <div className="alert warn hr-attention">
          <span>
            Attendance, leave, salary, rules, bonuses, or claims changed after this run was calculated. Recalculate before approving so the figures stay up to date.
          </span>
          {canManage && isCalculated && (
            <div className="pr-alert-actions">
              <button
                type="button"
                className="btn secondary small-btn"
                disabled={Boolean(busyAction)}
                aria-busy={busyAction === 'recalculate'}
                onClick={() => runAction('recalculate', () => recalculatePayrollRun(runId), 'Payroll run recalculated.')}
              >
                {busyAction === 'recalculate' ? 'Recalculating...' : 'Recalculate'}
              </button>
            </div>
          )}
        </div>
      )}

      {isCalculated && unpaidLeaveTypes.length > 0 && (
        <div className="alert warn">
          <span>
            Approved leave of these types cuts pay this month:{' '}
            <strong>{unpaidLeaveTypes.map((t) => t.name).join(', ')}</strong>.
            {' '}You can mark individual days as paid on an employee&apos;s page while the run is calculated.
          </span>
        </div>
      )}

      {isPaid && run.posting_status === 'failed' && (
        <div className="alert error" title={run.posting_error || ''}>
          <span>Not posted to accounts: {payrollPostingMessage(run.posting_error)}</span>
        </div>
      )}
      {isPaid && run.posting_status === 'pending' && (
        <div className="alert info">Posting to accounts is pending.</div>
      )}

      {isApproved && (
        <div className="alert info">
          This run is approved and read-only. {canManage ? 'Reopen the run to change it.' : 'Ask someone with payroll management access to reopen it if changes are needed.'}
        </div>
      )}
      {isPaid && (
        <div className="alert info">This run is paid and locked. Figures can no longer be changed.</div>
      )}
      {!canManage && isCalculated && (
        <div className="alert info">You have read-only access to payroll. You can review figures, but cannot make changes.</div>
      )}

      <div className="pr-totals" aria-label="Payroll totals">
        <div className="pr-total">
          <span>Employees</span>
          <strong>{totals?.total_workers ?? run.total_workers}</strong>
        </div>
        <div className="pr-total">
          <span>Gross pay</span>
          <strong className="mono">{formatCurrency(totals?.total_gross ?? run.total_gross, runCurrency)}</strong>
        </div>
        <div className="pr-total">
          <span>Deductions</span>
          <strong className="mono">{formatCurrency(totals?.total_deductions ?? run.total_deductions, runCurrency)}</strong>
        </div>
        <div className="pr-total is-net">
          <span>Net pay</span>
          <strong className="mono">{formatCurrency(totals?.total_net ?? run.total_net, runCurrency)}</strong>
        </div>
      </div>

      {hasExtras && (
        <div className="pr-totals-sub">
          {Number(totals.total_attendance_cut || 0) > 0 && (
            <span>Unpaid days impact (already in gross): <strong className="mono">{formatCurrency(totals.total_attendance_cut, runCurrency)}</strong></span>
          )}
          {Number(totals.total_late_deduction || 0) > 0 && (
            <span>Late deductions: <strong className="mono">{formatCurrency(totals.total_late_deduction, runCurrency)}</strong></span>
          )}
          {Number(totals.total_adjustment_earnings || 0) > 0 && (
            <span>One-off earnings: <strong className="mono">{formatCurrency(totals.total_adjustment_earnings, runCurrency)}</strong></span>
          )}
          {Number(totals.total_adjustment_deductions || 0) > 0 && (
            <span>One-off deductions: <strong className="mono">{formatCurrency(totals.total_adjustment_deductions, runCurrency)}</strong></span>
          )}
        </div>
      )}

      <div className="toolbar pr-filter-bar">
        <div className="segmented" role="group" aria-label="Filter employees">
          <button
            type="button"
            className={filter === 'all' ? 'active' : undefined}
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            All ({workers.length})
          </button>
          <button
            type="button"
            className={filter === 'attention' ? 'active' : undefined}
            aria-pressed={filter === 'attention'}
            onClick={() => setFilter('attention')}
          >
            Needs attention ({attentionCount})
          </button>
        </div>
        <SearchBox
          value={query}
          placeholder="Search employee, code or issue"
          immediate
          minWidth={220}
          onChange={setQuery}
        />
      </div>

      <div className={`panel${reviewQuery.fetching ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table-plain">
          <thead>
            <tr>
              <th>Employee</th>
              <th className="right">Paid days</th>
              <th className="right">Unpaid days</th>
              <th className="right">Lates</th>
              <th className="right">Bonus</th>
              <th className="right">Late deduction</th>
              <th className="right">One-off</th>
              <th className="right">Net pay</th>
              <th>Attention</th>
            </tr>
          </thead>
          <tbody>
            {workers.length === 0 ? (
              <tr>
                <td colSpan={9} className="center-note">No employees were found in this payroll run.</td>
              </tr>
            ) : filteredWorkers.length === 0 ? (
              <tr>
                <td colSpan={9} className="center-note">
                  {filter === 'attention' && attentionCount === 0
                    ? 'No employees need attention in this run.'
                    : query
                      ? `No employees match "${query}".`
                      : 'No employees match the selected filter.'}
                </td>
              </tr>
            ) : (
              paged.rows.map((w) => {
                const slip = w.payslip
                const cur = slip?.currency || runCurrency
                const reasons = workerAttentionReasons(w)
                const oneOffEarnings = Number(slip?.adjustment_earnings || 0)
                const oneOffDeductions = Number(slip?.adjustment_deductions || 0)
                const isMissingSalary = !slip
                return (
                  <tr key={w.worker_id}>
                    <td>
                      <Link to={`/people/payroll/${runId}/${w.worker_id}`}>
                        <strong>{w.name}</strong>
                      </Link>
                      {w.code && <div className="muted small mono">{w.code}</div>}
                      {isMissingSalary && (
                        <div className="small" style={{ marginTop: 2 }}>
                          <Link to={`/people/employees/${w.worker_id}`}>Open employee record</Link>
                        </div>
                      )}
                    </td>
                    {isMissingSalary ? (
                      <>
                        <td className="right muted">—</td>
                        <td className="right muted">—</td>
                        <td className="right muted">—</td>
                        <td className="right muted">—</td>
                        <td className="right muted">—</td>
                        <td className="right muted">—</td>
                        <td className="right muted">—</td>
                      </>
                    ) : (
                      <>
                        <td className="right mono">{Number(slip.payable_days)}</td>
                        <td className="right mono">{Number(slip.unpaid_days) > 0 ? Number(slip.unpaid_days) : '0'}</td>
                        <td className="right mono">
                          {Number(slip.late_count || 0)} counted
                          {Number(slip.late_allowed_count || 0) > 0 && (
                            <div className="muted small">{Number(slip.late_allowed_count)} allowed</div>
                          )}
                        </td>
                        <td className="right mono">
                          {Number(slip.bonus_pay || 0) > 0 ? formatCurrency(slip.bonus_pay, cur) : '—'}
                        </td>
                        <td className="right mono">
                          {Number(slip.late_deduction || 0) > 0 ? (
                            <span className="amount-neg">-{formatCurrency(slip.late_deduction, cur)}</span>
                          ) : '—'}
                        </td>
                        <td className="right mono">
                          {oneOffEarnings > 0 && <div>+{formatCurrency(oneOffEarnings, cur)}</div>}
                          {oneOffDeductions > 0 && <div className="amount-neg">-{formatCurrency(oneOffDeductions, cur)}</div>}
                          {oneOffEarnings === 0 && oneOffDeductions === 0 && '—'}
                        </td>
                        <td className="right mono"><strong>{formatCurrency(slip.net_payable, cur)}</strong></td>
                      </>
                    )}
                    <td>
                      {reasons.length === 0 ? (
                        <span className="pr-ok-text">Ready</span>
                      ) : (
                        <div className="pr-attention-list">
                          {reasons.map((label) => (
                            <span
                              key={label}
                              className={`pr-attention-text${label.startsWith('No ') ? ' is-blocking' : ''}`}
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paged.pagerProps} />

      {confirmKind === 'approve_stale' && (
        <Dialog title="Approve without recalculating?" onClose={() => setConfirmKind(null)}>
          <p className="pr-confirm-note">
            Attendance, leave, salary, rules, bonuses, or claims changed after this run was last calculated.
            If you approve now, the existing figures will be locked as they are.
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn secondary"
              disabled={Boolean(busyAction)}
              onClick={() => runAction('recalculate', () => recalculatePayrollRun(runId), 'Payroll run recalculated.')}
            >
              Recalculate first
            </button>
            <button
              type="button"
              className="btn"
              disabled={Boolean(busyAction)}
              aria-busy={busyAction === 'approve'}
              onClick={() => runAction('approve', () => approvePayrollRun(runId), 'Payroll run approved.')}
            >
              {busyAction === 'approve' ? 'Approving...' : 'Approve anyway'}
            </button>
          </div>
        </Dialog>
      )}

      {confirmKind === 'disburse' && (
        <Dialog title={`Disburse ${period}?`} onClose={() => setConfirmKind(null)}>
          <p className="pr-confirm-note">
            This marks the payroll run as paid and locks every payslip. <strong>This cannot be undone</strong>, and <strong>no bank transfer is made</strong>. Pay employees through your bank separately.
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn secondary"
              disabled={Boolean(busyAction)}
              onClick={() => setConfirmKind(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={Boolean(busyAction)}
              aria-busy={busyAction === 'disburse'}
              onClick={() => runAction('disburse', () => disbursePayrollRun(runId), 'Payroll run marked as paid.')}
            >
              {busyAction === 'disburse' ? 'Disbursing...' : 'Disburse payroll'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
