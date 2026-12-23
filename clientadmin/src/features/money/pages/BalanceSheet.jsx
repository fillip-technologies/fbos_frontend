import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AccountLedger } from '@/features/finance/components/books/ChartOfAccounts.jsx'
import { money } from '@/features/finance/utils.js'
import { moneyApi } from '@/features/money/api.js'
import { balanceSheetToCsv } from '@/features/money/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'

function SectionRows({ section, currency, hasCompare, onOpenAccount }) {
  return (
    <>
      <tr>
        <td colSpan={hasCompare ? 4 : 2} style={{ fontWeight: 600, paddingTop: 14 }}>{section.label}</td>
      </tr>
      {section.rows.length === 0 ? (
        <tr>
          <td colSpan={hasCompare ? 4 : 2} className="muted small">No balances.</td>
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
            ) : (
              <span>{row.name}</span>
            )}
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

export default function BalanceSheet() {
  const { orgId } = useActiveOrg()
  const [asOf, setAsOf] = useState(todayIso())
  const [compareAsOf, setCompareAsOf] = useState('')
  const [opened, setOpened] = useState(null)

  const reportQ = useQuery(
    ['money-bs', orgId, asOf, compareAsOf],
    ({ signal }) => moneyApi.balanceSheet(orgId, { as_of: asOf, compare_as_of: compareAsOf || undefined }, { signal }),
    { enabled: Boolean(orgId && asOf), keepPrevious: true },
  )
  const report = reportQ.data
  const hasCompare = Boolean(report?.compare_as_of)

  const handleExport = () => {
    if (!report) return
    downloadText(`balance-sheet-${report.as_of}.csv`, balanceSheetToCsv(report))
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Balance sheet</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Assets, liabilities and equity as of a date, including current-year profit from the fiscal year start.
          </p>
        </div>
        <div className="row-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
          <OrgSwitcher />
          <label className="small muted" htmlFor="bs-as-of">As of</label>
          <input id="bs-as-of" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          <label className="small muted" htmlFor="bs-compare">Compare</label>
          <input id="bs-compare" type="date" value={compareAsOf} onChange={(e) => setCompareAsOf(e.target.value)} />
          <button type="button" className="btn secondary" onClick={handleExport} disabled={!report}>Export CSV</button>
          <Link className="btn secondary" to="/money/reports">All reports</Link>
        </div>
      </div>

      <ErrorBanner error={reportQ.error} onRetry={reportQ.reload} />
      {reportQ.loading && !report ? <PanelSkeleton /> : report && (
        <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
            <span className={`badge ${report.is_balanced ? 'active' : 'expired'}`}>
              {report.is_balanced ? 'Balanced' : `Difference: ${money(report.difference, report.currency)}`}
            </span>
            <span className="small muted">Fiscal year start: {report.fiscal_year_start}</span>
          </div>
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
                  <th className="num">As of {report.as_of}</th>
                  {hasCompare && <th className="num">As of {report.compare_as_of}</th>}
                  {hasCompare && <th className="num">Change</th>}
                </tr>
              </thead>
              <tbody>
                <SectionRows section={report.assets} currency={report.currency} hasCompare={hasCompare} onOpenAccount={setOpened} />
                <SectionRows section={report.liabilities} currency={report.currency} hasCompare={hasCompare} onOpenAccount={setOpened} />
                <SectionRows section={report.equity} currency={report.currency} hasCompare={hasCompare} onOpenAccount={setOpened} />
                <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border, #cbd5e1)' }}>
                  <td>Total liabilities and equity</td>
                  <td className="num mono">{money(report.total_liabilities_and_equity, report.currency)}</td>
                  {hasCompare && <td className="num mono">{report.compare_total_liabilities_and_equity != null ? money(report.compare_total_liabilities_and_equity, report.currency) : '—'}</td>}
                  {hasCompare && <td className="num mono">—</td>}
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
