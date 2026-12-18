import { useEffect, useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { CheckInDialog, RagBadge } from '@/features/management/components.jsx'
import { kpisApi, planningApi, scorecardApi } from '@/features/management/api.js'
import { kpiValue, RESULT_STATUS } from '@/features/management/kpis.js'
import { PERSPECTIVE_LABELS, summarizeByPerspective } from '@/features/management/scorecardPerspective.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { byStart, covering, percent, RAG_LABELS } from '@/features/management/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

// Goals with their KPIs for one period: the computed score next to the owner's own confidence.
// When the two disagree, that disagreement is the thing to look at.
export default function Scorecard({ embedded = false } = {}) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canCheckIn = hasAccess(user, ACCESS.checkIn)
  const [yearId, setYearId] = useState('')
  const [periodId, setPeriodId] = useState('')
  const [checkingIn, setCheckingIn] = useState(null)
  // Whose scorecard: '' every goal, 'u:<id>' one unit's goals, 'p:<id>' one person's KPI results.
  const [forWhom, setForWhom] = useState('')
  const [groupByPerspective, setGroupByPerspective] = useState(false)
  const unitId = forWhom.startsWith('u:') ? forWhom.slice(2) : null
  const personId = forWhom.startsWith('p:') ? forWhom.slice(2) : null
  const units = useLookup(['org-units', orgId, 'all'], ({ signal }) => orgUnitsApi.listAll(orgId, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.orgUnits)),
  })
  const people = useLookup(['users', orgId, 'structure'], ({ signal }) => orgUnitsApi.listPeople(orgId, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.users)),
  })
  const activeUnits = (units.data ?? []).filter((u) => u.status !== 'inactive').sort((a, b) => a.name.localeCompare(b.name))
  const activePeople = [...(people.data ?? [])].sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''))
  const unitName = (id) => (units.data ?? []).find((u) => u.id === id)?.name

  const years = useLookup(['mgmt-years', orgId], ({ signal }) => planningApi.fiscalYears(orgId, { signal }).then(byStart), {
    enabled: Boolean(orgId),
  })
  const periods = useLookup(
    ['mgmt-periods', orgId, yearId],
    ({ signal }) => planningApi.periods(orgId, yearId, { signal }).then(byStart),
    { enabled: Boolean(orgId && yearId) }
  )

  // Open on the year covering today (else the latest), then on its quarter covering today.
  useEffect(() => {
    if (!yearId && years.data?.length) setYearId(covering(years.data, todayIso()).id)
  }, [years.data, yearId])
  useEffect(() => {
    if (!periods.data?.length || periods.data.some((p) => p.id === periodId)) return
    const quarters = periods.data.filter((p) => p.period_type === 'quarter')
    setPeriodId(covering(quarters.length ? quarters : periods.data, todayIso()).id)
  }, [periods.data, periodId])

  const card = useQuery(
    ['mgmt-scorecard', orgId, periodId, unitId],
    ({ signal }) => scorecardApi.scorecard(orgId, periodId, { signal, unitId }),
    { enabled: Boolean(orgId && periodId && !personId) }
  )
  const personResults = useQuery(
    ['kpi-results', orgId, periodId, 'person', personId],
    ({ signal }) => kpisApi.results(orgId, { period_id: periodId, user_id: personId }, { signal }),
    { enabled: Boolean(orgId && periodId && personId) }
  )
  const goals = card.data?.goals ?? []

  return (
    <div>
      {!embedded && (
        <div className="page-head">
          <div>
            <h1>Scorecard</h1>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              What was achieved against each goal, and how confident its owner is.
            </p>
          </div>
          <div className="row-actions"><OrgSwitcher /></div>
        </div>
      )}

      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <select value={yearId} onChange={(e) => { setYearId(e.target.value); setPeriodId('') }} aria-label="Fiscal year">
          {(years.data ?? []).map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}
        </select>
        <select value={periodId} onChange={(e) => setPeriodId(e.target.value)} aria-label="Period">
          {(periods.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.name} ({formatDate(p.start_date)} – {formatDate(p.end_date)})</option>
          ))}
        </select>
        {(activeUnits.length > 0 || activePeople.length > 0) && (
          <select value={forWhom} onChange={(e) => setForWhom(e.target.value)} aria-label="Scorecard of">
            <option value="">Every goal</option>
            {activeUnits.length > 0 && (
              <optgroup label="Goals of a branch, department or team">
                {activeUnits.map((u) => <option key={u.id} value={`u:${u.id}`}>{u.name}{u.unit_type ? ` (${u.unit_type})` : ''}</option>)}
              </optgroup>
            )}
            {activePeople.length > 0 && (
              <optgroup label="A person's KPIs">
                {activePeople.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name || p.email}</option>)}
              </optgroup>
            )}
          </select>
        )}
        {!personId && (
          <label className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={groupByPerspective}
              onChange={(e) => setGroupByPerspective(e.target.checked)}
            />
            <span>Group by perspective</span>
          </label>
        )}
      </div>

      <ErrorBanner error={card.error || personResults.error || years.error || periods.error} onRetry={personId ? personResults.reload : card.reload} />

      {!years.loading && !years.data?.length ? (
        <div className="panel center-note">No fiscal year yet. Create one under Planning.</div>
      ) : personId ? (
        <PersonResults results={personResults} />
      ) : (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead>
              <tr><th>Goal</th><th>Owner</th><th>Score</th><th>Computed</th><th>Owner's view</th><th /></tr>
            </thead>
            <tbody>
              {card.loading ? (
                <TableSkeleton cols={6} />
              ) : goals.length === 0 ? (
                <tr><td colSpan={6} className="center-note">{unitId ? 'No goals of this unit in this period.' : 'No goals in this period.'}</td></tr>
              ) : groupByPerspective ? (
                summarizeByPerspective(goals, { includeUnassigned: true })
                  .filter((group) => group.goals.length > 0)
                  .map((group) => (
                    <PerspectiveSection
                      key={group.key}
                      group={group}
                      unitName={unitName}
                      canCheckIn={canCheckIn}
                      onCheckIn={setCheckingIn}
                    />
                  ))
              ) : (
                goals.map((g) => (
                  <GoalRows key={g.goal_id} goal={g} forLabel={!g.scope ? null : g.scope.unit_id ? unitName(g.scope.unit_id) || 'A unit' : 'the whole company'}
                    canCheckIn={canCheckIn} onCheckIn={() => setCheckingIn(g)} />
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {checkingIn && (
        <CheckInDialog
          orgId={orgId}
          goal={checkingIn}
          periodId={periodId}
          onClose={() => setCheckingIn(null)}
          onSaved={() => { setCheckingIn(null); card.reload() }}
        />
      )}
    </div>
  )
}

function KpiStatus({ status }) {
  return RAG_LABELS[status] ? <RagBadge rag={status} /> : <StatusBadge status={status} label={status.replaceAll('_', ' ')} />
}

// A person's own KPI results for the period: the targets set for them, against what was recorded for them.
function PersonResults({ results }) {
  const rows = [...(results.data ?? [])].sort((a, b) => a.kpi.name.localeCompare(b.kpi.name))
  return (
    <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
      <table>
        <thead><tr><th>KPI</th><th>Actual</th><th>Target</th><th>Achieved</th><th>Status</th></tr></thead>
        <tbody>
          {results.loading ? <TableSkeleton cols={5} /> : rows.length === 0 ? (
            <tr><td colSpan={5} className="center-note">No KPI results for this person in this period. Give them a target under KPIs &amp; targets, then record their values.</td></tr>
          ) : rows.map((r) => (
            <tr key={r.id}>
              <td><div style={{ fontWeight: 600 }}>{r.kpi.name}</div><div className="muted small mono">{r.kpi.code}</div></td>
              <td>{kpiValue(r.actual_value, r.kpi.unit)}</td>
              <td>{kpiValue(r.target_value, r.kpi.unit)}</td>
              <td>{percent(r.achievement_pct)}</td>
              <td>{RAG_LABELS[r.status] ? <RagBadge rag={r.status} /> : <StatusBadge status="none" label={RESULT_STATUS[r.status] || r.status} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PerspectiveSection({ group, unitName, canCheckIn, onCheckIn }) {
  return (
    <>
      <tr style={{ background: 'var(--surface-sunken, var(--sunken))' }}>
        <td colSpan={2} style={{ fontWeight: 700 }}>
          {group.label}{' '}
          <span className="muted small" style={{ fontWeight: 400 }}>
            ({group.count} {group.count === 1 ? 'goal' : 'goals'})
          </span>
        </td>
        <td style={{ fontWeight: 600 }}>{percent(group.average_pct)}</td>
        <td><RagBadge rag={group.rag} /></td>
        <td colSpan={2} className="muted small">Perspective average across scored goals</td>
      </tr>
      {group.goals.map((g) => (
        <GoalRows
          key={g.goal_id}
          goal={g}
          forLabel={!g.scope ? null : g.scope.unit_id ? unitName(g.scope.unit_id) || 'A unit' : 'the whole company'}
          canCheckIn={canCheckIn}
          onCheckIn={() => onCheckIn(g)}
          showPerspective={false}
        />
      ))}
    </>
  )
}

function GoalRows({ goal, forLabel, canCheckIn, onCheckIn, showPerspective = true }) {
  return (
    <>
      <tr>
        <td>
          <div style={{ fontWeight: 600 }}>{goal.name}</div>
          <div className="muted small mono">{goal.code}</div>
          {showPerspective && goal.perspective && PERSPECTIVE_LABELS[goal.perspective] && (
            <span className="badge" style={{ marginTop: 4 }}>{PERSPECTIVE_LABELS[goal.perspective]}</span>
          )}
          {forLabel && <div className="muted small">For {forLabel}</div>}
        </td>
        <td>{goal.owner?.name || 'Unknown'}</td>
        <td>{percent(goal.score_pct)}</td>
        <td><RagBadge rag={goal.computed_rag} /></td>
        <td>
          {goal.check_in ? (
            <>
              <RagBadge rag={goal.check_in.rag} />{' '}
              <span className="muted small">{Math.round(goal.check_in.confidence * 100)}% confident</span>
              {goal.disagreement && <> <StatusBadge status="escalated" label="Disagrees with the score" /></>}
              <div className="muted small">{goal.check_in.narrative}</div>
            </>
          ) : (
            <span className="muted">No check-in yet</span>
          )}
        </td>
        <td>{canCheckIn && <button className="btn secondary small-btn" onClick={onCheckIn}>Check in</button>}</td>
      </tr>
      {goal.kpis.map((k) => (
        <tr key={`${goal.goal_id}-${k.kpi_code}`}>
          <td style={{ paddingLeft: 32 }} className="muted small">{k.name} <span className="mono">({k.kpi_code})</span></td>
          <td />
          <td className="small">{percent(k.result?.achievement_pct)}</td>
          <td>{k.result ? <KpiStatus status={k.result.status} /> : <span className="muted small">Not calculated</span>}</td>
          <td className="muted small">
            {k.result ? `${k.result.actual_value ?? '—'} of ${k.result.target_value ?? 'no target'}${k.result.frozen ? ' · frozen' : ''}` : ''}
          </td>
          <td />
        </tr>
      ))}
    </>
  )
}
