import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { getMyPayslips } from '../api.js'
import useMyWorker from '../useMyWorker.js'
import { formatCurrency, statusLabel } from '../utils.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export default function MyPayslips() {
  const { user } = useAuth()
  const { worker, missing, error: workerError } = useMyWorker()
  const query = useQuery(
    ['my-payslips', user?.organization?.id, user?.id],
    () => getMyPayslips(),
    { enabled: Boolean(worker) },
  )
  const payslips = Array.isArray(query.data) ? query.data : []
  const pagedPayslips = usePageSlice(payslips)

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
          <TableSkeleton />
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
                </tr>
              </thead>
              <tbody>
                {payslips.length === 0 ? (
                  <tr><td colSpan={9} className="center-note">No payslips issued yet.</td></tr>
                ) : (
                  pagedPayslips.rows.map((p) => {
                    const allowances = ['allowances_earned', 'overtime_pay', 'bonus_pay', 'post_allowance_pay']
                      .reduce((sum, field) => sum + Number(p[field] || 0), 0)
                    return (
                      <tr key={p.id}>
                        <td><strong>{MONTHS[p.month - 1] || p.month} {p.year}</strong></td>
                        <td>{Number(p.payable_days)}</td>
                        <td>{formatCurrency(p.basic_earned, p.currency)}</td>
                        <td>{formatCurrency(allowances, p.currency)}</td>
                        <td>{formatCurrency(p.reimbursements_pay, p.currency)}</td>
                        <td>{formatCurrency(p.gross_earned, p.currency)}</td>
                        <td className="amount-neg">-{formatCurrency(p.total_deductions, p.currency)}</td>
                        <td><strong>{formatCurrency(p.net_payable, p.currency)}</strong></td>
                        <td><StatusBadge status={p.status} label={statusLabel(p.status)} /></td>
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
    </div>
  )
}
