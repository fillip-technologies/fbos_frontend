import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { recurringBillsApi } from '@/features/recurring/api.js'
import { periodLabel, STATUS_LABELS } from '@/features/recurring/rules.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function RecurringBills() {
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

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Recurring bills</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Repeating vendor bills (hosting, rent, SaaS) that draft themselves each period for approval and posting.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          <Link className="btn secondary" to="/bills">Bills</Link>
          <Link className="btn secondary" to="/subscriptions">Subscriptions</Link>
          {canWrite && <Link className="btn" to="/recurring-bills/new">+ New recurring bill</Link>}
        </div>
      </div>

      <ErrorBanner error={actionError} />
      <div className="panel">
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginBottom: 12, gap: 8 }}>
          <select value={status} onChange={(e) => { setStatus(e.target.value); paging.reset() }} aria-label="Status">
            <option value="">All statuses</option>
            {['active', 'paused', 'ended'].map((k) => <option key={k} value={k}>{STATUS_LABELS[k]}</option>)}
          </select>
          <SearchBox value={q} onChange={(val) => { setQ(val); paging.reset() }} placeholder="Search name…" />
        </div>

        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && !rows.length ? (
          <TableSkeleton rows={5} cols={6} />
        ) : rows.length === 0 ? (
          <p className="muted" style={{ padding: '24px 0', textAlign: 'center' }}>No recurring bills yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Vendor</th>
                  <th>Period</th>
                  <th>Amount</th>
                  <th>Next bill date</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((rb) => (
                  <tr key={rb.id}>
                    <td>
                      <Link to={`/recurring-bills/${rb.id}/edit`} style={{ fontWeight: 500 }}>{rb.name}</Link>
                    </td>
                    <td>{rb.vendor_name || rb.vendor_id}</td>
                    <td className="small">{periodLabel(rb.period)}</td>
                    <td className="mono">{money(rb.period_amount, rb.currency)}</td>
                    <td className="mono small">{rb.next_bill_date || '—'}</td>
                    <td><StatusBadge status={rb.status} /></td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canWrite && rb.status !== 'ended' && (
                        <>
                          <button
                            type="button"
                            className="btn-link"
                            disabled={busyId === rb.id}
                            onClick={() => runAction(rb.id, () => recurringBillsApi.runNow(orgId, rb.id, {}))}
                          >
                            Run now
                          </button>
                          {' · '}
                          {rb.status === 'active' ? (
                            <button
                              type="button"
                              className="btn-link"
                              disabled={busyId === rb.id}
                              onClick={() => runAction(rb.id, () => recurringBillsApi.pause(orgId, rb.id))}
                            >
                              Pause
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn-link"
                              disabled={busyId === rb.id}
                              onClick={() => runAction(rb.id, () => recurringBillsApi.resume(orgId, rb.id))}
                            >
                              Resume
                            </button>
                          )}
                          {' · '}
                          <button
                            type="button"
                            className="btn-link danger"
                            disabled={busyId === rb.id}
                            onClick={() => {
                              if (!window.confirm(`End recurring bill "${rb.name}"?`)) return
                              runAction(rb.id, () => recurringBillsApi.end(orgId, rb.id, {}))
                            }}
                          >
                            End
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager {...paging.pagerProps(query.data)} disabled={query.loading} />
      </div>
    </div>
  )
}
