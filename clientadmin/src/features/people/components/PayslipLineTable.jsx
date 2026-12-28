import { formatCurrency } from '../utils.js'

// Shared earnings & deductions line table used on both the HR employee payslip page
// (PayrollWorkerDetail) and the employee self-service payslip view (MyPayslips).
export default function PayslipLineTable({ breakdown, currency = 'INR' }) {
  if (!breakdown) return null
  const { earningLines, grossEarned, deductionLines, totalDeductions, netPayable } = breakdown

  return (
    <table className="pr-line-table">
      <tbody>
        <tr className="pr-line-section">
          <td colSpan={2}>Earnings</td>
        </tr>
        {earningLines.map((line) => (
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
          <td className="right mono">{formatCurrency(grossEarned, currency)}</td>
        </tr>
        <tr className="pr-line-section">
          <td colSpan={2}>Deductions</td>
        </tr>
        {deductionLines.length === 0 ? (
          <tr>
            <td className="muted">None</td>
            <td className="right mono">{formatCurrency(0, currency)}</td>
          </tr>
        ) : (
          deductionLines.map((line) => (
            <tr key={line.key}>
              <td>{line.label}</td>
              <td className="right mono amount-neg">-{formatCurrency(line.amount, currency)}</td>
            </tr>
          ))
        )}
        <tr className="is-subtotal">
          <td>Total deductions</td>
          <td className={`right mono${Number(totalDeductions) > 0 ? ' amount-neg' : ''}`}>
            {Number(totalDeductions) > 0 && '-'}{formatCurrency(totalDeductions, currency)}
          </td>
        </tr>
        <tr className="is-net">
          <td>Net pay</td>
          <td className="right mono">{formatCurrency(netPayable, currency)}</td>
        </tr>
      </tbody>
    </table>
  )
}
