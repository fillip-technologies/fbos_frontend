import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { directChildUnits } from '@/features/delivery/departmentDashboard.js'
import { Card } from '@/features/delivery/components/DashboardParts.jsx'
import { budgetsApi, capacityApi, kpisApi, planningApi, scorecardApi } from '@/features/management/api.js'
import { RagBadge } from '@/features/management/components.jsx'
import { orderPeriodsCoveringFirst, ownUnitResults, summarizeKpiResults, summarizeUnitBudgets } from '@/features/management/departmentKpis.js'
import { kpiValue, RESULT_STATUS } from '@/features/management/kpis.js'
import { byStart, covering, hours, money, percent, RAG_LABELS } from '@/features/management/utils.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import { Row, Section } from '@/shared/components/DashboardGrid.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

function ResultStatus({ status }) {
  return RAG_LABELS[status] ? (
    <RagBadge rag={status} />
  ) : (
    <StatusBadge status="none" label={RESULT_STATUS[status] || String(status || '').replaceAll('_', ' ')} />
  )
}

function ResultsTable({ rows, emptyText }) {
  const sorted = [...(rows ?? [])].sort((a, b) => (a.kpi?.name || '').localeCompare(b.kpi?.name || ''))
  if (!sorted.length) return <p className="chart-empty">{emptyText}</p>
  return (
    <div className="td-scroll">
      <table className="td-table">
        <thead>
          <tr>
            <th>KPI</th>
            <th>Actual</th>
            <th>Target</th>
            <th>Achieved</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id}>
              <td>
                <strong>{r.kpi?.name}</strong>
                <small className="mono">{r.kpi?.code}</small>
              </td>
              <td>{kpiValue(r.actual_value, r.kpi?.unit)}</td>
              <td>{kpiValue(r.target_value, r.kpi?.unit)}</td>
              <td>{percent(r.achievement_pct)}</td>
              <td><ResultStatus status={r.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ChildUnitKpiRow({ orgId, periodId, unit, onSelectUnit }) {
  const [open, setOpen] = useState(false)
  const query = useQuery(
    ['kpi-results', orgId, periodId, 'unit', unit.id],
    ({ signal }) => kpisApi.results(orgId, { period_id: periodId, unit_id: unit.id }, { signal }).then((rows) => ownUnitResults(rows, unit.id)),
    { enabled: Boolean(orgId && periodId && unit.id) },
  )
  const summary = useMemo(() => (query.data ? summarizeKpiResults(query.data) : null), [query.data])

  return (
    <>
      <tr>
        <td>
          <button type="button" className="td-unit-link" onClick={() => onSelectUnit(unit.id)}>
            {unit.name}
          </button>
        </td>
        {query.error && !query.data ? (
          <td colSpan={6} className="muted small">Not available just now.</td>
        ) : query.loading && !query.data ? (
          <td colSpan={6} className="muted small">Loading…</td>
        ) : (
          <>
            <td>{summary.total}</td>
            <td>
              {summary.avgPct === null ? (
                <span className="muted">—</span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <strong>{percent(summary.avgPct)}</strong>
                  <RagBadge rag={summary.rag} />
                </span>
              )}
            </td>
            <td>{summary.green}</td>
            <td>{summary.amber}</td>
            <td>{summary.red}</td>
            <td>
              {summary.total > 0 && (
                <button type="button" className="td-head-link" onClick={() => setOpen((v) => !v)}>
                  {open ? 'Hide' : 'Results'}
                </button>
              )}
            </td>
          </>
        )}
      </tr>
      {open && query.data && (
        <tr>
          <td colSpan={7} style={{ padding: '8px 12px', background: 'var(--td-sunken)' }}>
            <ResultsTable rows={query.data} emptyText="No KPI targets for this unit in this period." />
          </td>
        </tr>
      )}
    </>
  )
}

function PersonKpiRow({ orgId, periodId, person }) {
  const [open, setOpen] = useState(false)
  const query = useQuery(
    ['kpi-results', orgId, periodId, 'person', person.id],
    ({ signal }) => kpisApi.results(orgId, { period_id: periodId, user_id: person.id }, { signal }),
    { enabled: Boolean(orgId && periodId && person.id && open) },
  )
  const summary = useMemo(() => (query.data ? summarizeKpiResults(query.data) : null), [query.data])

  return (
    <>
      <tr>
        <td><strong>{person.name || person.email || 'Member'}</strong></td>
        <td>
          {summary ? (
            summary.avgPct === null ? (
              <span className="muted">{summary.total ? `${summary.total} KPIs` : 'No targets'}</span>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <strong>{percent(summary.avgPct)}</strong>
                <RagBadge rag={summary.rag} />
                <small className="muted">({summary.total})</small>
              </span>
            )
          ) : (
            <span className="muted small">Click to load</span>
          )}
        </td>
        <td style={{ textAlign: 'right' }}>
          <button type="button" className="td-head-link" onClick={() => setOpen((v) => !v)}>
            {open ? 'Hide' : 'View KPIs'}
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={3} style={{ padding: '8px 12px', background: 'var(--td-sunken)' }}>
            {query.error && !query.data ? (
              <p className="muted small" style={{ margin: 0 }}>Not available just now.</p>
            ) : query.loading && !query.data ? (
              <p className="muted small" style={{ margin: 0 }}>Loading KPIs…</p>
            ) : (
              <ResultsTable
                rows={query.data}
                emptyText="No KPI targets set for this person in this period."
              />
            )}
          </td>
        </tr>
      )}
    </>
  )
}

export default function DepartmentKpis({
  orgId,
  units,
  unitId,
  unitName,
  unitIdSet,
  membersQuery,
  range,
  onSelectUnit,
}) {
  const { user: me } = useAuth()
  const [yearId, setYearId] = useState('')
  const [periodId, setPeriodId] = useState('')

  const years = useLookup(
    ['mgmt-years', orgId],
    ({ signal }) => planningApi.fiscalYears(orgId, { signal }).then(byStart),
    { enabled: Boolean(orgId) },
  )
  const periods = useLookup(
    ['mgmt-periods', orgId, yearId],
    ({ signal }) => planningApi.periods(orgId, yearId, { signal }).then(byStart),
    { enabled: Boolean(orgId && yearId) },
  )

  const orderedPeriods = useMemo(
    () => orderPeriodsCoveringFirst(periods.data ?? [], todayIso()),
    [periods.data],
  )

  useEffect(() => {
    if (!yearId && years.data?.length) setYearId(covering(years.data, todayIso()).id)
  }, [years.data, yearId])

  useEffect(() => {
    if (!orderedPeriods.length) return
    if (!orderedPeriods.some((p) => p.id === periodId)) setPeriodId(orderedPeriods[0].id)
  }, [orderedPeriods, periodId])

  const selectedPeriod = orderedPeriods.find((p) => p.id === periodId) ?? null
  const utilWindow = selectedPeriod
    ? { from: selectedPeriod.start_date, to: selectedPeriod.end_date }
    : { from: range.from, to: range.to }

  const deptResults = useQuery(
    ['kpi-results', orgId, periodId, 'unit', unitId],
    ({ signal }) => kpisApi.results(orgId, { period_id: periodId, unit_id: unitId }, { signal }).then((rows) => ownUnitResults(rows, unitId)),
    { enabled: Boolean(orgId && periodId && unitId) },
  )
  const scorecard = useQuery(
    ['mgmt-scorecard', orgId, periodId, unitId],
    ({ signal }) => scorecardApi.scorecard(orgId, periodId, { signal, unitId }),
    { enabled: Boolean(orgId && periodId && unitId) },
  )

  const canBudgets = hasAccess(me, ACCESS.budgets)
  const budgets = useQuery(
    ['mgmt-budgets-summary', orgId, yearId],
    ({ signal }) => budgetsApi.summary(orgId, { fiscalYearId: yearId || undefined }, { signal }),
    { enabled: Boolean(orgId && canBudgets) },
  )

  const canCapacity = hasAccess(me, ACCESS.capacity)
  const utilization = useQuery(
    ['team-utilization', orgId, unitId, utilWindow.from, utilWindow.to],
    ({ signal }) => capacityApi.utilization(orgId, { unit_id: unitId, from: utilWindow.from, to: utilWindow.to }, { signal }),
    { enabled: Boolean(orgId && unitId && canCapacity && utilWindow.from && utilWindow.to) },
  )

  const childUnits = useMemo(() => directChildUnits(units, unitId), [units, unitId])
  const deptSummary = useMemo(() => (deptResults.data ? summarizeKpiResults(deptResults.data) : null), [deptResults.data])
  const unitBudgets = useMemo(
    () => (budgets.data ? summarizeUnitBudgets(budgets.data, unitIdSet) : null),
    [budgets.data, unitIdSet],
  )
  const goals = scorecard.data?.goals ?? []
  const members = useMemo(
    () => [...(membersQuery.data ?? [])].sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || '')),
    [membersQuery.data],
  )

  if (years.loading && !years.data) return <PanelSkeleton panels={2} />
  if (years.error && !years.data) return <ErrorBanner error={years.error} onRetry={years.reload} />
  if (!years.data?.length) {
    return (
      <div className="panel" style={{ padding: 24 }}>
        <h2 style={{ marginTop: 0 }}>No planning periods yet</h2>
        <p className="muted">KPIs and targets belong to a fiscal year and planning period.</p>
        {hasAccess(me, ACCESS.planning) && <Link className="btn" to="/planning">Open Planning</Link>}
      </div>
    )
  }

  const utilTotals = utilization.data?.totals
  const utilValue = !canCapacity
    ? '—'
    : utilization.error && !utilization.data
      ? '—'
      : utilTotals?.planned_pct === null || utilTotals?.planned_pct === undefined
        ? '—'
        : `${Math.round(utilTotals.planned_pct)}%`
  const utilNote = !canCapacity
    ? "You can't see utilization"
    : utilization.error && !utilization.data
      ? 'Not available just now'
      : utilTotals
        ? `${hours(utilTotals.recorded_minutes)} recorded of ${hours(utilTotals.capacity_minutes)}`
        : 'Loading…'

  const budgetValue = budgets.error && !budgets.data
    ? '—'
    : !unitBudgets
      ? '—'
      : unitBudgets.count === 0 || unitBudgets.mixedCurrencies
        ? '—'
        : unitBudgets.usedPct === null
          ? money(unitBudgets.actual, unitBudgets.currency)
          : `${unitBudgets.usedPct}%`
  const budgetNote = budgets.error && !budgets.data
    ? (budgets.error.status === 403 ? "You can't see budgets" : 'Not available just now')
    : !unitBudgets
      ? 'Loading…'
      : unitBudgets.count === 0
        ? 'No budget for this department'
        : unitBudgets.mixedCurrencies
          ? 'Budgets in more than one currency: see the table'
          : `${money(unitBudgets.actual, unitBudgets.currency)} of ${money(unitBudgets.approved, unitBudgets.currency)} approved`

  return (
    <>
      <div className="td-notice">
        <span>KPI targets are matched to each unit exactly (sub-units and people are shown separately below).</span>
        <div className="td-head-tools">
          <select value={yearId} onChange={(e) => { setYearId(e.target.value); setPeriodId('') }} aria-label="Fiscal year">
            {(years.data ?? []).map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}
          </select>
          <select value={periodId} onChange={(e) => setPeriodId(e.target.value)} aria-label="KPI period">
            {orderedPeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({formatDate(p.start_date)} – {formatDate(p.end_date)})
              </option>
            ))}
          </select>
        </div>
      </div>

      <ErrorBanner error={periods.error || deptResults.error || scorecard.error} />

      <div
        className="td-cards"
        style={{ gridTemplateColumns: `repeat(${canBudgets ? 4 : 3}, minmax(0, 1fr))` }}
      >
        <Card
          icon="done"
          tone="green"
          label={`${unitName} KPIs`}
          value={deptResults.error && !deptResults.data ? '—' : deptSummary?.avgPct === null || deptSummary?.avgPct === undefined ? '—' : `${deptSummary.avgPct}%`}
          note={
            deptResults.error && !deptResults.data
              ? 'Not available just now'
              : !deptSummary
                ? 'Loading…'
                : deptSummary.total === 0
                  ? 'No targets in this period'
                  : `${deptSummary.green} on track · ${deptSummary.amber} at risk · ${deptSummary.red} off track`
          }
        />
        <Card
          icon="layers"
          tone="blue"
          label="Department objectives"
          value={scorecard.error && !scorecard.data ? '—' : goals.length}
          note={
            scorecard.error && !scorecard.data
              ? 'Not available just now'
              : goals.length === 0
                ? 'No goals for this unit'
                : `${goals.filter((g) => g.computed_rag === 'green').length} on track in period`
          }
        />
        <Card
          icon="booked"
          tone="purple"
          label="Resource utilisation"
          value={utilValue}
          note={utilNote}
        />
        {canBudgets && (
          <Card
            icon="review"
            tone="orange"
            label="Budget status"
            value={budgetValue}
            note={budgetNote}
            alert={Boolean(unitBudgets?.usedPct !== null && unitBudgets?.usedPct > 100)}
          />
        )}
      </div>

      <Section>
        <Row spans={[6, 6]}>
          <section className="panel chart-card">
            <header className="chart-head">
              <div>
                <h3>Department KPIs</h3>
                <p className="chart-sub">Targets set directly for {unitName}</p>
              </div>
              {hasAccess(me, ACCESS.kpiTargets) && <Link to="/kpis?tab=targets">Manage targets</Link>}
            </header>
            <div className="chart-body">
              {deptResults.error && !deptResults.data ? (
                <p className="chart-empty">Not available just now.</p>
              ) : deptResults.loading && !deptResults.data ? (
                <PanelSkeleton />
              ) : !deptSummary?.hasTargets && !(deptResults.data?.length > 0) ? (
                <p className="chart-empty">No KPI targets set for {unitName} in this period yet.</p>
              ) : (
                <ResultsTable rows={deptResults.data} emptyText="No KPI targets set for this department yet." />
              )}
            </div>
          </section>

          <section className="panel chart-card">
            <header className="chart-head">
              <div>
                <h3>Department objectives</h3>
                <p className="chart-sub">Goals owned by {unitName}</p>
              </div>
              {hasAccess(me, ACCESS.scorecard) && <Link to="/scorecard">Full scorecard</Link>}
            </header>
            <div className="chart-body">
              {scorecard.error && !scorecard.data ? (
                <p className="chart-empty">Not available just now.</p>
              ) : scorecard.loading && !scorecard.data ? (
                <PanelSkeleton />
              ) : goals.length === 0 ? (
                <p className="chart-empty">No goals set for {unitName} in this period.</p>
              ) : (
                <div className="td-scroll">
                  <table className="td-table">
                    <thead>
                      <tr>
                        <th>Objective</th>
                        <th>Owner</th>
                        <th>Score</th>
                        <th>Status</th>
                        <th>Owner’s view</th>
                      </tr>
                    </thead>
                    <tbody>
                      {goals.map((g) => (
                        <tr key={g.goal_id}>
                          <td>
                            <strong>{g.name}</strong>
                            <small className="mono">{g.code}</small>
                          </td>
                          <td>{g.owner?.name || 'Unknown'}</td>
                          <td>{percent(g.score_pct)}</td>
                          <td><RagBadge rag={g.computed_rag} /></td>
                          <td>
                            {g.check_in ? (
                              <>
                                <RagBadge rag={g.check_in.rag} />{' '}
                                <small>{Math.round(g.check_in.confidence * 100)}% confident</small>
                              </>
                            ) : (
                              <span className="muted">No check-in</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </Row>

        {childUnits.length > 0 && (
          <Row spans={[12]}>
            <section className="panel chart-card wide">
              <header className="chart-head">
                <div>
                  <h3>Child units</h3>
                  <p className="chart-sub">Each direct sub-unit’s own KPI targets (cached per unit)</p>
                </div>
              </header>
              <div className="chart-body">
                <div className="td-scroll">
                  <table className="td-table">
                    <thead>
                      <tr>
                        <th>Unit</th>
                        <th>KPIs</th>
                        <th>Avg achievement</th>
                        <th>On track</th>
                        <th>At risk</th>
                        <th>Off track</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {childUnits.map((child) => (
                        <ChildUnitKpiRow
                          key={child.id}
                          orgId={orgId}
                          periodId={periodId}
                          unit={child}
                          onSelectUnit={onSelectUnit}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </Row>
        )}

        <Row spans={[12]}>
          <section className="panel chart-card wide">
            <header className="chart-head">
              <div>
                <h3>People in {unitName}</h3>
                <p className="chart-sub">Individual KPI targets load when a person is opened</p>
              </div>
            </header>
            <div className="chart-body">
              {!hasAccess(me, ACCESS.users) ? (
                <p className="chart-empty">You can’t see team members.</p>
              ) : membersQuery.error && !membersQuery.data ? (
                <p className="chart-empty">Not available just now.</p>
              ) : membersQuery.loading && !membersQuery.data ? (
                <PanelSkeleton />
              ) : members.length === 0 ? (
                <p className="chart-empty">No active members found in {unitName}.</p>
              ) : (
                <div className="td-scroll tall">
                  <table className="td-table">
                    <thead>
                      <tr>
                        <th>Person</th>
                        <th>KPI summary</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((person) => (
                        <PersonKpiRow
                          key={person.id}
                          orgId={orgId}
                          periodId={periodId}
                          person={person}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </Row>

        {canBudgets && unitBudgets && unitBudgets.count > 0 && (
          <Row spans={[12]}>
            <section className="panel chart-card wide">
              <header className="chart-head">
                <div>
                  <h3>Budget status · {budgets.data?.fiscal_year_code}</h3>
                  <p className="chart-sub">Budgets scoped to {unitName} and its sub-units</p>
                </div>
                <Link to="/budgets">All budgets</Link>
              </header>
              <div className="chart-body">
                <div className="td-scroll">
                  <table className="td-table">
                    <thead>
                      <tr>
                        <th>Budget</th>
                        <th>Unit</th>
                        <th>Planned</th>
                        <th>Approved</th>
                        <th>Spent</th>
                        <th>Used</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unitBudgets.rows.map((b) => {
                        const used = b.approved > 0 ? Math.round((b.actual / b.approved) * 1000) / 10 : null
                        return (
                          <tr key={b.budget_id}>
                            <td>
                              <Link to={`/budgets/${b.budget_id}`}>{b.name}</Link>
                              <small className="mono">{b.code}</small>
                            </td>
                            <td>{units.find((u) => u.id === b.scope_unit_id)?.name || unitName}</td>
                            <td>{money(b.planned, b.currency)}</td>
                            <td>{money(b.approved, b.currency)}</td>
                            <td>{money(b.actual, b.currency)}</td>
                            <td className={used !== null && used > 100 ? 'td-late' : ''}>{used === null ? '—' : `${used}%`}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </Row>
        )}
      </Section>
    </>
  )
}
