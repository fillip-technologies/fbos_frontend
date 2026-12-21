import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { subscriptionsApi } from '@/features/recurring/api.js'
import { billingLabel, periodLabel, renewalBadge, sourceLabel, STATUS_LABELS } from '@/features/recurring/rules.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const SOURCE_TABS = [
  { key: '', label: 'All' },
  { key: 'manual', label: 'Manual' },
  { key: 'client_service', label: 'Client service' },
  { key: 'contract_term', label: 'Contract' },
]

export default function Subscriptions() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageSubscriptions)
  const canBills = hasAccess(user, ACCESS.bills)
  const [searchParams, setSearchParams] = useSearchParams()
  const paging = useNumberedPaging()

  const source = searchParams.get('source') || ''
  const [status, setStatus] = useState('')
  const [billing, setBilling] = useState('')
  const [renewalWithin, setRenewalWithin] = useState('')
  const [q, setQ] = useState('')

  function setSource(next) {
    const p = new URLSearchParams(searchParams)
    if (next) p.set('source', next)
    else p.delete('source')
    setSearchParams(p)
    paging.reset()
  }

  const params = {
    page: paging.page,
    limit: paging.limit,
    ...(source ? { source } : {}),
    ...(status ? { status } : {}),
    ...(billing ? { billing } : {}),
    ...(renewalWithin ? { renewal_within: Number(renewalWithin) } : {}),
    ...(q.trim() ? { q: q.trim() } : {}),
  }

  const query = useQuery(
    ['subscriptions', orgId, params],
    ({ signal }) => subscriptionsApi.list(orgId, params, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = query.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Subscriptions</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Everything recurring your customers pay for — retainers, AMCs, hosting, domains and tracked services — in one register.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          <Link className="btn secondary" to="/subscriptions/reports">MRR &amp; renewals</Link>
          {canBills && <Link className="btn secondary" to="/recurring-bills">Recurring bills</Link>}
          {canWrite && <Link className="btn" to="/subscriptions/new">+ New subscription</Link>}
        </div>
      </div>

      <div className="panel">
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div className="tabs" role="tablist">
            {SOURCE_TABS.map((t) => (
              <button
                key={t.key || 'all'}
                type="button"
                role="tab"
                aria-selected={source === t.key}
                className={`tab${source === t.key ? ' active' : ''}`}
                onClick={() => setSource(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="row-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
            <select value={status} onChange={(e) => { setStatus(e.target.value); paging.reset() }} aria-label="Status">
              <option value="">All statuses</option>
              {Object.entries(STATUS_LABELS).filter(([k]) => k !== 'ended').map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select value={billing} onChange={(e) => { setBilling(e.target.value); paging.reset() }} aria-label="Billing">
              <option value="">All billing</option>
              <option value="invoice">Invoiced here</option>
              <option value="contract">Billed by contract</option>
              <option value="none">Tracked only</option>
            </select>
            <select value={renewalWithin} onChange={(e) => { setRenewalWithin(e.target.value); paging.reset() }} aria-label="Renewal window">
              <option value="">Any renewal date</option>
              <option value="7">Renewing in 7d</option>
              <option value="30">Renewing in 30d</option>
              <option value="90">Renewing in 90d</option>
            </select>
            <SearchBox value={q} onChange={(val) => { setQ(val); paging.reset() }} placeholder="Search name, ref or category…" />
          </div>
        </div>

        <ErrorBanner error={query.error} onRetry={query.reload} />
        {query.loading && !rows.length ? (
          <TableSkeleton rows={6} cols={7} />
        ) : rows.length === 0 ? (
          <p className="muted" style={{ padding: '24px 0', textAlign: 'center' }}>No subscriptions match these filters.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Customer</th>
                  <th>Source</th>
                  <th>Billing</th>
                  <th>Period</th>
                  <th>MRR</th>
                  <th>Renewal</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const badge = renewalBadge(s.renewal_date || s.end_date)
                  return (
                    <tr key={s.id}>
                      <td>
                        <Link to={`/subscriptions/${s.id}`} style={{ fontWeight: 500 }}>{s.name}</Link>
                        {s.category && <div className="muted small">{s.category}</div>}
                      </td>
                      <td>
                        <Link to={`/customers/${s.customer_id}`}>{s.customer_name || s.customer_id}</Link>
                      </td>
                      <td>
                        {s.source === 'contract_term' && s.contract_id ? (
                          <Link className="badge" to={`/contracts/${s.contract_id}`}>{sourceLabel(s.source)}</Link>
                        ) : (
                          <span className="badge muted">{sourceLabel(s.source)}</span>
                        )}
                      </td>
                      <td className="small">{billingLabel(s.billing)}</td>
                      <td className="small">{periodLabel(s.period)}</td>
                      <td className="mono">{s.billing === 'none' ? '—' : money(s.monthly_value, s.currency)}</td>
                      <td>
                        {s.renewal_date || s.end_date ? (
                          <div>
                            <div className="mono small">{s.renewal_date || s.end_date}</div>
                            {badge && <span className={`badge ${badge.tone}`}>{badge.label}</span>}
                          </div>
                        ) : '—'}
                      </td>
                      <td><StatusBadge status={s.status} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager {...paging.pagerProps(query.data)} disabled={query.loading} />
      </div>
    </div>
  )
}
