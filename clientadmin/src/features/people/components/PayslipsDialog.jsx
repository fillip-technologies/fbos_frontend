import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { getPayrollRunDetail, getWorkers } from '../api.js'
import { formatCurrency, toList } from '../utils.js'

// The payslips of one pay run (People has no payslip of one's own to show an employee yet).
export default function PayslipsDialog({ run, title, onClose }) {
  const detail = useQuery(['payroll-run', run.organization_id, run.id], () => getPayrollRunDetail(run.id))
  const workers = useQuery(['workers', run.organization_id, 'names'], () => getWorkers({ limit: 100 }))
  const names = Object.fromEntries(toList(workers.data).map((w) => [w.id, `${w.first_name} ${w.last_name}`.trim()]))
  const payslips = detail.data?.payslips ?? []

  return (
    <Dialog title={title} onClose={onClose} wide>
      <ErrorBanner error={detail.error} onRetry={detail.reload} />
      {detail.loading ? <TableSkeleton /> : (
        <div style={{ overflowX: 'auto' }}>
          <table className="table-plain payslips">
            <thead><tr><th>Employee</th><th>Paid days</th><th>Basic</th><th>Allowances</th><th>Reimbursement</th><th>Gross</th><th>Deductions</th><th>Net</th></tr></thead>
            <tbody>
              {payslips.length === 0 && <tr><td colSpan={8} className="center-note">No payslips in this run.</td></tr>}
              {payslips.map((p) => {
                // Overtime, bonus and post allowance count as allowances here, so the row adds up.
                const allowances = ['allowances_earned', 'overtime_pay', 'bonus_pay', 'post_allowance_pay']
                  .reduce((sum, field) => sum + Number(p[field] || 0), 0)
                return (
                  <tr key={p.id}>
                    <td>{names[p.worker_id] || <span className="mono muted">{p.worker_id.slice(0, 8)}</span>}</td>
                    <td>{Number(p.payable_days)}</td>
                    <td>{formatCurrency(p.basic_earned, p.currency)}</td>
                    <td>{formatCurrency(allowances, p.currency)}</td>
                    <td>{formatCurrency(p.reimbursements_pay, p.currency)}</td>
                    <td>{formatCurrency(p.gross_earned, p.currency)}</td>
                    <td>{formatCurrency(p.total_deductions, p.currency)}</td>
                    <td><strong>{formatCurrency(p.net_payable, p.currency)}</strong></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  )
}
