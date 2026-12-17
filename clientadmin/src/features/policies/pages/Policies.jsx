import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { policiesApi } from '@/features/policies/api.js'
import PolicyFormDialog from '@/features/policies/components/PolicyFormDialog.jsx'
import { canAcknowledgePolicy, canManagePolicies, isReviewOverdue, previousDayIso } from '@/features/policies/policies.js'
import '@/features/policies/policies.css'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

export default function Policies() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = canManagePolicies(user)

  const [kind, setKind] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [reviewOverdue, setReviewOverdue] = useState(false)
  const [dialog, setDialog] = useState(null) // { mode: 'create' | 'edit' | 'new-version', policy?: object }
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const paging = useCursorPaging(25)
  const today = todayIso()
  const overdueBefore = reviewOverdue ? previousDayIso(today) : undefined

  const list = useQuery(
    ['policies', orgId, kind, statusFilter, search, reviewOverdue, paging.limit, paging.cursor],
    (o) =>
      policiesApi.list(
        orgId,
        {
          kind: kind || undefined,
          status: statusFilter || undefined,
          review_due_before: overdueBefore,
          q: search.trim() || undefined,
          limit: paging.limit,
          cursor: paging.cursor,
        },
        o,
      ),
    { enabled: Boolean(orgId), keepPrevious: true },
  )

  const rows = list.data?.data ?? []

  async function runAction(id, fn) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      invalidate(['policies', orgId])
      invalidate(['policy-detail', orgId, id])
      invalidate(['policy-ack-status', orgId, id])
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Policies & SOPs</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Controlled company policies and standard operating procedures with versioning and staff acknowledgements.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && (
            <button type="button" className="btn" onClick={() => setDialog({ mode: 'create' })}>
              + New policy / SOP
            </button>
          )}
        </div>
      </div>

      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <input
          type="search"
          placeholder="Search code or title"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            paging.reset()
          }}
        />
        <select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value)
            paging.reset()
          }}
          aria-label="Filter kind"
        >
          <option value="">All kinds</option>
          <option value="policy">Policies</option>
          <option value="sop">SOPs</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value)
            paging.reset()
          }}
          aria-label="Filter status"
        >
          <option value="">{canManage ? 'All statuses' : 'Active & my drafts'}</option>
          <option value="active">Active</option>
          {canManage && <option value="draft">Draft</option>}
          <option value="retired">Retired</option>
        </select>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={reviewOverdue}
            onChange={(e) => {
              setReviewOverdue(e.target.checked)
              paging.reset()
            }}
          />
          Review overdue
        </label>
      </div>

      <ErrorBanner error={error || list.error} onRetry={list.reload} />

      <div className={`panel${list.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Policy / SOP</th>
              <th>Kind</th>
              <th>Version</th>
              <th>Review by</th>
              <th>Status</th>
              <th>Acknowledgements</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {list.loading ? (
              <TableSkeleton cols={7} rows={4} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="center-note">No policies or SOPs match these filters.</td>
              </tr>
            ) : (
              rows.map((p) => {
                const overdue = isReviewOverdue(p, today)
                const quickAck =
                  hasAccess(user, ACCESS.acknowledgePolicies) &&
                  canAcknowledgePolicy(p, user)
                return (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/policies/${p.id}`} style={{ fontWeight: 600 }}>
                        {p.title}
                      </Link>
                      <div className="muted small mono">
                        {p.code}
                        {p.category ? ` · ${p.category}` : ''}
                        {(p.steps?.length ?? 0) > 0 ? ` · ${p.steps.length} steps` : ''}
                      </div>
                    </td>
                    <td>{String(p.kind || 'policy').toUpperCase()}</td>
                    <td className="mono">v{p.version_no}</td>
                    <td className={`small ${overdue ? 'overdue' : 'muted'}`}>
                      {p.review_by ? formatDate(p.review_by) : '—'}
                      {overdue ? ' · overdue' : ''}
                    </td>
                    <td>
                      <StatusBadge
                        status={p.status === 'active' ? 'active' : p.status === 'retired' ? 'inactive' : 'draft'}
                        label={p.status}
                      />
                    </td>
                    <td className="small">
                      {p.acknowledgement_count}
                      {p.acknowledged_by_me && <span className="muted"> · Acknowledged by you</span>}
                      {!p.acknowledged_by_me && p.acknowledgement_required && p.status === 'active' && (
                        <span className="muted"> · Required</span>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        {!quickAck && <Link className="btn secondary small-btn" to={`/policies/${p.id}`}>Read</Link>}
                        {canManage && p.status !== 'retired' && (
                          <>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              onClick={() => setDialog({ mode: 'edit', policy: p })}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              onClick={() => setDialog({ mode: 'new-version', policy: p })}
                            >
                              New version
                            </button>
                          </>
                        )}
                        {/* Sign-off says "I have read this": it is given on the reading view, not from the list. */}
                        {quickAck && (
                          <Link className="btn small-btn" to={`/policies/${p.id}`}>
                            Read & acknowledge
                          </Link>
                        )}
                        {canManage && p.status === 'draft' && (
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            disabled={busyId === p.id}
                            onClick={() => runAction(p.id, () => policiesApi.publish(orgId, p.id))}
                          >
                            Publish
                          </button>
                        )}
                        {canManage && p.status === 'active' && (
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            disabled={busyId === p.id}
                            onClick={() => runAction(p.id, () => policiesApi.retire(orgId, p.id))}
                          >
                            Retire
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(list.data)} disabled={list.refreshing} />

      {dialog && (
        <PolicyFormDialog
          orgId={orgId}
          mode={dialog.mode}
          policyId={dialog.policy?.id}
          initialPolicy={dialog.policy}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null)
            invalidate(['policies', orgId])
            if (saved?.id) invalidate(['policy-detail', orgId, saved.id])
          }}
        />
      )}
    </div>
  )
}
