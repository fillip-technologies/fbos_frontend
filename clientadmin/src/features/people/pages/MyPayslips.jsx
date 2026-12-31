import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import '@/features/people/people.css'
import { getMyPayslips } from '../api.js'
import PayslipLineTable from '../components/PayslipLineTable.jsx'
import {
  buildPayslipLines,
  dayKindLabel,
  dayPayImpact,
  daysAffectingPay,
  formatClockTime,
  formatPeriod,
  formatWorkDay,
  lateStatusLabel,
  leavePartLabel,
  runStatusLabel,
} from '../payrollReview.js'
import useMyWorker from '../useMyWorker.js'
import { formatCurrency } from '../utils.js'

export default function MyPayslips() {
  const { user } = useAuth()
  const { activeOrg } = useActiveOrg()
  const timeZone = activeOrg?.timezone
  const { worker, missing, error: workerError } = useMyWorker()
  const query = useQuery(
    ['my-payslips', user?.organization?.id, user?.id],
    ({ signal }) => getMyPayslips({ signal }),
    { enabled: Boolean(worker) },
  )
  const payslips = Array.isArray(query.data) ? query.data : []
  const pagedPayslips = usePageSlice(payslips)
  const [selected, setSelected] = useState(null)

  const selectedAdjustments = Array.isArray(selected?.adjustments) ? selected.adjustments : []
  const selectedBreakdown = selected ? buildPayslipLines(selected, selectedAdjustments) : null
  const hasDayLines = Array.isArray(selected?.day_lines)
  const affectingDays = hasDayLines ? daysAffectingPay(selected.day_lines) : []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My Payslips</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Monthly payslips issued from finalized payroll runs.
          </p>
        </div>
        <div className="row-actions" style={{ margin: 0 }}>
          <Link className="btn secondary small-btn" to="/people/my-salary">My salary structure</Link>
          <Link className="btn secondary small-btn" to="/people/payroll?claim=1">Reimbursement claim</Link>
        </div>
      </div>

      {missing && (
        <div className="alert">Your login has no employee record yet, so no payslips are linked to your account.</div>
      )}
      <ErrorBanner error={workerError || query.error} onRetry={query.reload} />

      {!missing && (
        query.loading ? (
          <PanelSkeleton />
        ) : (
          <>
            <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="table-plain payslips">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Paid days</th>
                    <th>Basic</th>
                    <th>Allowances</th>
                    <th>Reimbursements</th>
                    <th>Gross</th>
                    <th>Deductions</th>
                    <th>Net Pay</th>
                    <th>Status</th>
                    <th className="right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {payslips.length === 0 ? (
                    <tr><td colSpan={10} className="center-note">No payslips issued yet.</td></tr>
                  ) : (
                    pagedPayslips.rows.map((p) => {
                      const allowances = ['allowances_earned', 'overtime_pay', 'bonus_pay', 'post_allowance_pay']
                        .reduce((sum, field) => sum + Number(p[field] || 0), 0)
                      const period = formatPeriod(p.year, p.month)
                      return (
                        <tr key={p.id}>
                          <td>
                            <button
                              type="button"
                              className="pr-link-btn"
                              onClick={() => setSelected(p)}
                            >
                              {period}
                            </button>
                          </td>
                          <td>{Number(p.payable_days)}</td>
                          <td className="mono">{formatCurrency(p.basic_earned, p.currency)}</td>
                          <td className="mono">{formatCurrency(allowances, p.currency)}</td>
                          <td className="mono">{formatCurrency(p.reimbursements_pay, p.currency)}</td>
                          <td className="mono">{formatCurrency(p.gross_earned, p.currency)}</td>
                          <td className="mono amount-neg">-{formatCurrency(p.total_deductions, p.currency)}</td>
                          <td className="mono"><strong>{formatCurrency(p.net_payable, p.currency)}</strong></td>
                          <td><StatusBadge status={p.status} label={runStatusLabel(p.status)} /></td>
                          <td className="right">
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              aria-label={`View ${period} payslip`}
                              onClick={() => setSelected(p)}
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pager {...pagedPayslips.pagerProps} />
          </>
        )
      )}

      {selected && (
        <Dialog wide title={`${formatPeriod(selected.year, selected.month)} payslip`} onClose={() => setSelected(null)}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <StatusBadge status={selected.status} label={runStatusLabel(selected.status)} />
            <div className="pr-net-box">
              <span>Net pay</span>
              <strong className="mono">{formatCurrency(selected.net_payable, selected.currency)}</strong>
            </div>
          </div>

          <div className="pr-payslip-counts" aria-label="Attendance summary">
            <div className="pr-payslip-count">
              <span>Paid days</span>
              <strong>{Number(selected.payable_days || 0)}</strong>
            </div>
            <div className="pr-payslip-count">
              <span>Unpaid days</span>
              <strong>{Number(selected.unpaid_days || 0)}</strong>
            </div>
            <div className="pr-payslip-count">
              <span>Lates counted</span>
              <strong>{Number(selected.late_count || 0)}</strong>
            </div>
            <div className="pr-payslip-count">
              <span>Lates allowed</span>
              <strong>{Number(selected.late_allowed_count || 0)}</strong>
            </div>
          </div>

          <section className="panel" style={{ padding: 0, marginBottom: 14 }}>
            <div className="pr-panel-head">
              <h2>Earnings &amp; deductions</h2>
            </div>
            <PayslipLineTable breakdown={selectedBreakdown} currency={selected.currency} />
          </section>

          {selectedAdjustments.length > 0 && (
            <section className="panel" style={{ padding: 0, marginBottom: 14 }}>
              <div className="pr-panel-head">
                <h2>One-off lines</h2>
              </div>
              <div className="pr-adj-list">
                {selectedAdjustments.map((adj, idx) => (
                  <div key={`${adj.kind}-${adj.label}-${idx}`} className="pr-adj-item">
                    <div className="pr-adj-meta">
                      <strong>{adj.label}</strong>{' '}
                      <span className="muted small">({adj.kind === 'earning' ? 'Earning' : 'Deduction'})</span>
                    </div>
                    <div className="pr-adj-right">
                      <span className={`mono${adj.kind === 'deduction' ? ' amount-neg' : ''}`}>
                        <strong>
                          {adj.kind === 'deduction' ? '-' : '+'}
                          {formatCurrency(adj.amount, selected.currency)}
                        </strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <div className="pr-panel-head">
              <h2>Days that affected pay</h2>
            </div>
            {!hasDayLines ? (
              <div className="pr-panel-body muted small">
                Day-by-day attendance details are not available for this payslip.
              </div>
            ) : affectingDays.length === 0 ? (
              <div className="pr-panel-body muted small">
                No days affected pay this month.
              </div>
            ) : (
              <table className="table-plain">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Day</th>
                    <th>In / out</th>
                    <th>Late</th>
                    <th>Leave</th>
                    <th>Pay impact</th>
                  </tr>
                </thead>
                <tbody>
                  {affectingDays.map((day) => {
                    const { date, weekday } = formatWorkDay(day.date)
                    const leaves = Array.isArray(day.leave) ? day.leave : []
                    return (
                      <tr key={day.date}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className="att-weekday">{weekday}</span>{' '}
                          <span className="mono">{date}</span>
                        </td>
                        <td><strong>{dayKindLabel(day.kind)}</strong></td>
                        <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                          {day.clock_in || day.clock_out
                            ? `${formatClockTime(day.clock_in, timeZone)} – ${formatClockTime(day.clock_out, timeZone)}`
                            : '—'}
                        </td>
                        <td>
                          {day.late ? (
                            <>
                              <strong>{lateStatusLabel(day.late)}</strong>
                              {Number(day.late_minutes) > 0 && (
                                <span className="muted small"> ({Number(day.late_minutes)} min)</span>
                              )}
                            </>
                          ) : Number(day.late_minutes) > 0 ? (
                            <span className="muted small">{Number(day.late_minutes)} min</span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          {leaves.length === 0 ? '—' : leaves.map((lv, i) => (
                            <div key={`${day.date}-lv-${i}`} className="pr-leave-line">
                              <strong>{lv.plan}</strong>{' '}
                              <span className="muted small">
                                ({leavePartLabel(lv.part)}, {lv.paid ? 'Paid' : 'Unpaid'})
                              </span>
                            </div>
                          ))}
                        </td>
                        <td>
                          <span className={Number(day.cut_days) > 0 ? 'amount-neg' : undefined}>
                            {dayPayImpact(day)}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </section>

          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setSelected(null)}>
              Close
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
