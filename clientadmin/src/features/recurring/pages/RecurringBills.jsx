import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import '@/features/payables/payables.css'
import { recurringBillsApi } from '@/features/recurring/api.js'
import { periodLabel, STATUS_LABELS } from '@/features/recurring/rules.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const STATUS_TABS = [
  ['', 'All'],
  ['active', 'Active'],
  ['paused', 'Paused'],
  ['ended', 'Ended'],
]

export default function RecurringBills() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageBills)
  const paging = useNumberedPaging()
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [actionError, setActionError] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const params = {
    page: paging.page,
    limit: paging.limit,
    ...(status ? { status } : {}),
    ...(q.trim() ? { q: q.trim() } : {}),
  }
  const query = useQuery(
    ['recurring-bills', orgId, params],
    ({ signal }) => recurringBillsApi.list(orgId, params, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = query.data?.data ?? []
  const filtered = Boolean(status || q.trim())

  async function runAction(id, fn) {
    setActionError(null)
    setBusyId(id)
    try {
      await fn()
      query.reload()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  function handleRowClick(e, rbId) {
    if (e.target.closest('a, button')) return
    navigate(`/recurring-bills/${rbId}/edit`)
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Recurring bills</h1>
          <p className="muted small pb-sub">
            Repeating vendor bills (hosting, rent, SaaS) that draft themselves each period for approval and posting.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => paging.reset()} />
          <Link className="btn secondary" to="/bills">Bills</Link>
          <Link className="btn secondary" to="/subscriptions">Subscriptions</Link>
          {canWrite && <Link className="btn" to="/recurring-bills/new">+ New recurring bill</Link>}
        </div>
      </div>

      <div className="version-tabs">
        {STATUS_TABS.map(([value, label]) => (
          <button
            key={value || 'all'}
            type="button"
            className={`version-tab${status === value ? ' active' : ''}`}
            onClick={() => { setStatus(value); paging.reset() }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="toolbar list-filters">
        <SearchBox value={q} onChange={(val) => { setQ(val); paging.reset() }} placeholder="Search name…" />
      </div>

      <ErrorBanner error={actionError || query.error} onRetry={query.reload} />

      <div className={`panel pb-table-panel${query.refreshing ? ' is-refreshing' : ''}`}>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Vendor</th>
              <th>Period</th>
              <th className="pb-num">Amount</th>
              <th>Next bill date</th>
              <th>Status</th>
              <th className="pb-num">Actions</th>
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={7} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="center-note">
                  {filtered
                    ? 'No recurring bills match these filters.'
                    : canWrite
                      ? 'No recurring bills yet. Use “+ New recurring bill” to schedule a repeating vendor bill.'
                      : 'No recurring bills yet.'}
                </td>
              </tr>
            ) : (
              rows.map((rb) => (
                <tr key={rb.id} onClick={canWrite ? (e) => handleRowClick(e, rb.id) : undefined}>
                  <td>
                    {canWrite ? <Link to={`/recurring-bills/${rb.id}/edit`}>{rb.name}</Link> : rb.name}
                  </td>
                  <td>{rb.vendor_name || rb.vendor_id}</td>
                  <td>{periodLabel(rb.period)}</td>
                  <td className="mono pb-num">{money(rb.period_amount, rb.currency)}</td>
                  <td className="pb-nowrap">{formatDate(rb.next_bill_date)}</td>
                  <td><StatusBadge status={rb.status} label={STATUS_LABELS[rb.status]} /></td>
                  <td className="pb-num">
                    {canWrite && rb.status !== 'ended' && (
                      <div className="pb-row-actions">
                        <button
                          type="button"
                          className="link-btn"
                          disabled={busyId === rb.id}
                          onClick={() => runAction(rb.id, () => recurringBillsApi.runNow(orgId, rb.id, {}))}
                        >
                          Run now
                        </button>
                        {rb.status === 'active' ? (
                          <button
                            type="button"
                            className="link-btn"
                            disabled={busyId === rb.id}
                            onClick={() => runAction(rb.id, () => recurringBillsApi.pause(orgId, rb.id))}
                          >
                            Pause
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="link-btn"
                            disabled={busyId === rb.id}
                            onClick={() => runAction(rb.id, () => recurringBillsApi.resume(orgId, rb.id))}
                          >
                            Resume
                          </button>
                        )}
                        <button
                          type="button"
                          className="link-btn danger"
                          disabled={busyId === rb.id}
                          onClick={() => {
                            if (!window.confirm(`End recurring bill "${rb.name}"?`)) return
                            runAction(rb.id, () => recurringBillsApi.end(orgId, rb.id, {}))
                          }}
                        >
                          End
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(query.data)} disabled={query.loading || query.refreshing} />
    </div>
  )
}
