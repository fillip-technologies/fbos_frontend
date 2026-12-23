import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { ceoApi } from '@/features/ceo/api.js'
import { filterDepartments, filterProjects, projectStatuses, unitsUnder } from '@/features/ceo/filters.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'

const HEALTH = { green: 'On track', amber: 'At risk', red: 'Off track' }
const num = (value) => (value === null || value === undefined ? '—' : value.toLocaleString())

// On the Overview, what the Filters panel picked: the departments of every company it covers, and the
// projects needing attention of the one company shown (Delivery reports those per company).
export default function FilterResults({ filters, departments, orgId, companyName }) {
  const { user } = useAuth()
  const mayProjects = Boolean(orgId) && hasAccess(user, ACCESS.projects)
  // Same keys as the watchlist and the asset pages, so these are usually answered from the cache.
  const projects = useQuery(['overview', orgId, 'projects'], (o) => ceoApi.projects(orgId, o), { enabled: mayProjects, keepPrevious: true })
  const units = useLookup(['org-units', orgId, 'all'], ({ signal }) => orgUnitsApi.listAll(orgId, { signal }), {
    enabled: Boolean(orgId && filters.unit) && hasAccess(user, ACCESS.orgUnits),
  })

  const rows = useMemo(() => filterDepartments(departments.data?.departments, filters), [departments.data, filters])
  const underUnit = useMemo(() => (filters.unit && units.data ? unitsUnder(units.data, filters.unit) : null), [filters.unit, units.data])
  const list = useMemo(() => filterProjects(projects.data?.needs_attention, filters, { underUnit }), [projects.data, filters, underUnit])
  const orgNames = new Map((departments.data?.organizations ?? []).map((o) => [o.id, o.name]))
  const multiCompany = orgNames.size > 1

  return (
    <section className="cc-card mis-results" aria-label="Matching your filters">
      <div className="cc-card-head">
        <h3>Matching your filters</h3>
        <span className="cc-note">
          {departments.data ? `${rows.length} ${rows.length === 1 ? 'department' : 'departments'}` : ''}
          {departments.data && projects.data ? ', ' : ''}
          {projects.data ? `${list.length} ${list.length === 1 ? 'project' : 'projects'}` : ''}
        </span>
      </div>
      <div className="mis-results-grid">
        <div>
          <h4>Departments</h4>
          {!departments.data ? (
            <p className="cc-note-line">{departments.error ? 'Departments can’t be loaded right now.' : 'Loading…'}</p>
          ) : rows.length === 0 ? (
            <p className="cc-note-line">No department matches.</p>
          ) : (
            <table className="cc-table">
              <thead>
                <tr>
                  <th>Department</th>
                  {multiCompany && <th>Company</th>}
                  <th className="r">Open</th>
                  <th className="r">Overdue</th>
                  <th className="r">Red KPIs</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.organization_id}:${row.unit_id}`}>
                    <td>
                      {/* The department dashboard reads the company picked in the top bar. */}
                      {row.organization_id === orgId ? <Link to={`/team-dashboard?unit=${encodeURIComponent(row.unit_id)}`}>{row.name}</Link> : row.name}
                    </td>
                    {multiCompany && <td>{orgNames.get(row.organization_id) ?? '—'}</td>}
                    <td className="r">{num(row.open_tasks)}</td>
                    <td className={`r${row.overdue > 0 ? ' mis-late' : ''}`}>{num(row.overdue)}</td>
                    <td className="r">{num(row.kpis_red)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div>
          <h4>Projects needing attention{companyName ? ` in ${companyName}` : ''}</h4>
          {!mayProjects ? (
            <p className="cc-note-line">Projects show for people who may read projects.</p>
          ) : !projects.data ? (
            <p className="cc-note-line">{projects.error ? 'Projects can’t be loaded right now.' : 'Loading…'}</p>
          ) : list.length === 0 ? (
            <p className="cc-note-line">No project needing attention matches.</p>
          ) : (
            <ul className="mis-projects">
              {list.map((project) => {
                const late = projectStatuses(project).includes('delayed') && project.health !== 'red'
                return (
                  <li key={project.id}>
                    <Link to={`/projects/${project.id}`}>{project.name}</Link>
                    <span className="cc-note">
                      {HEALTH[project.health] ?? 'Not assessed'}, {Math.round(project.progress_pct)}% done
                      {late && <span className="mis-late">, past its end date</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          {filters.unit && !hasAccess(user, ACCESS.orgUnits) && (
            <p className="cc-note-line">Only projects of the department itself: its teams need access to the company structure.</p>
          )}
        </div>
      </div>
    </section>
  )
}
