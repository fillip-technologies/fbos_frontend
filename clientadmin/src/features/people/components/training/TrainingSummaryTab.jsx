import { useState } from 'react'
import { useQuery } from '@/shared/api/useQuery.js'
import { BarList, ChartCard, SERIES } from '@/shared/components/Charts.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { getTrainingSummary } from '../../api.js'
import {
  completionRateLabel,
  defaultSummaryRange,
  summaryCategoryRows,
  summaryUnitRows,
  validateSummaryRange,
} from '../../training.js'

export default function TrainingSummaryTab({ orgId, activeUnits = [], unitName }) {
  const initial = defaultSummaryRange()
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [unitId, setUnitId] = useState('')
  const [includeSubUnits, setIncludeSubUnits] = useState(false)

  const rangeProblem = validateSummaryRange(from, to)

  const q = useQuery(
    ['training-summary', orgId, from, to, unitId, includeSubUnits],
    ({ signal }) =>
      getTrainingSummary(
        {
          from,
          to,
          ...(unitId ? { unit_id: unitId, include_sub_units: includeSubUnits } : {}),
        },
        { signal },
      ),
    { enabled: Boolean(orgId && !rangeProblem) },
  )

  const summary = q.data || {}
  const overall = summary.overall || {}
  const catRows = summaryCategoryRows(summary)
  const unitRows = summaryUnitRows(summary, unitName)

  return (
    <div>
      <div className="toolbar" style={{ flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="sum-from">From</label>
          <input id="sum-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="sum-to">To</label>
          <input id="sum-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="field" style={{ marginBottom: 0, minWidth: 200 }}>
          <label htmlFor="sum-unit">Unit</label>
          <select id="sum-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            <option value="">All units</option>
            {activeUnits.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        {unitId && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 18, cursor: 'pointer' }}>
            <input type="checkbox" checked={includeSubUnits} onChange={(e) => setIncludeSubUnits(e.target.checked)} />
            <span>Include sub-units</span>
          </label>
        )}
      </div>

      {rangeProblem && <div className="field-error" role="alert" style={{ marginBottom: 12 }}>{rangeProblem}</div>}
      <ErrorBanner error={q.error} onRetry={q.refetch} />

      {!rangeProblem && q.loading && <div className="panel"><TableSkeleton rows={4} cols={4} /></div>}

      {!rangeProblem && !q.loading && !q.error && (
        <>
          <div className="tr-kpi-strip">
            <div className="tr-kpi">
              <div className="tr-kpi-label">People trained</div>
              <div className="tr-kpi-val">{overall.people_trained ?? 0}</div>
            </div>
            <div className="tr-kpi">
              <div className="tr-kpi-label">Training hours</div>
              <div className="tr-kpi-val">{Number(overall.hours || 0)}h</div>
            </div>
            <div className="tr-kpi">
              <div className="tr-kpi-label">Completion rate</div>
              <div className="tr-kpi-val">{completionRateLabel(overall.completion_rate)}</div>
            </div>
            <div className="tr-kpi">
              <div className="tr-kpi-label">Completed / Failed / No-show</div>
              <div className="tr-kpi-val">
                {overall.completed ?? 0} / {overall.failed ?? 0} / {overall.no_show ?? 0}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
            <ChartCard
              title="Hours by category"
              subtitle="Completed training hours per course category"
              table={{
                columns: ['Category', 'People', 'Hours', 'Completed', 'Failed', 'No-show', 'Completion rate'],
                rows: catRows.map((r) => [
                  r.label,
                  r.people_trained,
                  `${r.hours}h`,
                  r.completed,
                  r.failed,
                  r.no_show,
                  completionRateLabel(r.completion_rate),
                ]),
              }}
            >
              <BarList
                rows={catRows.map((r) => ({
                  key: r.category,
                  label: r.label,
                  value: r.hours,
                  tipLabel: 'Hours',
                  sub: `${r.people_trained} people`,
                }))}
                format={(v) => `${v}h`}
                color={SERIES[0]}
                emptyText="No completed training in this date range."
              />
            </ChartCard>

            <ChartCard
              title="Training by unit"
              subtitle="Completed hours and open training needs by unit"
              table={{
                columns: ['Unit', 'People', 'Hours', 'Completion rate', 'High needs', 'Medium', 'Low'],
                rows: unitRows.map((r) => [
                  r.name,
                  r.people_trained,
                  `${r.hours}h`,
                  completionRateLabel(r.completion_rate),
                  r.open_needs_high,
                  r.open_needs_medium,
                  r.open_needs_low,
                ]),
              }}
            >
              <BarList
                rows={unitRows.map((r) => ({
                  key: r.unit_id || 'none',
                  label: r.name,
                  value: r.hours,
                  tipLabel: 'Hours',
                  sub: `${r.open_needs_total} open needs`,
                }))}
                format={(v) => `${v}h`}
                color={SERIES[2]}
                emptyText="No unit training activity in this date range."
              />
            </ChartCard>
          </div>
        </>
      )}
    </div>
  )
}
