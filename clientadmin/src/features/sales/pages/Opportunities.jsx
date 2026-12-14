import { useState } from 'react'
import RecordLink from '@/shared/components/RecordLink.jsx'
import { Link, useNavigate } from 'react-router-dom'
import { opportunitiesApi } from '@/features/sales/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import useOwners from '@/features/customers/useOwners.js'
import ListFilters, { EMPTY_FILTERS, rangeDates } from '@/features/customers/components/ListFilters.jsx'
import { formatMoney } from '@/features/customers/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import { SALESPERSON_LABEL, STAGES, humanize } from '@/features/sales/utils.js'

export default function Opportunities() {
  const { user: me } = useAuth()
  const navigate = useNavigate()
  const { orgId, activeOrg } = useActiveOrg()
  const { ownerName, owners } = useOwners(orgId)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const closing = rangeDates(filters.range, filters.from, filters.to)

  const [stage, setStage] = useState('')
  const paging = useNumberedPaging()
  const { page: pageNo, limit: pageLimit } = paging

  const { data, error, loading, refreshing, reload } = useQuery(
    ['opportunities', orgId, { pageNo, pageLimit, stage, q: filters.q, client: filters.customer, owner: filters.owner, ...closing }],
    ({ signal }) =>
      opportunitiesApi.list(
        orgId,
        { limit: pageLimit, page: pageNo, stage, q: filters.q, client_id: filters.customer, owner_user_id: filters.owner, expected_close_from: closing.from, expected_close_to: closing.to },
        { signal },
      ),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const opportunities = data?.data ?? []

  function resetPaging() {
    paging.reset()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Opportunities</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Deals in progress for {activeOrg ? `“${activeOrg.name}”` : 'this company'}. They come from qualified leads and
            are won when the customer accepts a quotation, or are started for a customer you already have.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={resetPaging} />
          {hasAccess(me, ACCESS.manageOpportunities) && <Link className="btn" to="/opportunities/new">+ New opportunity</Link>}
        </div>
      </div>

      <div className="version-tabs">
        {['', ...STAGES].map((s) => (
          <button
            key={s || 'all'}
            type="button"
            className={`version-tab${stage === s ? ' active' : ''}`}
            onClick={() => {
              resetPaging()
              setStage(s)
            }}
          >
            {s ? humanize(s) : 'All'}
          </button>
        ))}
      </div>

      <ListFilters orgId={orgId} owners={owners} dateLabel="Expected close" search="Search name or customer" value={filters} onChange={(f) => { resetPaging(); setFilters(f) }} />
      <ErrorBanner error={error} onRetry={reload} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Opportunity</th>
              <th>Customer</th>
              <th>Stage</th>
              <th>Value</th>
              <th>Close by</th>
              <th>{SALESPERSON_LABEL}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={6} />
            ) : opportunities.length === 0 ? (
              <tr><td colSpan={6} className="center-note">{hasAccess(me, ACCESS.manageOpportunities) ? 'No opportunities found. A qualified lead becomes one, or use “+ New opportunity”.' : 'No opportunities found.'}</td></tr>
            ) : (
              opportunities.map((o) => (
                <tr key={o.id} onClick={() => navigate(`/opportunities/${o.id}`)}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{o.name}</div>
                    <div className="muted small mono">{o.code}</div>
                  </td>
                  <td><RecordLink kind="customer" id={o.client.id}>{o.client.name}</RecordLink></td>
                  <td>
                    <StatusBadge status={o.stage} />
                    <div className="muted small">{o.probability}%</div>
                  </td>
                  {/* Left blank when made: the main quotation fills it in. */}
                  <td>{Number(o.expected_value?.amount) > 0 ? formatMoney(o.expected_value) : <span className="muted">Not set yet</span>}</td>
                  <td>{formatDate(o.expected_close_date)}</td>
                  <td>{ownerName(o.owner.id) || <span className="muted">—</span>}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(data)} disabled={loading || refreshing} />
    </div>
  )
}
