import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { Card } from '@/features/delivery/components/DashboardParts.jsx'
import {
  formatClockRate,
  hasAnyTimeLimit,
  openClockTotal,
  rollupTimeLimitsByChild,
} from '@/features/delivery/departmentDashboard.js'
import { ChartCard, SegmentedBar, STATUS } from '@/shared/components/Charts.jsx'
import { Row, Section } from '@/shared/components/DashboardGrid.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { toDisplayDateTime } from '@/shared/utils/dates.js'

const CLOCK_LEGEND = [
  { label: 'In time', color: STATUS.good },
  { label: 'At risk', color: STATUS.warning },
  { label: 'Over limit', color: STATUS.critical },
  { label: 'Paused', color: '#94a3b8' },
]

function clockParts(clock) {
  return [
    { label: 'In time', value: clock?.open_running ?? 0, color: STATUS.good },
    { label: 'At risk', value: clock?.open_at_risk ?? 0, color: STATUS.warning, ink: '#0b0b0b' },
    { label: 'Over limit', value: clock?.open_breached ?? 0, color: STATUS.critical },
    { label: 'Paused', value: clock?.open_paused ?? 0, color: '#94a3b8', ink: '#0b0b0b' },
  ]
}

function clockTable(clock) {
  return {
    columns: ['State', 'Tasks'],
    rows: [
      ['Open — in time', clock?.open_running ?? 0],
      ['Open — at risk', clock?.open_at_risk ?? 0],
      ['Open — over limit', clock?.open_breached ?? 0],
      ['Open — paused', clock?.open_paused ?? 0],
      ['Finished — met', clock?.met ?? 0],
      ['Finished — missed', clock?.missed ?? 0],
      ['No time limit', clock?.no_limit ?? 0],
    ],
  }
}

export default function DepartmentTimeLimits({
  query,
  units,
  unitId,
  unitName,
  names,
  onSelectUnit,
}) {
  const { user: me } = useAuth()
  const { data, error, loading, reload } = query

  if (error && !data) return <ErrorBanner error={error} onRetry={reload} />
  if (loading && !data) return <PanelSkeleton panels={2} />
  if (!data) return null

  const notes = [
    data.working_hours ? 'Counted in working hours.' : 'Counted around the clock.',
    'Workflow-stage time limits are not included here.',
    data.truncated ? 'Showing the oldest 5,000 tasks only.' : null,
  ].filter(Boolean)

  if (!hasAnyTimeLimit(data)) {
    return (
      <div className="panel" style={{ padding: 24 }}>
        <h2 style={{ marginTop: 0 }}>No time limits set yet</h2>
        <p className="muted">
          No task in {unitName} has a response or resolution time limit configured on its task type.
        </p>
        {hasAccess(me, ACCESS.deliverySetup) ? (
          <Link className="btn" to="/task-types">Set time limits on Task types</Link>
        ) : (
          <p className="muted small">Ask an administrator to set time limits on Task types.</p>
        )}
      </div>
    )
  }

  const res = formatClockRate(data.resolution)
  const resp = formatClockRate(data.response)
  const childRows = rollupTimeLimitsByChild(units, unitId, unitName, data.units ?? [])
  const typeRows = data.task_types ?? []
  const breached = data.breached_open ?? []

  return (
    <>
      {error && <ErrorBanner error={error} onRetry={reload} />}
      <div className="td-notice">
        <span>{notes.join(' · ')}</span>
      </div>

      <div className="td-cards" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <Card
          icon="done"
          tone="green"
          label="Finished in time (resolution)"
          value={res.pctText}
          note={`${res.detailText} · ${res.noLimitText}`}
        />
        <Card
          icon="review"
          tone="blue"
          label="Picked up in time (response)"
          value={resp.pctText}
          note={`${resp.detailText} · ${resp.noLimitText}`}
        />
        <Card
          icon="overdue"
          tone="red"
          label="Open over the limit"
          value={data.resolution?.open_breached ?? 0}
          note={`${openClockTotal(data.resolution)} open with a resolution limit`}
          alert={(data.resolution?.open_breached ?? 0) > 0}
        />
        <Card
          icon="active"
          tone="orange"
          label="Open at risk"
          value={data.resolution?.open_at_risk ?? 0}
          note={`${data.resolution?.open_paused ?? 0} paused`}
        />
      </div>

      <Section>
        <Row spans={[6, 6]}>
          <ChartCard
            title="Open tasks — resolution clock"
            subtitle={`${openClockTotal(data.resolution)} open tasks with a limit`}
            legend={CLOCK_LEGEND}
            table={clockTable(data.resolution)}
          >
            <SegmentedBar
              parts={clockParts(data.resolution)}
              label="Open resolution time limits"
            />
          </ChartCard>
          <ChartCard
            title="Open tasks — response clock"
            subtitle={`${openClockTotal(data.response)} open tasks with a limit`}
            legend={CLOCK_LEGEND}
            table={clockTable(data.response)}
          >
            <SegmentedBar
              parts={clockParts(data.response)}
              label="Open response time limits"
            />
          </ChartCard>
        </Row>

        <Row spans={[6, 6]}>
          <section className="panel chart-card">
            <header className="chart-head">
              <div>
                <h3>By unit</h3>
                <p className="chart-sub">Worst resolution compliance first</p>
              </div>
            </header>
            <div className="chart-body">
              <div className="td-scroll">
                <table className="td-table">
                  <thead>
                    <tr>
                      <th>Unit</th>
                      <th>Finished in time</th>
                      <th>Met / Missed</th>
                      <th>Open over</th>
                      <th>At risk</th>
                      <th>No limit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {childRows.map((row) => {
                      const rate = formatClockRate(row.resolution)
                      return (
                        <tr key={row.id}>
                          <td>
                            {row.isDirect ? (
                              <span>{row.name}</span>
                            ) : (
                              <button type="button" className="td-unit-link" onClick={() => onSelectUnit(row.id)}>
                                {row.name}
                              </button>
                            )}
                          </td>
                          <td><strong>{rate.pctText}</strong></td>
                          <td>{row.resolution.met} / {row.resolution.missed}</td>
                          <td className={row.resolution.open_breached > 0 ? 'td-late' : ''}>{row.resolution.open_breached}</td>
                          <td>{row.resolution.open_at_risk}</td>
                          <td>{row.resolution.no_limit}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="panel chart-card">
            <header className="chart-head">
              <div>
                <h3>By kind of work</h3>
                <p className="chart-sub">Resolution time limits per task type</p>
              </div>
            </header>
            <div className="chart-body">
              {typeRows.length === 0 ? (
                <p className="chart-empty">No tasks in this period.</p>
              ) : (
                <div className="td-scroll">
                  <table className="td-table">
                    <thead>
                      <tr>
                        <th>Kind of work</th>
                        <th>Finished in time</th>
                        <th>Met / Missed</th>
                        <th>Open over</th>
                        <th>At risk</th>
                        <th>No limit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {typeRows.map((row) => {
                        const rate = formatClockRate(row.resolution)
                        return (
                          <tr key={row.task_type_id}>
                            <td>{row.name || row.code}</td>
                            <td><strong>{rate.pctText}</strong></td>
                            <td>{row.resolution.met} / {row.resolution.missed}</td>
                            <td className={row.resolution.open_breached > 0 ? 'td-late' : ''}>{row.resolution.open_breached}</td>
                            <td>{row.resolution.open_at_risk}</td>
                            <td>{row.resolution.no_limit}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </Row>

        <Row spans={[12]}>
          <section className="panel chart-card wide">
            <header className="chart-head">
              <div>
                <h3>Over the limit now</h3>
                <p className="chart-sub">Open tasks past their resolution time limit, most over first (top 20)</p>
              </div>
            </header>
            <div className="chart-body">
              {breached.length === 0 ? (
                <p className="chart-empty">No open tasks are over their time limit.</p>
              ) : (
                <div className="td-scroll tall">
                  <table className="td-table">
                    <thead>
                      <tr>
                        <th>Task</th>
                        <th>Team</th>
                        <th>Assignee</th>
                        <th>Due</th>
                        <th>Time used</th>
                      </tr>
                    </thead>
                    <tbody>
                      {breached.map((t) => (
                        <tr key={t.id}>
                          <td>
                            <Link to={`/tasks/${t.id}`}>{t.title}</Link>
                            <small>{t.code}</small>
                          </td>
                          <td>{t.owning_unit_id ? names.unitName(t.owning_unit_id) : '—'}</td>
                          <td>{t.assignee_user_id ? names.personName(t.assignee_user_id) : 'Unassigned'}</td>
                          <td className="td-late">{toDisplayDateTime(t.due_at) || '—'}</td>
                          <td className="td-late">{Math.round(t.consumed_pct)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </Row>
      </Section>
    </>
  )
}
