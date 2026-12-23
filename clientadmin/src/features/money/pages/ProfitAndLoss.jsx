import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AccountLedger } from '@/features/finance/components/books/ChartOfAccounts.jsx'
import { money } from '@/features/finance/utils.js'
import { moneyApi } from '@/features/money/api.js'
import { COMPARE_OPTIONS, defaultFiscalYearRange, periodLabel, pnlToCsv } from '@/features/money/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

function SectionRows({ section, currency, hasCompare, onOpenAccount }) {
  if (!section) return null
  return (
    <>
      <tr>
        <td colSpan={hasCompare ? 4 : 2} style={{ fontWeight: 600, paddingTop: 14 }}>{section.label}</td>
      </tr>
      {section.rows.length === 0 ? (
        <tr>
          <td colSpan={hasCompare ? 4 : 2} className="muted small">No posted lines in this period.</td>
        </tr>
      ) : section.rows.map((row) => (
        <tr key={row.account_id || row.name}>
          <td>
            {row.account_id ? (
              <button
                type="button"
                className="link-button"
                onClick={() => onOpenAccount({ id: row.account_id, code: row.code, name: row.name, account_type: row.account_type })}
              >
                {row.code ? <span className="mono muted" style={{ marginRight: 6 }}>{row.code}</span> : null}
                {row.name}
              </button>
            ) : row.name}
          </td>
          <td className="num mono">{money(row.amount, currency)}</td>
          {hasCompare && <td className="num mono">{row.compare_amount != null ? money(row.compare_amount, currency) : '—'}</td>}
          {hasCompare && <td className="num mono">{row.change != null ? money(row.change, currency) : '—'}</td>}
        </tr>
      ))}
      <tr style={{ fontWeight: 600 }}>
        <td>Total {section.label}</td>
        <td className="num mono">{money(section.total, currency)}</td>
        {hasCompare && <td className="num mono">{section.compare_total != null ? money(section.compare_total, currency) : '—'}</td>}
        {hasCompare && <td className="num mono">{section.change != null ? money(section.change, currency) : '—'}</td>}
      </tr>
    </>
  )
}

export default function ProfitAndLoss() {
  const { orgId } = useActiveOrg()
  const initial = defaultFiscalYearRange()
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [compare, setCompare] = useState('previous_period')
  const [opened, setOpened] = useState(null)

  const reportQ = useQuery(
    ['money-pnl', orgId, from, to, compare],
    ({ signal }) => moneyApi.profitAndLoss(orgId, { from, to, compare }, { signal }),
    { enabled: Boolean(orgId && from && to), keepPrevious: true },
  )
  const report = reportQ.data
  const hasCompare = Boolean(report && report.compare !== 'none')

  const handleExport = () => {
    if (!report) return
    downloadText(`profit-and-loss-${report.from_date}-${report.to_date}.csv`, pnlToCsv(report))
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Profit and loss</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Income, expenses and net profit from posted ledger entries. Click any account to see its transactions.
          </p>
        </div>
        <div className="row-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
          <OrgSwitcher />
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          <select value={compare} onChange={(e) => setCompare(e.target.value)} aria-label="Compare">
            {COMPARE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <button type="button" className="btn secondary" onClick={handleExport} disabled={!report}>Export CSV</button>
          <Link className="btn secondary" to="/money/reports">All reports</Link>
        </div>
      </div>

      <ErrorBanner error={reportQ.error} onRetry={reportQ.reload} />
      {reportQ.loading && !report ? <PanelSkeleton /> : report && (
        <>
          {report.other_currencies?.length > 0 && (
            <div className="panel small" style={{ marginBottom: 12 }}>
              Posted lines in other currencies are excluded from {report.currency}:{' '}
              {report.other_currencies.map((oc) => `${oc.currency} (net ${money(oc.net, oc.currency)})`).join(', ')}.
            </div>
          )}
          <div className="panel table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th className="num">{periodLabel(report.from_date, report.to_date)}</th>
                  {hasCompare && <th className="num">{periodLabel(report.compare_from, report.compare_to)}</th>}
                  {hasCompare && <th className="num">Change</th>}
                </tr>
              </thead>
              <tbody>
                <SectionRows section={report.income} currency={report.currency} hasCompare={hasCompare} onOpenAccount={setOpened} />
                {report.has_cost_of_sales && report.cost_of_sales && (
                  <>
                    <SectionRows section={report.cost_of_sales} currency={report.currency} hasCompare={hasCompare} onOpenAccount={setOpened} />
                    <tr style={{ fontWeight: 700 }}>
                      <td>Gross profit</td>
                      <td className="num mono">{money(report.gross_profit, report.currency)}</td>
                      {hasCompare && <td className="num mono">{report.compare_gross_profit != null ? money(report.compare_gross_profit, report.currency) : '—'}</td>}
                      {hasCompare && <td className="num mono">{report.gross_profit_change != null ? money(report.gross_profit_change, report.currency) : '—'}</td>}
                    </tr>
                  </>
                )}
                <SectionRows section={report.expenses} currency={report.currency} hasCompare={hasCompare} onOpenAccount={setOpened} />
                <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border, #cbd5e1)' }}>
                  <td>Net profit</td>
                  <td className="num mono">{money(report.net_profit, report.currency)}</td>
                  {hasCompare && <td className="num mono">{report.compare_net_profit != null ? money(report.compare_net_profit, report.currency) : '—'}</td>}
                  {hasCompare && <td className="num mono">{report.net_profit_change != null ? money(report.net_profit_change, report.currency) : '—'}</td>}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}

      {opened && <AccountLedger orgId={orgId} account={opened} onClose={() => setOpened(null)} />}
    </div>
  )
}
