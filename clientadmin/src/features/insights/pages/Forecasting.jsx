import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { forecastingApi } from '@/features/insights/forecastingApi.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const OPERATORS = [
  ['gt', '> Greater than'],
  ['gte', '>= At least'],
  ['lt', '< Less than'],
  ['lte', '<= At most'],
  ['eq', '= Equals'],
  ['pct_drop_gt', '% drop >'],
]

const fmtNum = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }))

export default function Forecasting() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManageAlerts = hasAccess(user, ACCESS.manageAlerts)
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'alerts' ? 'alerts' : 'forecasts'

  const [lookbackMonths, setLookbackMonths] = useState(6)
  const [horizonMonths, setHorizonMonths] = useState(3)
  const [metricInput, setMetricInput] = useState('revenue_invoiced')
  const [activeMetric, setActiveMetric] = useState('revenue_invoiced')
  const [addingRule, setAddingRule] = useState(false)
  const [notice, setNotice] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)

  const revCash = useQuery(
    ['forecast-rev-cash', orgId, lookbackMonths, horizonMonths],
    (o) => forecastingApi.revenueCash(orgId, { lookback_months: lookbackMonths, horizon_months: horizonMonths }, o),
    { enabled: Boolean(orgId && tab === 'forecasts') },
  )
  const metricForecast = useQuery(
    ['forecast-metric', orgId, activeMetric],
    (o) => forecastingApi.metric(orgId, activeMetric, { granularity: 'month', lookback_periods: 6, horizon_periods: 3 }, o),
    { enabled: Boolean(orgId && activeMetric && tab === 'forecasts') },
  )
  const rules = useQuery(['alert-rules', orgId], (o) => forecastingApi.rules(orgId, {}, o), { enabled: Boolean(orgId && tab === 'alerts') })
  const events = useQuery(['alert-events', orgId], (o) => forecastingApi.events(orgId, {}, o), { enabled: Boolean(orgId && tab === 'alerts') })

  const refreshAlerts = () => {
    invalidate(['alert-rules', orgId])
    invalidate(['alert-events', orgId])
  }

  async function act(id, fn) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      refreshAlerts()
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  const rc = revCash.data
  const rcRows = rc ? [...rc.historical, ...rc.forecast] : []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Forecasting & metric alerts</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Deterministic linear-trend projections from historical snapshots, plus metric threshold alert rules.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManageAlerts && tab === 'alerts' && (
            <>
              <button
                type="button"
                className="btn secondary"
                disabled={busyId === 'evaluate'}
                onClick={() => act('evaluate', async () => {
                  const res = await forecastingApi.evaluateRules(orgId, {})
                  setNotice(`Checked ${res.rules_checked} rule(s); ${res.triggered_count} event(s) triggered.`)
                })}
              >
                Evaluate rules now
              </button>
              <button type="button" className="btn" onClick={() => setAddingRule(true)}>+ New alert rule</button>
            </>
          )}
        </div>
      </div>

      {notice && <div className="alert success">{notice}</div>}
      <div className="version-tabs" role="tablist" style={{ marginBottom: 16 }}>
        <button type="button" role="tab" aria-selected={tab === 'forecasts'} className={`version-tab${tab === 'forecasts' ? ' active' : ''}`} onClick={() => setParams({}, { replace: true })}>Forecasts</button>
        <button type="button" role="tab" aria-selected={tab === 'alerts'} className={`version-tab${tab === 'alerts' ? ' active' : ''}`} onClick={() => setParams({ tab: 'alerts' }, { replace: true })}>Alert rules & events</button>
      </div>

      <ErrorBanner error={error || revCash.error || metricForecast.error || rules.error || events.error} />

      {tab === 'forecasts' ? (
        <>
          <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <label className="small">
              Lookback months{' '}
              <input type="number" min="2" max="24" value={lookbackMonths} onChange={(e) => setLookbackMonths(Number(e.target.value) || 6)} style={{ width: 70 }} />
            </label>
            <label className="small">
              Horizon months{' '}
              <input type="number" min="1" max="12" value={horizonMonths} onChange={(e) => setHorizonMonths(Number(e.target.value) || 3)} style={{ width: 70 }} />
            </label>
          </div>

          {rc && (
            <div className="stat-row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
              <Stat label="Projected revenue" value={fmtNum(rc.projected_revenue_total)} />
              <Stat label="Projected cash inflow" value={fmtNum(rc.projected_cash_inflow_total)} />
              {rc.includes_outflows && <Stat label="Projected net cash" value={fmtNum(rc.projected_net_cash_total)} />}
            </div>
          )}

          <div className="panel" style={{ padding: 0, overflowX: 'auto', marginBottom: 20 }}>
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Kind</th>
                  <th>Revenue</th>
                  <th>Cash inflow</th>
                  {rc?.includes_outflows && <th>Cash outflow</th>}
                  {rc?.includes_outflows && <th>Net cash</th>}
                </tr>
              </thead>
              <tbody>
                {revCash.loading ? <TableSkeleton cols={rc?.includes_outflows ? 6 : 4} rows={4} /> : rcRows.length === 0 ? (
                  <tr><td colSpan={4} className="center-note">No revenue or cash snapshot history recorded yet.</td></tr>
                ) : rcRows.map((p) => (
                  <tr key={p.month}>
                    <td className="mono">{p.month}</td>
                    <td><StatusBadge status={p.is_forecast ? 'proposed' : 'done'} label={p.is_forecast ? 'Forecast' : 'Actual'} /></td>
                    <td>{fmtNum(p.revenue)}</td>
                    <td>{fmtNum(p.cash_inflow)}</td>
                    {rc?.includes_outflows && <td>{fmtNum(p.cash_outflow)}</td>}
                    {rc?.includes_outflows && <td>{fmtNum(p.net_cash)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Metric trend & confidence band</h2>
              <form
                style={{ display: 'flex', gap: 8 }}
                onSubmit={(e) => { e.preventDefault(); setActiveMetric(metricInput.trim()) }}
              >
                <input value={metricInput} onChange={(e) => setMetricInput(e.target.value)} placeholder="Metric code" aria-label="Metric code" />
                <button className="btn secondary small-btn">Forecast</button>
              </form>
            </div>
            {metricForecast.data && (
              <>
                <p className="small muted" style={{ marginTop: 0 }}>
                  Trend: <strong>{metricForecast.data.summary.trend}</strong> · Slope/period: {fmtNum(metricForecast.data.summary.slope_per_period)} · Moving avg: {fmtNum(metricForecast.data.summary.moving_average_baseline)}
                </p>
                <table>
                  <thead><tr><th>Period</th><th>Predicted</th><th>Lower</th><th>Upper</th></tr></thead>
                  <tbody>
                    {metricForecast.data.forecast.map((fp) => (
                      <tr key={fp.period}>
                        <td className="mono">{fp.period}</td>
                        <td>{fmtNum(fp.predicted)}</td>
                        <td className="muted">{fmtNum(fp.lower)}</td>
                        <td className="muted">{fmtNum(fp.upper)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <h2 style={{ fontSize: 16, marginTop: 0 }}>Alert rules</h2>
          <div className="panel" style={{ padding: 0, overflowX: 'auto', marginBottom: 20 }}>
            <table>
              <thead><tr><th>Metric</th><th>Condition</th><th>Severity</th><th>Enabled</th><th /></tr></thead>
              <tbody>
                {rules.loading ? <TableSkeleton cols={5} rows={3} /> : (rules.data?.data ?? []).length === 0 ? (
                  <tr><td colSpan={5} className="center-note">No alert rules configured.</td></tr>
                ) : rules.data.data.map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.metric_code}</td>
                    <td className="small">{r.condition.operator} {r.condition.threshold} (lookback {r.condition.lookback_days}d)</td>
                    <td><StatusBadge status={r.severity === 'critical' ? 'failed' : r.severity === 'warning' ? 'escalated' : 'active'} label={r.severity} /></td>
                    <td>{r.enabled ? 'On' : 'Paused'}</td>
                    <td>
                      {canManageAlerts && (
                        <div className="row-actions">
                          <button type="button" className="btn secondary small-btn" disabled={busyId === r.id} onClick={() => act(r.id, () => forecastingApi.updateRule(orgId, r.id, { enabled: !r.enabled }))}>
                            {r.enabled ? 'Pause' : 'Enable'}
                          </button>
                          <button type="button" className="btn secondary small-btn" disabled={busyId === r.id} onClick={() => act(r.id, () => forecastingApi.deleteRule(orgId, r.id))}>Delete</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 style={{ fontSize: 16 }}>Triggered alert events</h2>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Day</th><th>Metric</th><th>Observed / Threshold</th><th>Message</th><th>Status</th><th /></tr></thead>
              <tbody>
                {events.loading ? <TableSkeleton cols={6} rows={3} /> : (events.data?.data ?? []).length === 0 ? (
                  <tr><td colSpan={6} className="center-note">No alert events triggered.</td></tr>
                ) : events.data.data.map((ev) => (
                  <tr key={ev.id}>
                    <td className="small">{formatDate(ev.evaluated_day)}</td>
                    <td className="mono small">{ev.metric_code}</td>
                    <td className="mono small">{fmtNum(ev.observed_value)} ({ev.operator} {fmtNum(ev.threshold_value)})</td>
                    <td className="small">{ev.message}</td>
                    <td><StatusBadge status={ev.status === 'resolved' ? 'done' : ev.status === 'acknowledged' ? 'active' : 'failed'} label={ev.status} /></td>
                    <td>
                      {canManageAlerts && (
                        <div className="row-actions">
                          {ev.status === 'open' && <button type="button" className="btn secondary small-btn" disabled={busyId === ev.id} onClick={() => act(ev.id, () => forecastingApi.acknowledgeEvent(orgId, ev.id))}>Acknowledge</button>}
                          {ev.status !== 'resolved' && <button type="button" className="btn small-btn" disabled={busyId === ev.id} onClick={() => act(ev.id, () => forecastingApi.resolveEvent(orgId, ev.id))}>Resolve</button>}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {addingRule && <CreateRuleDialog orgId={orgId} onClose={() => setAddingRule(false)} onSaved={() => { setAddingRule(false); refreshAlerts() }} />}
    </div>
  )
}

function Stat({ label, value }) {
  return <div className="panel" style={{ minWidth: 140 }}><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>
}

function CreateRuleDialog({ orgId, onClose, onSaved }) {
  const [metricCode, setMetricCode] = useState('revenue_invoiced')
  const [operator, setOperator] = useState('lt')
  const [threshold, setThreshold] = useState('0')
  const [severity, setSeverity] = useState('warning')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await forecastingApi.createRule(orgId, {
        metric_code: metricCode.trim(),
        severity,
        condition: { operator, threshold: Number(threshold), lookback_days: 7, dimension_key: 'global' },
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New alert rule" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="ar-m">Metric code</label><input id="ar-m" required value={metricCode} onChange={(e) => setMetricCode(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="ar-op">Condition</label>
          <select id="ar-op" value={operator} onChange={(e) => setOperator(e.target.value)}>
            {OPERATORS.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="ar-th">Threshold</label><input id="ar-th" type="number" step="0.01" required value={threshold} onChange={(e) => setThreshold(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="ar-sv">Severity</label>
          <select id="ar-sv" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
          </select>
        </div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create rule'}</button></div>
      </form>
    </Dialog>
  )
}
