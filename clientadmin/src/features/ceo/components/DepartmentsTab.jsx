import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  DEPARTMENT_COLUMNS,
  columnTooltip,
  formatDepartmentValue,
  isColumnUnavailable,
  nextDepartmentSort,
  sortDepartments,
  unavailableSources,
} from '@/features/ceo/departments.js'
import { DEFAULT_AMBER, DEFAULT_GREEN } from '@/features/management/kpis.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'

function cellTone(colKey, value, unavailable) {
  if (unavailable || value === null || value === undefined) return 'cc-dept-muted'
  const n = Number(value)
  if (colKey === 'overdue' || colKey === 'kpis_red') return n > 0 ? 'cc-dept-bad' : ''
  if (colKey === 'time_limit_met_pct') {
    if (n < 70) return 'cc-dept-bad'
    if (n < 90) return 'cc-dept-warn'
    return 'cc-dept-good'
  }
  if (colKey === 'kpi_average_pct') {
    // The Scorecard's levels (Management's defaults), never numbers of our own.
    if (n < DEFAULT_AMBER) return 'cc-dept-bad'
    if (n < DEFAULT_GREEN) return 'cc-dept-warn'
    return 'cc-dept-good'
  }
  if (colKey === 'budget_spent_pct') return n > 100 ? 'cc-dept-bad' : ''
  return ''
}

export default function DepartmentsTab({ data, filtered = false }) {
  const { orgId } = useActiveOrg()
  const [sort, setSort] = useState({ key: 'worst', dir: 'desc' })
  const orgNames = useMemo(
    () => new Map((data?.organizations ?? []).map((o) => [o.id, o.name])),
    [data?.organizations],
  )
  const multiOrg = (data?.organizations?.length ?? 0) > 1
  const sorted = useMemo(
    () => sortDepartments(data?.departments, sort),
    [data?.departments, sort],
  )
  const missing = useMemo(
    () => unavailableSources(data?.sources),
    [data?.sources],
  )

  return (
    <section className="cc-card cc-depts">
      <div className="cc-card-head">
        <h3>Departments</h3>
        <span className="cc-chip">{sorted.length} top-level</span>
        <span className="cc-note">
          {sort.key === 'worst' ? 'Sorted worst first' : 'Custom sort'}
        </span>
        {sort.key !== 'worst' && (
          <button
            type="button"
            className="btn secondary small-btn"
            onClick={() => setSort({ key: 'worst', dir: 'desc' })}
          >
            Worst first
          </button>
        )}
      </div>

      {data?.time_limits_truncated && (
        <p className="cc-dept-hint">
          Time-limit % is counted over the oldest 5,000 open tasks of a company with more; open, overdue and done are exact.
        </p>
      )}

      {missing.length > 0 && (
        <p className="cc-dept-hint">
          Some figures show — because a source is unavailable ({missing.map((m) => `${m.label}: ${m.tooltip}`).join(' ')}). Hover column headers for details.
        </p>
      )}

      <div className="cc-card-body">
        <table className="cc-table cc-dept-table">
          <thead>
            <tr>
              {DEPARTMENT_COLUMNS.map((col) => {
                const tooltip = columnTooltip(col, data?.sources)
                const active = sort.key === col.key
                const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
                return (
                  <th
                    key={col.key}
                    className={`${col.align === 'right' ? 'r' : ''}${tooltip ? ' is-unavailable' : ''}`.trim()}
                    aria-sort={ariaSort}
                    title={tooltip ?? undefined}
                  >
                    <button
                      type="button"
                      className="cc-dept-th-btn"
                      onClick={() => setSort((curr) => nextDepartmentSort(curr, col.key))}
                      title={tooltip ?? `Sort by ${col.label}`}
                    >
                      <span>{col.label}</span>
                      {tooltip && (
                        <span className="cc-dept-info" aria-label={tooltip}>ⓘ</span>
                      )}
                      {active && (
                        <span className="cc-dept-arrow" aria-hidden="true">
                          {sort.dir === 'asc' ? '↑' : '↓'}
                        </span>
                      )}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={DEPARTMENT_COLUMNS.length} className="cc-dept-empty">
                  {filtered ? 'No department matches these filters.' : 'No top-level departments found.'}
                </td>
              </tr>
            ) : (
              sorted.map((row) => {
                const orgName = orgNames.get(row.organization_id)
                return (
                  <tr key={`${row.organization_id}:${row.unit_id}`}>
                    {DEPARTMENT_COLUMNS.map((col) => {
                      if (col.key === 'name') {
                        return (
                          <td key={col.key} className="cc-dept-name-cell">
                            {/* The department dashboard shows the company picked in the top bar. */}
                            {row.organization_id === orgId ? (
                              <Link
                                className="cc-link cc-dept-link"
                                to={`/team-dashboard?unit=${encodeURIComponent(row.unit_id)}`}
                              >
                                {row.name}
                              </Link>
                            ) : (
                              <span title={`Switch to ${orgName ?? 'this company'} to open its department dashboard`}>
                                {row.name}
                              </span>
                            )}
                            {multiOrg && orgName && (
                              <span className="cc-dept-org">{orgName}</span>
                            )}
                          </td>
                        )
                      }
                      const unavailable = isColumnUnavailable(col, data?.sources)
                      const tone = cellTone(col.key, row[col.key], unavailable)
                      return (
                        <td
                          key={col.key}
                          className={`r ${tone}`.trim()}
                          title={unavailable ? columnTooltip(col, data?.sources) ?? undefined : undefined}
                        >
                          {formatDepartmentValue(row[col.key], col.type, unavailable)}
                        </td>
                      )
                    })}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
