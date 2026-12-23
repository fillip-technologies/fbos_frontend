import { useNavigate } from 'react-router-dom'
import { ledgerApi } from '@/features/finance/api.js'
import EntryDecision from '@/features/finance/components/books/EntryDecision.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate } from '@/shared/utils/format.js'

// Manual entries waiting for a second person. None of them is in any balance yet.
export default function Approvals() {
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()
  const paging = useNumberedPaging()
  const query = { status: 'pending', page: paging.page, limit: paging.limit }
  const list = useQuery(['finance-journal', orgId, query], ({ signal }) => ledgerApi.entries(orgId, query, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true })
  const rows = list.data?.data ?? []

  return (
    <>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <div className={`panel${list.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th>Date</th><th>Why</th><th style={{ textAlign: 'right' }}>Amount</th><th aria-label="Decide" /></tr>
          </thead>
          <tbody>
            {list.loading ? <TableSkeleton cols={4} /> : rows.length === 0 ? (
              <tr><td colSpan={4} className="center-note">Nothing is waiting for approval.</td></tr>
            ) : rows.map((e) => (
              <tr key={e.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/books/entries/${e.id}`)}>
                <td>{formatDate(e.entry_date)}</td>
                <td>{e.memo}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(e.total, e.currency)}</td>
                <td><EntryDecision orgId={orgId} entry={e} onDone={list.reload} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(list.data)} disabled={list.loading || list.refreshing} />
    </>
  )
}
