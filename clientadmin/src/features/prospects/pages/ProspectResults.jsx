import { useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import { MAX_RESULT_DAYS, RESULT_COLUMNS, defaultPeriod, groupResults, moneyWords, periodDays, periodProblem, resultTotals, runCountry, sourceLabel } from '@/features/prospects/company.js'
import { count, prospectErrorMessage } from '@/features/prospects/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

export default function ProspectResults() {
  const { orgId } = useActiveOrg()
  // `form` is what is typed; `period` is what was asked for. Nothing is sent until the dates are fine.
  const [form, setForm] = useState(defaultPeriod)
  const [period, setPeriod] = useState(defaultPeriod)
  const problem = periodProblem(form)
  const days = periodDays(form)

  const { data, error, loading, fetching, reload } = useQuery(
    ['prospect-results', orgId, period.from, period.to],
    ({ signal }) => prospectsApi.results(orgId, period.from, period.to, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = data?.rows ?? []
  const groups = groupResults(rows)
  const totals = resultTotals(rows)

  function apply(e) {
    e.preventDefault()
    if (!problem) setPeriod({ ...form })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Results</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            What each source brought in, country by country, and what became of it.
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn secondary" to="/prospects/runs">Runs</Link>
          <Link className="btn secondary" to="/prospects">← Back to prospects</Link>
        </div>
      </div>

      <form className="toolbar" onSubmit={apply} aria-label="Period">
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="rs-from">From</label>
          <input id="rs-from" type="date" value={form.from} aria-invalid={Boolean(problem)} onChange={(e) => setForm((f) => ({ ...f, from: e.target.value }))} />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="rs-to">To</label>
          <input id="rs-to" type="date" value={form.to} aria-invalid={Boolean(problem)} onChange={(e) => setForm((f) => ({ ...f, to: e.target.value }))} />
        </div>
        <button className="btn" type="submit" disabled={Boolean(problem) || fetching} style={{ alignSelf: 'end' }}>Show</button>
        <span className={problem ? 'field-error' : 'muted small'} role={problem ? 'alert' : undefined} style={{ alignSelf: 'end' }}>
          {problem || `${count(days)} days. The most you can ask for is ${MAX_RESULT_DAYS} days. Dates are Indian dates.`}
        </span>
      </form>

      <ErrorBanner error={error} onRetry={reload} message={prospectErrorMessage(error)} />
      <p className="muted small" style={{ margin: '0 0 12px' }}>
        “Shortlisted” counts the prospects that are shortlisted now or were added as a lead. “Found” is the prospects made in this period. Costs are what a manager typed for each source, per month, not what this period cost.
      </p>

      {loading ? (
        <div className="panel"><PanelSkeleton lines={4} /></div>
      ) : rows.length === 0 && !error ? (
        <div className="panel center-note">Nothing was found in these dates. Try a longer period.</div>
      ) : (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }} aria-busy={fetching}>
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Country</th>
                {RESULT_COLUMNS.map(([key, label]) => <th key={key} className="num">{label}</th>)}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.source}>
                <tr className="group-row">
                  <td colSpan={2} style={{ fontWeight: 600 }}>
                    {sourceLabel(g.source)}
                    <span className="muted small" style={{ display: 'block', fontWeight: 400 }}>
                      {g.monthlyCost ? `${moneyWords(g.monthlyCost.amount, g.monthlyCost.currency)} a month` : 'No monthly cost typed'}
                    </span>
                  </td>
                  {RESULT_COLUMNS.map(([key]) => <td key={key} className="num" style={{ fontWeight: 600 }}>{count(g.totals[key])}</td>)}
                </tr>
                {g.rows.map((r) => (
                  <tr key={`${r.source}-${r.country || 'unknown'}`}>
                    <td />
                    <td>{runCountry(r.country)}</td>
                    {RESULT_COLUMNS.map(([key]) => <td key={key} className="num">{count(r[key])}</td>)}
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr>
                <td colSpan={2} style={{ fontWeight: 600 }}>All sources</td>
                {RESULT_COLUMNS.map(([key]) => <td key={key} className="num" style={{ fontWeight: 600 }}>{count(totals[key])}</td>)}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}
