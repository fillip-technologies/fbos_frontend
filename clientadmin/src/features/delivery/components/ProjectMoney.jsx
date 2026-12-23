import { Link } from 'react-router-dom'
import { projectsApi } from '@/features/delivery/api.js'
import { costRows, figure, incomeLabel, incomeLine, problemLines, profitTone, teamSummary } from '@/features/delivery/money.js'
import { formatDay } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

function Stat({ label, value, sub, color }) {
  return (
    <div className="panel">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={{ color }}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

// A project's money over its whole life, on every project (finished and on hold too). Income, costs and profit are
// before GST; what was received and what is due include it. A part that couldn't be read says so and is never 0.
export default function ProjectMoney({ orgId, project }) {
  const { user: me } = useAuth()
  const { data: money, error, loading, refreshing, reload } = useQuery(
    ['project', orgId, project.id, 'money'],
    ({ signal }) => projectsApi.money(orgId, project.id, { signal }),
    { enabled: Boolean(orgId) }
  )
  const currency = money?.currency
  const problems = problemLines(money)

  return (
    <>
      <p className="muted small">
        What this project brings in and costs over its whole life. Income, costs and profit are before GST. Received and
        due include GST, and tax held back by the customer counts as received.
      </p>
      {error?.status === 403 ? (
        <div className="panel center-note">You don’t have access to this project’s money.</div>
      ) : (
        <ErrorBanner error={error} onRetry={reload} />
      )}
      {loading && <PanelSkeleton panels={2} />}
      {money && (
        <div className={refreshing ? 'is-refreshing' : undefined}>
          {problems.length > 0 && (
            <div className="alert warn" role="status">
              {problems.map((text) => <div key={text}>{text}</div>)}
              {money.income_source === 'not_set' && hasAccess(me, ACCESS.manageProjects) && (
                <div><Link to={`/projects/${project.id}?tab=details`}>Set the agreed price on the project</Link></div>
              )}
            </div>
          )}

          {money.main_project && (
            <p className="small">
              This is a workstream. Its income and profit are on the main project{' '}
              <Link to={`/projects/${money.main_project.id}?tab=money`}>{money.main_project.code ? `${money.main_project.code} · ` : ''}{money.main_project.name}</Link>.
              Below is what was received on this workstream and what it cost.
            </p>
          )}

          <div className="cards">
            <Stat label={incomeLabel(money)} value={figure(money.income, currency)} sub={money.gst != null ? `+ ${figure(money.gst, currency)} GST = ${figure(money.total_with_gst, currency)}` : money.income_source === 'main_project' ? 'On the main project' : undefined} />
            <Stat label="Received" value={figure(money.received, currency)} sub="With GST, tax held back counted" />
            <Stat label={money.due != null && money.due < 0 ? 'Paid ahead' : 'Still due'} value={figure(money.due != null ? Math.abs(money.due) : null, currency)} sub="With GST" />
            <Stat
              label="Profit"
              value={figure(money.profit, currency)}
              color={profitTone(money.profit)}
              sub={money.profit != null ? (money.margin_pct != null ? `${money.margin_pct}% of income` : 'Before GST') : money.income_source === 'main_project' ? 'Shown on the main project' : 'Not shown until every part is known'}
            />
          </div>
          <p className="muted small">{incomeLine(money)}</p>
          {money.notes.map((text) => <p key={text} className="muted small">{text}</p>)}
          {money.other_currencies.length > 0 && (
            <p className="muted small">Amounts in {money.other_currencies.join(', ')} are not added to {currency} figures.</p>
          )}

          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr><th>Costs (before GST)</th><th style={{ textAlign: 'right' }}>Amount</th></tr>
              </thead>
              <tbody>
                {costRows(money).map((row) => (
                  <tr key={row.key} style={{ cursor: 'default' }}>
                    <td>{row.label}</td>
                    <td style={{ textAlign: 'right' }}>{figure(row.value, currency)}</td>
                  </tr>
                ))}
                <tr style={{ cursor: 'default' }}>
                  <td style={{ fontWeight: 600 }}>All costs</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{figure(money.costs.total, currency)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="panel">
            <h2 style={{ fontSize: 17, marginTop: 0 }}>Team cost</h2>
            <p className="muted small" style={{ marginTop: 0 }}>
              {teamSummary(money.team)} Worked out from each person’s pay records and share of time, unless an amount was
              given on their line.
            </p>
            {money.team.people == null ? (
              <p className="small">{money.team.people_count > 0 && `Each person’s cost is only shown to people who may see pay.`}</p>
            ) : money.team.people.length > 0 && (
              <table>
                <thead>
                  <tr><th>Person</th><th>From</th><th>To</th><th>Share</th><th style={{ textAlign: 'right' }}>Cost</th></tr>
                </thead>
                <tbody>
                  {money.team.people.map((line, i) => (
                    <tr key={`${line.worker_id}-${line.from_date}-${i}`} style={{ cursor: 'default' }}>
                      <td>{line.name || 'Employee'}{line.code && <span className="muted"> · {line.code}</span>}</td>
                      <td>{formatDay(line.from_date)}</td>
                      <td>{line.to_date ? formatDay(line.to_date) : 'Still on it'}</td>
                      <td>{line.share_pct}%</td>
                      <td style={{ textAlign: 'right' }}>
                        {figure(line.cost, currency)}
                        {line.amount_given && <div className="muted small">Amount given</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <p className="muted small">
            {hasAccess(me, ACCESS.payments) && <><Link to="/payments">Payments</Link> · </>}
            {hasAccess(me, ACCESS.expenses) && <><Link to="/expenses">Expenses</Link> · </>}
            {hasAccess(me, ACCESS.dataImport) && <Link to="/data-import">Import old payments, costs and team</Link>}
          </p>
        </div>
      )}
    </>
  )
}
