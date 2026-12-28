import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import { friendlyMessage, getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/features/people/people.css'
import {
  addPayrollAdjustment,
  approveOvertime,
  approveReimbursement,
  decideBonus,
  getPayrollRunReview,
  getPayrollWorkerDetail,
  recalculatePayrollRun,
  removePayrollAdjustment,
  setPayrollDayDecision,
} from '../api.js'
import Field from '../components/Field.jsx'
import FormDialog from '../components/FormDialog.jsx'
import {
  bonusTypeLabel,
  buildPayslipLines,
  canDecideLate,
  canDecideLeave,
  dayKindLabel,
  dayNeedsLook,
  dayPayImpact,
  formatClockTime,
  formatPeriod,
  formatWorkDay,
  isOffDay,
  lateStatusLabel,
  leavePartLabel,
  neighborWorkers,
  noPayslipReason,
  policySummaryText,
  runStatusLabel,
} from '../payrollReview.js'
import { CLAIM_CATEGORIES } from '../selfService.js'
import useMyWorker from '../useMyWorker.js'
import { formatCurrency, formatDate, statusLabel } from '../utils.js'

const FORBIDDEN_DETAIL_MSG =
  'Payroll runs cover the whole company, so only people with company-wide payroll access can open them.'

const emptyAdjForm = () => ({ kind: 'earning', label: '', amount: '', reason: '' })

export default function PayrollWorkerDetail() {
  const { runId, workerId } = useParams()
  const { user } = useAuth()
  const { activeOrg, orgId } = useActiveOrg()
  const timeZone = activeOrg?.timezone
  const canManage = hasAccess(user, ACCESS.manageCompensation)
  const { worker: me } = useMyWorker()

  const detailQuery = useQuery(
    ['payroll-worker', orgId, runId, workerId],
    ({ signal }) => getPayrollWorkerDetail(runId, workerId, { signal }),
    { enabled: Boolean(orgId && runId && workerId), staleTime: 0 },
  )
  const reviewQuery = useQuery(
    ['payroll-run-review', orgId, runId],
    ({ signal }) => getPayrollRunReview(runId, { signal }),
    { enabled: Boolean(orgId && runId) },
  )

  const [dayFilter, setDayFilter] = useState('all')
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState('')
  const [busyKey, setBusyKey] = useState(null)

  const [decisionModal, setDecisionModal] = useState(null) // { date, field, value, title, label, reason }
  const [decisionSaving, setDecisionSaving] = useState(false)
  const [decisionError, setDecisionError] = useState(null)

  const [adjOpen, setAdjOpen] = useState(false)
  const [adjForm, setAdjForm] = useState(emptyAdjForm)
  const [adjSaving, setAdjSaving] = useState(false)
  const [adjError, setAdjError] = useState(null)
  const [removeAdj, setRemoveAdj] = useState(null)

  useEffect(() => {
    setDayFilter('all')
    setActionError(null)
    setNotice('')
    setDecisionModal(null)
    setAdjOpen(false)
    setRemoveAdj(null)
  }, [runId, workerId])

  const detail = detailQuery.data
  const run = detail?.run
  const worker = detail?.worker
  const payslip = detail?.payslip
  const salary = detail?.salary
  const dayLines = Array.isArray(detail?.day_lines) ? detail.day_lines : []
  const adjustments = Array.isArray(detail?.adjustments) ? detail.adjustments : []
  const bonuses = Array.isArray(detail?.bonuses) ? detail.bonuses : []
  const claims = Array.isArray(detail?.claims) ? detail.claims : []
  const overtime = Array.isArray(detail?.overtime) ? detail.overtime : []
  const policy = detail?.policy

  const reviewWorkers = Array.isArray(reviewQuery.data?.workers) ? reviewQuery.data.workers : []
  const { prev, next, index, total } = neighborWorkers(reviewWorkers, workerId)

  const isOwnRecord = Boolean(me?.id && workerId === me.id)
  const isCalculated = run?.status === 'calculated'
  const isApproved = run?.status === 'approved'
  const isPaid = run?.status === 'disbursed'
  const canEdit = Boolean(canManage && isCalculated && !isOwnRecord)

  const currency = payslip?.currency || salary?.currency || 'INR'
  const breakdown = buildPayslipLines(payslip, adjustments)
  const lookDaysCount = dayLines.filter(dayNeedsLook).length
  const shownDays = dayFilter === 'look' ? dayLines.filter(dayNeedsLook) : dayLines

  const adjFieldErrors = getFieldErrors(adjError)
  const decisionFieldErrors = getFieldErrors(decisionError)

  function handleDetailError(err, setErr) {
    setErr(err)
    if (err?.status === 409) {
      detailQuery.reload()
      invalidate(['payroll-run-review', orgId, runId])
    }
  }

  function applyUpdatedDetail(updated, msg) {
    detailQuery.setData(updated)
    invalidate(['payroll-run-review', orgId, runId])
    invalidate(['payroll-runs', orgId])
    setNotice(msg)
    setActionError(null)
  }

  function openDecision(day, field, value, title, label) {
    setDecisionError(null)
    setDecisionModal({
      date: day.date,
      field,
      value,
      title,
      label,
      reason: day.decision?.reason || '',
    })
  }

  async function submitDecision(e) {
    e.preventDefault()
    if (!decisionModal) return
    const trimmed = decisionModal.reason.trim()
    if (!trimmed) {
      setDecisionError({ message: 'Please enter a reason for this decision.' })
      return
    }
    try {
      setDecisionSaving(true)
      setDecisionError(null)
      const body = { [decisionModal.field]: decisionModal.value, reason: trimmed }
      const updated = await setPayrollDayDecision(runId, workerId, decisionModal.date, body)
      setDecisionModal(null)
      applyUpdatedDetail(updated, `Saved decision for ${formatWorkDay(decisionModal.date).date}.`)
    } catch (err) {
      handleDetailError(err, setDecisionError)
    } finally {
      setDecisionSaving(false)
    }
  }

  async function clearDecision(day, field) {
    const key = `clear-${day.date}-${field}`
    try {
      setBusyKey(key)
      setActionError(null)
      const updated = await setPayrollDayDecision(runId, workerId, day.date, { [field]: null })
      applyUpdatedDetail(updated, `Cleared decision for ${formatWorkDay(day.date).date}.`)
    } catch (err) {
      handleDetailError(err, setActionError)
    } finally {
      setBusyKey(null)
    }
  }

  async function submitAdjustment(e) {
    e.preventDefault()
    const amountNum = Number(adjForm.amount)
    if (!adjForm.label.trim() || !adjForm.reason.trim() || !(amountNum > 0)) {
      setAdjError({ message: 'Enter a label, an amount greater than 0, and a reason.' })
      return
    }
    try {
      setAdjSaving(true)
      setAdjError(null)
      const updated = await addPayrollAdjustment(runId, workerId, {
        kind: adjForm.kind,
        label: adjForm.label.trim(),
        amount: adjForm.amount,
        reason: adjForm.reason.trim(),
      })
      setAdjOpen(false)
      setAdjForm(emptyAdjForm())
      applyUpdatedDetail(updated, 'One-off line added.')
    } catch (err) {
      handleDetailError(err, setAdjError)
    } finally {
      setAdjSaving(false)
    }
  }

  async function confirmRemoveAdjustment() {
    if (!removeAdj) return
    const key = `rm-adj-${removeAdj.id}`
    try {
      setBusyKey(key)
      setActionError(null)
      const updated = await removePayrollAdjustment(runId, workerId, removeAdj.id)
      setRemoveAdj(null)
      applyUpdatedDetail(updated, 'One-off line removed.')
    } catch (err) {
      setRemoveAdj(null)
      handleDetailError(err, setActionError)
    } finally {
      setBusyKey(null)
    }
  }

  async function handlePendingDecision(key, fn, { recalculate = false, doneMessage }) {
    try {
      setBusyKey(key)
      setActionError(null)
      setNotice('')
      await fn()
      if (recalculate && isCalculated) {
        await recalculatePayrollRun(runId)
      }
      await detailQuery.reload()
      invalidate(['payroll-run-review', orgId, runId])
      invalidate(['payroll-runs', orgId])
      setNotice(doneMessage)
    } catch (err) {
      setActionError(err)
      // The approval may have gone through even though the recalculation after it did not.
      detailQuery.reload()
      invalidate(['payroll-run-review', orgId, runId])
    } finally {
      setBusyKey(null)
    }
  }

  if (detailQuery.loading && !detail) {
    return (
      <div>
        <p className="pr-back">
          <Link to={`/people/payroll/${runId}`}>← Back to payroll run</Link>
        </p>
        <DetailSkeleton />
      </div>
    )
  }

  if (!detail || !run || !worker) {
    const loadMsg = detailQuery.error?.status === 403 ? FORBIDDEN_DETAIL_MSG : null
    return (
      <div>
        <p className="pr-back">
          <Link to={`/people/payroll/${runId}`}>← Back to payroll run</Link>
        </p>
        <ErrorBanner error={detailQuery.error} message={loadMsg} onRetry={detailQuery.reload} />
      </div>
    )
  }

  const period = formatPeriod(run.year, run.month)
  const hasMonthItems = bonuses.length > 0 || claims.length > 0 || overtime.length > 0
  const reviewRow = reviewWorkers.find((w) => w.worker_id === workerId)

  return (
    <div>
      <div className="pr-worker-nav">
        <p className="pr-back" style={{ margin: 0 }}>
          <Link to={`/people/payroll/${runId}`}>← {period}</Link>
        </p>
        <div className="pr-pager-links">
          {index >= 0 && (
            <span className="muted small" style={{ marginRight: 4 }}>
              {index + 1} of {total}
            </span>
          )}
          {prev ? (
            <Link className="btn secondary small-btn" to={`/people/payroll/${runId}/${prev.worker_id}`}>
              ← {prev.name}
            </Link>
          ) : (
            <button type="button" className="btn secondary small-btn" disabled>← Previous</button>
          )}
          {next ? (
            <Link className="btn secondary small-btn" to={`/people/payroll/${runId}/${next.worker_id}`}>
              {next.name} →
            </Link>
          ) : (
            <button type="button" className="btn secondary small-btn" disabled>Next →</button>
          )}
        </div>
      </div>

      <div className="pr-head">
        <div>
          <div className="pr-head-title">
            <h1>{worker.name}</h1>
            <StatusBadge status={run.status} label={runStatusLabel(run.status)} />
          </div>
          <p className="pr-head-meta">
            {worker.code && <><span className="mono">{worker.code}</span>{' · '}</>}
            {period}
            {' · '}
            <Link to={`/people/employees/${worker.worker_id}`}>Employee record</Link>
          </p>
        </div>

        <div className="pr-net-box">
          <span>Net pay</span>
          <strong className="mono">
            {payslip ? formatCurrency(payslip.net_payable, currency) : '—'}
          </strong>
        </div>
      </div>

      {notice && <div className="alert success" role="status">{notice}</div>}
      <ErrorBanner error={detailQuery.error} onRetry={detailQuery.reload} />
      <ErrorBanner
        error={actionError}
        message={
          actionError?.status === 409
            ? `${friendlyMessage(actionError)} The latest figures have been reloaded.`
            : null
        }
      />

      {isApproved && (
        <div className="alert info">This run is approved. Reopen the run to change it.</div>
      )}
      {isPaid && (
        <div className="alert info">This run is paid and locked. Changes are no longer allowed.</div>
      )}
      {!canManage && isCalculated && (
        <div className="alert info">You have read-only access to payroll, so decisions and one-off lines are hidden.</div>
      )}
      {canManage && isCalculated && isOwnRecord && (
        <div className="alert warn">
          This is your own payslip. Someone else with payroll access must make day decisions, one-off lines, or approvals for you.
        </div>
      )}
      {detail.needs_recalculation && (
        <div className="alert warn hr-attention">
          <span>Other records changed after this run was calculated. Return to the run page to recalculate before approving.</span>
          <Link className="btn secondary small-btn" to={`/people/payroll/${runId}`}>Open run</Link>
        </div>
      )}
      {!payslip && (
        <div className="alert warn hr-attention">
          <span>
            No payslip for this month: <strong>{noPayslipReason(reviewRow, salary)}</strong>.
          </span>
          <Link className="btn secondary small-btn" to={`/people/employees/${worker.worker_id}`}>Open employee record</Link>
        </div>
      )}

      <div className="pr-split">
        <section className="panel" style={{ padding: 0 }}>
          <div className="pr-panel-head">
            <h2>Earnings &amp; deductions</h2>
            {payslip && (
              <span className="muted small">
                {Number(payslip.payable_days)} paid {Number(payslip.payable_days) === 1 ? 'day' : 'days'}
                {Number(payslip.unpaid_days) > 0 && `, ${Number(payslip.unpaid_days)} unpaid`}
              </span>
            )}
          </div>
          {!payslip ? (
            <div className="pr-panel-body muted small">
              No figures to show until this employee has a salary structure and the run is recalculated.
            </div>
          ) : (
            <table className="pr-line-table">
              <tbody>
                <tr className="pr-line-section">
                  <td colSpan={2}>Earnings</td>
                </tr>
                {breakdown.earningLines.map((line) => (
                  <tr key={line.key} className={line.isInfoOnly ? 'is-info' : undefined}>
                    <td>
                      {line.label}
                      {line.note && <span className="pr-line-note">{line.note}</span>}
                    </td>
                    <td className={`right mono${line.isReduction ? ' amount-neg' : ''}`}>
                      {line.isInfoOnly
                        ? formatCurrency(line.amount, currency)
                        : line.isReduction
                          ? `-${formatCurrency(line.amount, currency)}`
                          : formatCurrency(line.amount, currency)}
                    </td>
                  </tr>
                ))}
                <tr className="is-subtotal">
                  <td>Gross pay</td>
                  <td className="right mono">{formatCurrency(breakdown.grossEarned, currency)}</td>
                </tr>
                <tr className="pr-line-section">
                  <td colSpan={2}>Deductions</td>
                </tr>
                {breakdown.deductionLines.length === 0 ? (
                  <tr>
                    <td className="muted">None</td>
                    <td className="right mono">{formatCurrency(0, currency)}</td>
                  </tr>
                ) : (
                  breakdown.deductionLines.map((line) => (
                    <tr key={line.key}>
                      <td>{line.label}</td>
                      <td className="right mono amount-neg">-{formatCurrency(line.amount, currency)}</td>
                    </tr>
                  ))
                )}
                <tr className="is-subtotal">
                  <td>Total deductions</td>
                  <td className="right mono amount-neg">-{formatCurrency(breakdown.totalDeductions, currency)}</td>
                </tr>
                <tr className="is-net">
                  <td>Net pay</td>
                  <td className="right mono">{formatCurrency(breakdown.netPayable, currency)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </section>

        <section className="panel" style={{ padding: 0 }}>
          <div className="pr-panel-head">
            <h2>One-off lines</h2>
            {canEdit && payslip && (
              <button
                type="button"
                className="btn secondary small-btn"
                onClick={() => {
                  setAdjForm(emptyAdjForm())
                  setAdjError(null)
                  setAdjOpen(true)
                }}
              >
                Add line
              </button>
            )}
          </div>
          {adjustments.length === 0 ? (
            <div className="pr-panel-body muted small">
              No one-off earnings or deductions for this month.
            </div>
          ) : (
            <div className="pr-adj-list">
              {adjustments.map((adj) => (
                <div key={adj.id} className="pr-adj-item">
                  <div className="pr-adj-meta">
                    <div>
                      <strong>{adj.label}</strong>{' '}
                      <span className="muted small">({adj.kind === 'earning' ? 'Earning' : 'Deduction'})</span>
                    </div>
                    {adj.reason && <div className="muted small" style={{ marginTop: 2 }}>{adj.reason}</div>}
                  </div>
                  <div className="pr-adj-right">
                    <span className={`mono${adj.kind === 'deduction' ? ' amount-neg' : ''}`}>
                      <strong>
                        {adj.kind === 'deduction' ? '-' : '+'}
                        {formatCurrency(adj.amount, currency)}
                      </strong>
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn danger-outline small-btn"
                        disabled={busyKey === `rm-adj-${adj.id}`}
                        onClick={() => setRemoveAdj(adj)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="people-section">
        <div className="pr-filter-bar">
          <div>
            <h2 style={{ margin: 0 }}>Attendance day by day</h2>
            <p className="muted small" style={{ margin: '2px 0 0' }}>{policySummaryText(policy)}</p>
          </div>
          {dayLines.length > 0 && (
            <div className="segmented" role="group" aria-label="Filter attendance days">
              <button
                type="button"
                className={dayFilter === 'all' ? 'active' : undefined}
                aria-pressed={dayFilter === 'all'}
                onClick={() => setDayFilter('all')}
              >
                All days ({dayLines.length})
              </button>
              <button
                type="button"
                className={dayFilter === 'look' ? 'active' : undefined}
                aria-pressed={dayFilter === 'look'}
                onClick={() => setDayFilter('look')}
              >
                Needs a look ({lookDaysCount})
              </button>
            </div>
          )}
        </div>

        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Date</th>
                <th>Day</th>
                <th>In / out</th>
                <th>Late</th>
                <th>Leave</th>
                <th>Pay impact</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {dayLines.length === 0 ? (
                <tr>
                  <td colSpan={7} className="center-note">No day-by-day attendance snapshot is available for this payslip.</td>
                </tr>
              ) : shownDays.length === 0 ? (
                <tr>
                  <td colSpan={7} className="center-note">No days need a closer look this month.</td>
                </tr>
              ) : (
                shownDays.map((day) => {
                  const { date, weekday } = formatWorkDay(day.date)
                  const needsLook = dayNeedsLook(day)
                  const isOff = isOffDay(day)
                  const leaves = Array.isArray(day.leave) ? day.leave : []
                  const showLateControls = canEdit && canDecideLate(day)
                  const showLeaveControls = canEdit && canDecideLeave(day)
                  const hasLateDecision = Boolean(day.decision?.late_decision)
                  const hasLeaveDecision = day.decision?.leave_paid !== null && day.decision?.leave_paid !== undefined
                  return (
                    <tr
                      key={day.date}
                      className={`pr-day-row${needsLook ? ' needs-look' : ''}${isOff ? ' is-off' : ''}`}
                    >
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="att-weekday">{weekday}</span>
                        <span className="mono">{date}</span>
                      </td>
                      <td>
                        <strong>{dayKindLabel(day.kind)}</strong>
                        {day.note && <div className="muted small">{day.note}</div>}
                      </td>
                      <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                        {day.clock_in || day.clock_out
                          ? `${formatClockTime(day.clock_in, timeZone)} – ${formatClockTime(day.clock_out, timeZone)}`
                          : '—'}
                      </td>
                      <td>
                        {day.late ? (
                          <div>
                            <strong>{lateStatusLabel(day.late)}</strong>
                            {Number(day.late_minutes) > 0 && (
                              <span className="muted small"> ({Number(day.late_minutes)} min)</span>
                            )}
                            {day.late_reason && <div className="muted small">{day.late_reason}</div>}
                          </div>
                        ) : Number(day.late_minutes) > 0 ? (
                          <span className="muted small">{Number(day.late_minutes)} min</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {leaves.length === 0 ? (
                          '—'
                        ) : (
                          leaves.map((lv, idx) => (
                            <div key={`${day.date}-lv-${idx}`} className="pr-leave-line">
                              <strong>{lv.plan}</strong>{' '}
                              <span className="muted small">
                                ({leavePartLabel(lv.part)}, {lv.paid ? 'Paid' : 'Unpaid'})
                              </span>
                            </div>
                          ))
                        )}
                      </td>
                      <td>
                        <span className={Number(day.cut_days) > 0 ? 'amount-neg' : undefined}>
                          {dayPayImpact(day)}
                        </span>
                      </td>
                      <td>
                        {day.decision?.reason && (
                          <div className="pr-decision-note">
                            <strong>
                              {[
                                hasLateDecision && (day.decision.late_decision === 'allowed' ? 'Late allowed' : 'Late counted'),
                                hasLeaveDecision && (day.decision.leave_paid ? 'Leave paid' : 'Leave unpaid'),
                              ].filter(Boolean).join(', ')}
                              :
                            </strong>{' '}
                            {day.decision.reason}
                          </div>
                        )}

                        {(showLateControls || showLeaveControls) && (
                          <div className="pr-day-actions">
                            {showLateControls && (
                              <>
                                <button
                                  type="button"
                                  className={`btn small-btn${day.decision?.late_decision === 'allowed' ? '' : ' secondary'}`}
                                  onClick={() => openDecision(day, 'late_decision', 'allowed', `Allow late on ${date}`, 'Reason for allowing this late')}
                                >
                                  Allow late
                                </button>
                                <button
                                  type="button"
                                  className={`btn small-btn${day.decision?.late_decision === 'counted' ? '' : ' secondary'}`}
                                  onClick={() => openDecision(day, 'late_decision', 'counted', `Count late on ${date}`, 'Reason for counting this late')}
                                >
                                  Count it
                                </button>
                                {hasLateDecision && (
                                  <button
                                    type="button"
                                    className="btn secondary small-btn"
                                    disabled={busyKey === `clear-${day.date}-late_decision`}
                                    onClick={() => clearDecision(day, 'late_decision')}
                                  >
                                    Clear late
                                  </button>
                                )}
                              </>
                            )}
                            {showLeaveControls && (
                              <>
                                <button
                                  type="button"
                                  className={`btn small-btn${day.decision?.leave_paid === true ? '' : ' secondary'}`}
                                  onClick={() => openDecision(day, 'leave_paid', true, `Mark leave paid on ${date}`, 'Reason for marking leave paid')}
                                >
                                  Paid
                                </button>
                                <button
                                  type="button"
                                  className={`btn small-btn${day.decision?.leave_paid === false ? '' : ' secondary'}`}
                                  onClick={() => openDecision(day, 'leave_paid', false, `Mark leave unpaid on ${date}`, 'Reason for marking leave unpaid')}
                                >
                                  Unpaid
                                </button>
                                {hasLeaveDecision && (
                                  <button
                                    type="button"
                                    className="btn secondary small-btn"
                                    disabled={busyKey === `clear-${day.date}-leave_paid`}
                                    onClick={() => clearDecision(day, 'leave_paid')}
                                  >
                                    Clear leave
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                        {!day.decision?.reason && !showLateControls && !showLeaveControls && (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="people-section">
        <h2>Bonuses, claims &amp; overtime</h2>
        {!hasMonthItems ? (
          <div className="panel muted small">No bonuses, reimbursement claims, or overtime records for this month.</div>
        ) : (
          <div className="pr-item-grid">
            {bonuses.length > 0 && (
              <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
                <div className="pr-panel-head">
                  <h2>Bonuses</h2>
                </div>
                <table className="table-plain">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Reason</th>
                      <th className="right">Amount</th>
                      <th>Status</th>
                      <th className="right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bonuses.map((b) => (
                      <tr key={b.id}>
                        <td><strong>{bonusTypeLabel(b.bonus_type)}</strong></td>
                        <td className="muted small">{b.reason || '—'}</td>
                        <td className="right mono"><strong>{formatCurrency(b.amount, b.currency || currency)}</strong></td>
                        <td><StatusBadge status={b.status} label={statusLabel(b.status)} /></td>
                        <td className="right">
                          {canEdit && b.status === 'pending' && (
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn small-btn"
                                disabled={Boolean(busyKey)}
                                onClick={() =>
                                  handlePendingDecision(
                                    `bonus-ok-${b.id}`,
                                    () => decideBonus(workerId, b.id, true),
                                    { recalculate: true, doneMessage: 'Bonus approved and run recalculated.' },
                                  )
                                }
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn danger-outline small-btn"
                                disabled={Boolean(busyKey)}
                                onClick={() =>
                                  handlePendingDecision(
                                    `bonus-no-${b.id}`,
                                    () => decideBonus(workerId, b.id, false),
                                    { doneMessage: 'Bonus rejected.' },
                                  )
                                }
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {claims.length > 0 && (
              <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
                <div className="pr-panel-head">
                  <h2>Reimbursement claims</h2>
                </div>
                <table className="table-plain">
                  <thead>
                    <tr>
                      <th>Claim</th>
                      <th>Category</th>
                      <th>Date</th>
                      <th>Description</th>
                      <th className="right">Amount</th>
                      <th>Status</th>
                      <th className="right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {claims.map((c) => (
                      <tr key={c.id}>
                        <td className="mono">{c.claim_code}</td>
                        <td>{CLAIM_CATEGORIES[c.category] || c.category}</td>
                        <td>{formatDate(c.spent_date)}</td>
                        <td className="muted small">{c.description || '—'}</td>
                        <td className="right mono"><strong>{formatCurrency(c.amount, c.currency || currency)}</strong></td>
                        <td><StatusBadge status={c.status} label={statusLabel(c.status)} /></td>
                        <td className="right">
                          {canEdit && c.status === 'submitted' && (
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn small-btn"
                                disabled={Boolean(busyKey)}
                                onClick={() =>
                                  handlePendingDecision(
                                    `claim-ok-${c.id}`,
                                    () => approveReimbursement(c.id, true),
                                    { recalculate: true, doneMessage: 'Claim approved and run recalculated.' },
                                  )
                                }
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn danger-outline small-btn"
                                disabled={Boolean(busyKey)}
                                onClick={() =>
                                  handlePendingDecision(
                                    `claim-no-${c.id}`,
                                    () => approveReimbursement(c.id, false),
                                    { doneMessage: 'Claim rejected.' },
                                  )
                                }
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {overtime.length > 0 && (
              <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
                <div className="pr-panel-head">
                  <h2>Overtime</h2>
                </div>
                <table className="table-plain">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th className="right">Hours</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th className="right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overtime.map((ot) => (
                      <tr key={ot.id}>
                        <td className="mono">{formatWorkDay(ot.work_date).date}</td>
                        <td className="right mono"><strong>{Number(ot.rounded_overtime_hours)} h</strong></td>
                        <td className="muted small">{ot.reason || '—'}</td>
                        <td><StatusBadge status={ot.status} label={statusLabel(ot.status)} /></td>
                        <td className="right">
                          {canEdit && ot.status === 'pending' && (
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn small-btn"
                                disabled={Boolean(busyKey)}
                                onClick={() =>
                                  handlePendingDecision(
                                    `ot-ok-${ot.id}`,
                                    () => approveOvertime(ot.id, true),
                                    { recalculate: true, doneMessage: 'Overtime approved and run recalculated.' },
                                  )
                                }
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn danger-outline small-btn"
                                disabled={Boolean(busyKey)}
                                onClick={() =>
                                  handlePendingDecision(
                                    `ot-no-${ot.id}`,
                                    () => approveOvertime(ot.id, false),
                                    { doneMessage: 'Overtime rejected.' },
                                  )
                                }
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {decisionModal && (
        <FormDialog
          title={decisionModal.title}
          onClose={() => setDecisionModal(null)}
          onSubmit={submitDecision}
          submitLabel="Save decision"
          savingLabel="Saving..."
          saving={decisionSaving}
          error={decisionError}
        >
          <Field label={decisionModal.label} required error={decisionFieldErrors.reason}>
            <textarea
              rows={3}
              value={decisionModal.reason}
              onChange={(e) => setDecisionModal({ ...decisionModal, reason: e.target.value })}
              placeholder="Write a short reason for the record"
            />
          </Field>
        </FormDialog>
      )}

      {adjOpen && (
        <FormDialog
          title="Add one-off line"
          intro="One-off lines stay attached to this employee in this payroll run even if you recalculate."
          onClose={() => setAdjOpen(false)}
          onSubmit={submitAdjustment}
          submitLabel="Add line"
          savingLabel="Adding..."
          saving={adjSaving}
          error={adjError}
        >
          <div className="grid-2">
            <Field label="Type" required error={adjFieldErrors.kind}>
              <select
                value={adjForm.kind}
                onChange={(e) => setAdjForm({ ...adjForm, kind: e.target.value })}
              >
                <option value="earning">Earning</option>
                <option value="deduction">Deduction</option>
              </select>
            </Field>
            <Field label={`Amount (${currency})`} required error={adjFieldErrors.amount}>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={adjForm.amount}
                onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Label" required error={adjFieldErrors.label}>
            <input
              type="text"
              maxLength={128}
              value={adjForm.label}
              onChange={(e) => setAdjForm({ ...adjForm, label: e.target.value })}
              placeholder="For example: Arrears or uniform recovery"
            />
          </Field>
          <Field label="Reason" required error={adjFieldErrors.reason}>
            <textarea
              rows={2}
              value={adjForm.reason}
              onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
              placeholder="Why this line is being added"
            />
          </Field>
        </FormDialog>
      )}

      {removeAdj && (
        <Dialog title="Remove one-off line?" onClose={() => setRemoveAdj(null)}>
          <p className="pr-confirm-note">
            Remove <strong>{removeAdj.label}</strong> ({removeAdj.kind === 'deduction' ? '-' : '+'}
            {formatCurrency(removeAdj.amount, currency)})? The payslip will recalculate right away.
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn secondary"
              disabled={Boolean(busyKey)}
              onClick={() => setRemoveAdj(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={Boolean(busyKey)}
              aria-busy={busyKey === `rm-adj-${removeAdj.id}`}
              onClick={confirmRemoveAdjustment}
            >
              {busyKey === `rm-adj-${removeAdj.id}` ? 'Removing...' : 'Remove line'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
