import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { getMySalaryStructure } from '../api.js'
import useMyWorker from '../useMyWorker.js'
import { formatCurrency, formatDate } from '../utils.js'

const MONTHS_IN_YEAR = 12

export default function MySalary() {
  const { user } = useAuth()
  const { worker, missing, error: workerError } = useMyWorker()
  const query = useQuery(
    ['my-salary-structure', user?.organization?.id, user?.id],
    ({ signal }) => getMySalaryStructure({ signal }),
    { enabled: Boolean(worker) },
  )
  const salary = query.data ?? null

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My Salary Structure</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Your active compensation package and monthly breakdown.
          </p>
        </div>
        <div className="row-actions" style={{ margin: 0 }}>
          <Link className="btn secondary small-btn" to="/people/my-payslips">My payslips</Link>
          <Link className="btn secondary small-btn" to="/people/payroll?claim=1">Reimbursement claim</Link>
        </div>
      </div>

      {missing && (
        <div className="alert">Your login has no employee record yet, so no salary structure is linked to your account.</div>
      )}
      <ErrorBanner error={workerError || query.error} onRetry={query.reload} />

      {!missing && (
        query.loading ? (
          <PanelSkeleton />
        ) : !salary ? (
          <div className="panel center-note">No salary structure has been set yet.</div>
        ) : (
          <>
            <div className="kpi-grid" style={{ marginBottom: 16 }}>
              <div className="panel"><div className="stat-label">Annual package (CTC)</div><div className="stat-value">{formatCurrency(salary.annual_ctc, salary.currency)}</div></div>
              <div className="panel"><div className="stat-label">Gross per month</div><div className="stat-value">{formatCurrency(salary.gross_monthly, salary.currency)}</div></div>
              <div className="panel"><div className="stat-label">Effective from</div><div className="stat-value">{formatDate(salary.effective_from)}</div></div>
            </div>
            <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="table-plain">
                <thead>
                  <tr>
                    <th>Component</th>
                    <th className="right">Monthly</th>
                    <th className="right">Annual</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Basic salary', salary.basic_salary],
                    ['HRA', salary.hra],
                    ['Special allowance', salary.special_allowance],
                  ].map(([label, val]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td className="right">{formatCurrency(val, salary.currency)}</td>
                      <td className="right">{formatCurrency(Number(val || 0) * MONTHS_IN_YEAR, salary.currency)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td><strong>Gross earnings</strong></td>
                    <td className="right"><strong>{formatCurrency(salary.gross_monthly, salary.currency)}</strong></td>
                    <td className="right"><strong>{formatCurrency(Number(salary.gross_monthly || 0) * MONTHS_IN_YEAR, salary.currency)}</strong></td>
                  </tr>
                  {[
                    ['Provident fund (PF)', salary.pf_deduction],
                    ['Professional tax', salary.pt_deduction],
                    ['Income tax (TDS)', salary.tds_tax],
                  ].map(([label, val]) => (
                    <tr key={label}>
                      <td className="muted">{label}</td>
                      <td className="right amount-neg">-{formatCurrency(val, salary.currency)}</td>
                      <td className="right amount-neg">-{formatCurrency(Number(val || 0) * MONTHS_IN_YEAR, salary.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      )}
    </div>
  )
}
