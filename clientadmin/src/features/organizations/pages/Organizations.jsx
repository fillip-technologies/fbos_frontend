import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { organizationsApi } from '@/features/organizations/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatFiscalYearStart } from '@/shared/utils/format.js'

export default function Organizations() {
  const navigate = useNavigate()
  const paging = useNumberedPaging()
  const { page: pageNo, limit: pageLimit } = paging

  const { data, error, loading, refreshing, reload } = useQuery(
    ['organizations', null, { pageNo, pageLimit }],
    ({ signal }) => organizationsApi.list({ limit: pageLimit, page: pageNo }, { signal }),
    { keepPrevious: true }
  )
  const orgs = data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <h1>Companies</h1>
        <Link className="btn" to="/organizations/new">
          New organization
        </Link>
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflow: 'hidden' }}>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Code</th>
              <th>Currency</th>
              <th>Fiscal year starts</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={5} />
            ) : orgs.length === 0 ? (
              <tr><td colSpan={5} className="center-note">No companies yet.</td></tr>
            ) : (
              orgs.map((o) => (
                <tr key={o.id} onClick={() => navigate(`/organizations/${o.id}`)}>
                  <td>{o.name}</td>
                  <td className="mono">{o.code}</td>
                  <td>{o.base_currency}</td>
                  <td>{formatFiscalYearStart(o.fiscal_year_start)}</td>
                  <td><StatusBadge status={o.status} /></td>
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
