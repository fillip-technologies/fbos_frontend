import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { capacityApi } from '@/features/management/api.js'
import { ALLOCATION_STATUS, hours, percent, personName, thisMonth } from '@/features/management/utils.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

// How much time people have, how much is booked, and who has none booked.
export default function Capacity() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const initial = thisMonth()
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [unitId, setUnitId] = useState('')
  const canReadCapacity = hasAccess(user, { permissions: ['management.capacity.read'] })
  const canReadAllocations = hasAccess(user, ACCESS.allocations)

  const units = useLookup(
    ['org-units', orgId, 'all'],
    ({ signal }) => orgUnitsApi.listAll(orgId, { signal }),
    { enabled: Boolean(orgId && hasAccess(user, ACCESS.orgUnits)) },
  )
  const summary = useQuery(
    ['mgmt-capacity-summary', orgId, from, to, unitId],
    ({ signal }) => capacityApi.summary(orgId, { from, to, unit_id: unitId || undefined }, { signal }),
    { enabled: Boolean(orgId && canReadCapacity && from && to && from <= to), keepPrevious: true },
  )
  const utilization = useQuery(['mgmt-utilization', orgId, from, to], ({ signal }) => capacityApi.utilization(orgId, { from, to }, { signal }), {
    enabled: Boolean(orgId && canReadCapacity && from && to && from <= to),
    keepPrevious: true,
  })
  const bench = useQuery(['mgmt-bench', orgId], ({ signal }) => capacityApi.bench(orgId, {}, { signal }), { enabled: Boolean(orgId && canReadCapacity) })
  const allocations = useQuery(
    ['mgmt-allocations', orgId],
    ({ signal }) => capacityApi.allocations(orgId, { limit: 50 }, { signal }),
    { enabled: Boolean(orgId && canReadAllocations) },
  )
  const rows = utilization.data?.data ?? []
  const totals = utilization.data?.totals
  const pagedAllocations = usePageSlice(allocations.data?.data ?? [])
  const pagedUtilization = usePageSlice(rows)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Capacity</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>Working time against bookings, per person.</p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
        <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        {(units.data ?? []).length > 0 && (
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} aria-label="Scope unit">
            <option value="">Whole organization</option>
            {units.data.filter((u) => u.status !== 'inactive').map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        )}
      </div>
      <ErrorBanner error={summary.error || utilization.error || bench.error || allocations.error} onRetry={utilization.reload} />

      {summary.data && (
        <div className="stat-row" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
          <Stat label={summary.data.unit?.name ? `${summary.data.unit.name} capacity` : 'Organization capacity'} value={hours(summary.data.capacity_minutes)} />
          <Stat label="Allocated" value={hours(summary.data.allocated_minutes)} sub={percent(summary.data.utilization_pct)} />
          <Stat label="Actual recorded" value={hours(summary.data.actual_minutes)} />
          <Stat label="Overloaded people" value={String(summary.data.overloaded_resources ?? 0)} />
        </div>
      )}

      {utilization.data && !utilization.data.actuals_available && (
        <div className="alert">Recorded time isn't available right now, so only planned utilization is shown.</div>
      )}

      {totals && (
        <div className="stat-row" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
          <Stat label="Capacity" value={hours(totals.capacity_minutes)} />
          <Stat label="Booked" value={hours(totals.allocated_minutes)} sub={percent(totals.planned_pct)} />
          <Stat label="Recorded" value={hours(totals.recorded_minutes)} sub={percent(totals.total_pct)} />
          <Stat label="Billable" value={percent(totals.billable_pct)} />
        </div>
      )}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Person</th><th>Capacity</th><th>Booked</th><th>Planned</th><th>Recorded</th><th>Billable</th><th>Productive</th></tr></thead>
          <tbody>
            {utilization.loading ? <TableSkeleton cols={7} /> : rows.length === 0 ? (
              <tr><td colSpan={7} className="center-note">No resources in this window.</td></tr>
            ) : pagedUtilization.rows.map((r) => (
              <tr key={r.resource_id}>
                <td>{personName(r.user)}</td>
                <td>{hours(r.capacity_minutes)}</td>
                <td>{hours(r.allocated_minutes)}</td>
                <td>{percent(r.planned_pct)}</td>
                <td>{hours(r.recorded_minutes)}</td>
                <td>{percent(r.billable_pct)}</td>
                <td>{percent(r.productive_pct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pagedUtilization.pagerProps} />

      <h2 style={{ marginTop: 24 }}>Bench</h2>
      <p className="muted small">People with no confirmed booking for the next ten working days{bench.data ? ` (from ${formatDate(bench.data.as_of)})` : ''}.</p>
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Person</th><th>Unit</th><th>Soft booked</th><th>Next confirmed booking</th></tr></thead>
          <tbody>
            {bench.loading ? <TableSkeleton cols={4} rows={3} /> : (bench.data?.data ?? []).length === 0 ? (
              <tr><td colSpan={4} className="center-note">Nobody is on the bench.</td></tr>
            ) : bench.data.data.map((r) => (
              <tr key={r.resource_id}>
                <td>{personName(r.user)}</td>
                <td>{r.unit?.name || <span className="muted">—</span>}</td>
                <td>{r.soft_booked ? <StatusBadge status="proposed" label="Yes" /> : 'No'}</td>
                <td>{formatDate(r.next_confirmed_start)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {summary.data?.by_skill?.length > 0 && (
        <>
          <h2 style={{ marginTop: 24 }}>Capacity by skill</h2>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Skill</th><th>Capacity</th><th>Allocated</th></tr></thead>
              <tbody>
                {summary.data.by_skill.map((s) => (
                  <tr key={s.skill}>
                    <td>{s.skill}</td>
                    <td>{hours(s.capacity_minutes)}</td>
                    <td>{hours(s.allocated_minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {canReadAllocations && (
        <>
          <h2 style={{ marginTop: 24 }}>Recent bookings & allocations</h2>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Person</th><th>Subject</th><th>Dates</th><th>Daily</th><th>Status</th></tr></thead>
              <tbody>
                {allocations.loading ? (
                  <TableSkeleton cols={5} rows={3} />
                ) : (allocations.data?.data ?? []).length === 0 ? (
                  <tr><td colSpan={5} className="center-note">No resource allocations recorded yet.</td></tr>
                ) : (
                  pagedAllocations.rows.map((a) => (
                    <tr key={a.id}>
                      <td>{personName(a.resource?.user)}</td>
                      <td className="small">{a.subject?.label || `${a.subject?.type || 'work'} (${a.subject?.id?.slice(0, 8) || '—'})`}</td>
                      <td className="small">{formatDate(a.start_date)} – {formatDate(a.end_date)}</td>
                      <td>{hours(a.minutes_per_day)}</td>
                      <td><StatusBadge status={a.status === 'confirmed' ? 'active' : a.status === 'cancelled' ? 'cancelled' : 'proposed'} label={ALLOCATION_STATUS[a.status] || a.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pager {...pagedAllocations.pagerProps} />
        </>
      )}
    </div>
  )
}

function Stat({ label, value, sub }) {
  return (
    <div className="panel" style={{ minWidth: 140 }}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}
