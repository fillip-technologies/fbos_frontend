import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { amcPlansApi, amcsApi } from '@/features/amc/api.js'
import { AMC_STATUS_LABELS } from '@/features/amc/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { customersApi } from '@/features/customers/api.js'
import { formatMoney } from '@/features/customers/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import { formatDate } from '@/shared/utils/format.js'

const STATUS_OPTIONS = Object.keys(AMC_STATUS_LABELS)

export default function Amcs() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') || ''
  const planId = params.get('plan_id') || ''
  const clientId = params.get('client_id') || ''
  const endingWithinDays = params.get('ending_within_days') || ''
  const [q, setQ] = useState(params.get('q') || '')
  const [cursor, setCursor] = useState(null)

  const canReadCustomers = hasAccess(user, ACCESS.customers)
  const canReadPlans = hasAccess(user, ACCESS.amcPlansRead)

  const { data: plans } = useLookup(
    ['amc-plans', orgId, ''],
    ({ signal }) => amcPlansApi.listAll(orgId, {}, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadPlans) },
  )
  const { data: customers } = useLookup(
    ['customers', orgId, 'all'],
    ({ signal }) => customersApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadCustomers) },
  )

  const { data, error, loading, reload } = useQuery(
    ['amcs', orgId, status, planId, clientId, endingWithinDays, q, cursor],
    ({ signal }) =>
      amcsApi.list(
        orgId,
        {
          limit: 25,
          cursor: cursor || undefined,
          status: status || undefined,
          plan_id: planId || undefined,
          client_id: clientId || undefined,
          ending_within_days: endingWithinDays || undefined,
          q: q.trim() || undefined,
        },
        { signal },
      ),
    { enabled: Boolean(orgId) },
  )

  const rows = data?.data || []

  function setFilter(patch) {
    setCursor(null)
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>AMCs</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Every customer’s maintenance contract: what it covers, what has been used and when it renews.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => setCursor(null)} />
          <Link className="btn secondary" to="/amc/declined">Customers without AMC</Link>
        </div>
      </div>

      <ErrorBanner error={error} onRetry={reload} />

      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        <SearchBox
          value={q}
          placeholder="Search AMC no, customer or plan"
          onChange={(val) => {
            setQ(val)
            setFilter({ q: val })
          }}
        />
        <select aria-label="Filter by status" value={status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{AMC_STATUS_LABELS[s]}</option>
          ))}
        </select>
        {canReadPlans && (
          <select aria-label="Filter by plan" value={planId} onChange={(e) => setFilter({ plan_id: e.target.value })}>
            <option value="">All plans</option>
            {(plans ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        )}
        {canReadCustomers && (
          <select aria-label="Filter by customer" value={clientId} onChange={(e) => setFilter({ client_id: e.target.value })}>
            <option value="">All customers</option>
            {(customers ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        )}
        <select
          aria-label="Ending within"
          value={endingWithinDays}
          onChange={(e) => setFilter({ ending_within_days: e.target.value, status: e.target.value ? '' : status })}
        >
          <option value="">Any end date</option>
          <option value="30">Ending within 30 days</option>
          <option value="60">Ending within 60 days</option>
          <option value="90">Ending within 90 days</option>
        </select>

        <button
          type="button"
          className={`btn small ${endingWithinDays === '30' ? '' : 'secondary'}`}
          onClick={() =>
            endingWithinDays === '30'
              ? setFilter({ ending_within_days: '' })
              : setFilter({ ending_within_days: '30', status: '' })
          }
        >
          Ending soon
        </button>
        <button
          type="button"
          className={`btn small ${status === 'expired' ? '' : 'secondary'}`}
          onClick={() =>
            status === 'expired'
              ? setFilter({ status: '' })
              : setFilter({ status: 'expired', ending_within_days: '' })
          }
        >
          Expired
        </button>
      </div>

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>AMC no</th>
              <th>Customer</th>
              <th>Plan</th>
              <th>Dates</th>
              <th>Price</th>
              <th>Covered items</th>
              <th>Usage</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data ? (
              <TableSkeleton cols={8} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="center-note">No AMCs match the current filter.</td>
              </tr>
            ) : (
              rows.map((a) => (
                <tr key={a.id} onClick={() => navigate(`/amc/${a.id}`)}>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    <Link to={`/amc/${a.id}`} onClick={(e) => e.stopPropagation()}>{a.amc_no}</Link>
                  </td>
                  <td>
                    <Link to={`/customers/${a.client.id}`} onClick={(e) => e.stopPropagation()}>{a.client.name}</Link>
                  </td>
                  <td>{a.plan.name}</td>
                  <td className="small">{formatDate(a.start_date)} – {formatDate(a.end_date)}</td>
                  <td>{formatMoney(a.price)}</td>
                  <td>{a.covered_items}</td>
                  <td>
                    {a.usage_warning ? (
                      <span className="badge expiring">Near / over limit</span>
                    ) : (
                      <span className="muted small">Normal</span>
                    )}
                  </td>
                  <td><StatusBadge status={a.status} label={AMC_STATUS_LABELS[a.status]} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {(cursor || data?.page?.has_more) && (
        <div className="row-actions" style={{ marginTop: 12 }}>
          {cursor && (
            <button type="button" className="btn secondary small" onClick={() => setCursor(null)}>
              First page
            </button>
          )}
          {data?.page?.has_more && (
            <button
              type="button"
              className="btn secondary small"
              onClick={() => setCursor(data.page.next_cursor)}
            >
              Next page
            </button>
          )}
        </div>
      )}
    </div>
  )
}
