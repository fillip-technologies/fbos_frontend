import { useState } from 'react'
import { Link } from 'react-router-dom'
import { money } from '@/features/finance/utils.js'
import { moneyApi } from '@/features/money/api.js'
import { COMPARE_OPTIONS, cashFlowToCsv, defaultFiscalYearRange, periodLabel } from '@/features/money/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

export default function CashFlow() {
  const { orgId } = useActiveOrg()
  const initial = defaultFiscalYearRange()
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [compare, setCompare] = useState('previous_period')
  const query = useQuery(['money-cash-flow', orgId, from, to, compare],
    ({ signal }) => moneyApi.cashFlow(orgId, { from, to, compare }, { signal }),
    { enabled: Boolean(orgId && from && to), keepPrevious: true })
  const report = query.data
  const hasCompare = Boolean(report && report.compare !== 'none')
  const value = (amount) => (amount == null ? '—' : money(amount, report.currency))

  const line = (label, current, previous, style) => (
    <tr key={label} style={style}>
      <td>{label}</td>
      <td className="num mono">{value(current)}</td>
      {hasCompare && <td className="num mono">{value(previous)}</td>}
    </tr>
  )

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Cash flow</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Where the money in the bank, cash and gateway accounts came from and went.
          </p>
        </div>
        <div className="row-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
          <OrgSwitcher />
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          <select value={compare} onChange={(e) => setCompare(e.target.value)} aria-label="Compare">
            {COMPARE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button type="button" className="btn secondary" disabled={!report}
            onClick={() => downloadText(`cash-flow-${report.from_date}-${report.to_date}.csv`, cashFlowToCsv(report))}>Export CSV</button>
          <Link className="btn secondary" to="/money/reports">All reports</Link>
        </div>
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />
      {query.loading && !report ? <PanelSkeleton /> : report && (
        <div className="panel table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Activity</th>
                <th className="num">{periodLabel(report.from_date, report.to_date)}</th>
                {hasCompare && <th className="num">{periodLabel(report.compare_from, report.compare_to)}</th>}
              </tr>
            </thead>
            <tbody>
              {line('Cash at the start', report.opening_cash, report.compare_opening_cash, { fontWeight: 600 })}
              {[report.operating, report.investing, report.financing].flatMap((section) => [
                <tr key={section.key}>
                  <td colSpan={hasCompare ? 3 : 2} style={{ fontWeight: 600, paddingTop: 14 }}>{section.label}</td>
                </tr>,
                ...section.rows.map((row) => line(row.name, row.amount, row.compare_amount)),
                line(`Total ${section.label.toLowerCase()}`, section.total, section.compare_total, { fontWeight: 600 }),
              ])}
              {line('Change in cash', report.net_change, report.compare_net_change, { fontWeight: 700 })}
              {line('Cash at the end', report.closing_cash, report.compare_closing_cash, { fontWeight: 700 })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
