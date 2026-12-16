import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { amcPlansApi } from '@/features/amc/api.js'
import { pricingRuleSummary } from '@/features/amc/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { useLookup } from '@/shared/api/useQuery.js'
import { searchRows } from '@/shared/utils/search.js'

export default function AmcPlans() {
  const { user } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const navigate = useNavigate()
  const canManage = hasAccess(user, ACCESS.amcPlans)
  const [statusFilter, setStatusFilter] = useState('')
  const [q, setQ] = useState('')

  const { data, error, loading, reload } = useLookup(
    ['amc-plans', orgId, statusFilter],
    ({ signal }) => amcPlansApi.listAll(orgId, statusFilter ? { status: statusFilter } : {}, { signal }),
    { enabled: Boolean(orgId) },
  )

  const plans = data ?? []
  const currency = activeOrg?.base_currency || 'INR'
  const shown = searchRows(plans, q, (p) => [p.code, p.name, p.terms?.coverage_type, p.billed_as?.name])

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>AMC plans</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Maintenance plan templates offerings can include and customers can choose from.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && (
            <Link className="btn" to="/amc/plans/new">+ New plan</Link>
          )}
        </div>
      </div>

      <ErrorBanner error={error} onRetry={reload} />

      <div className="toolbar">
        <SearchBox value={q} placeholder="Search plan name, code or coverage" immediate onChange={setQ} />
        <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="retired">Retired</option>
        </select>
      </div>

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Plan</th>
              <th>Coverage</th>
              <th>Price rule</th>
              <th>Term</th>
              <th>Offerings using</th>
              <th>Active AMCs</th>
              <th>Version</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data ? (
              <TableSkeleton cols={8} />
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={8} className="center-note">
                  {q ? `No plans match “${q}”.` : 'No AMC plans yet.'}
                </td>
              </tr>
            ) : (
              shown.map((p) => (
                <tr key={p.id} onClick={() => navigate(`/amc/plans/${p.id}`)}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.name}</div>
                    <div className="muted small mono">{p.code}</div>
                  </td>
                  <td>{String(p.terms?.coverage_type || '—').replace(/_/g, ' ')}</td>
                  <td>{pricingRuleSummary(p.terms, currency)}</td>
                  <td>{p.terms?.term_months ?? 12} mo</td>
                  <td>{p.used_by_offerings}</td>
                  <td>{p.active_amcs}</td>
                  <td className="mono small">v{p.current_version}</td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
