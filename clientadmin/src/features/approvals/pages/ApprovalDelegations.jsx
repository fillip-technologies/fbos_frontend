import { useState } from 'react'
import { Link } from 'react-router-dom'
import { approvalDelegationsApi } from '@/features/approvals/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { usersApi } from '@/features/users/api.js'
import { formatDay } from '@/features/delivery/utils.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

const REQUEST_TYPE_OPTIONS = [
  ['leave', 'Leave requests'],
  ['expense', 'Expenses'],
  ['discount', 'Quotation discounts'],
  ['budget', 'Budgets'],
  ['kpi_target', 'KPI targets'],
  ['role_change', 'Role changes'],
]

export default function ApprovalDelegations() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const canListUsers = Boolean(orgId) && hasAccess(me, ACCESS.users)

  const { data, error: loadError, loading, reload } = useQuery(
    ['approval-delegations', orgId],
    ({ signal }) => approvalDelegationsApi.list(orgId, {}, { signal }),
    { enabled: Boolean(orgId) },
  )
  const { data: usersData } = useLookup(
    ['users', orgId, 'active-list'],
    ({ signal }) => usersApi.list(orgId, { status: 'active', limit: 100 }, { signal }),
    { enabled: canListUsers },
  )

  const today = new Date().toISOString().slice(0, 10)
  const nextWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10)
  const [toUserId, setToUserId] = useState('')
  const [selectedTypes, setSelectedTypes] = useState([])
  const [validFrom, setValidFrom] = useState(today)
  const [validTo, setValidTo] = useState(nextWeek)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')

  const users = (usersData?.data ?? []).filter((u) => u.id !== me?.id)
  const delegations = data?.data ?? []

  function toggleType(code) {
    setSelectedTypes((prev) => (prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]))
  }

  async function handleCreate(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      await approvalDelegationsApi.create(orgId, {
        to_user_id: toUserId.trim(),
        request_types: selectedTypes.length ? selectedTypes : null,
        valid_from: `${validFrom}T00:00:00Z`,
        valid_to: `${validTo}T23:59:59Z`,
        reason: reason.trim(),
      })
      setReason('')
      setNotice('Delegation saved.')
      invalidate(['approval-delegations', orgId])
      invalidate(['attention', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function endDelegation(d) {
    if (!window.confirm('End this approval delegation now?')) return
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      await approvalDelegationsApi.remove(orgId, d.id)
      setNotice('Delegation ended.')
      invalidate(['approval-delegations', orgId])
      invalidate(['attention', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Approval Delegations</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Let a colleague decide your approval steps while you are away.
          </p>
        </div>
        <div className="row-actions" style={{ margin: 0 }}>
          <Link className="btn secondary small-btn" to="/approvals">← Approval Dashboard</Link>
        </div>
      </div>

      {notice && <div className="alert success">{notice}</div>}
      <ErrorBanner error={error || loadError} onRetry={loadError ? reload : undefined} />

      <form className="panel" onSubmit={handleCreate} style={{ marginBottom: 18 }}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>New delegation</h2>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="del-user">Delegate to *</label>
            {canListUsers ? (
              <SearchableSelect id="del-user" required searchPlaceholder="Search people…" value={toUserId} onChange={(e) => setToUserId(e.target.value)}>
                <option value="">Choose a person…</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                ))}
              </SearchableSelect>
            ) : (
              <input
                id="del-user"
                required
                placeholder="Colleague user UUID"
                value={toUserId}
                onChange={(e) => setToUserId(e.target.value)}
              />
            )}
          </div>
          <div className="field">
            <label htmlFor="del-reason">Reason *</label>
            <input
              id="del-reason"
              required
              maxLength={255}
              placeholder="e.g. Out of office this week"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="del-from">From date *</label>
            <input id="del-from" type="date" required value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="del-to">Until date *</label>
            <input id="del-to" type="date" required min={validFrom} value={validTo} onChange={(e) => setValidTo(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label>Kinds to delegate (leave all unchecked for everything)</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {REQUEST_TYPE_OPTIONS.map(([code, label]) => (
              <label key={code} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
                <input type="checkbox" checked={selectedTypes.includes(code)} onChange={() => toggleType(code)} />
                {label}
              </label>
            ))}
          </div>
        </div>
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>Create delegation</button>
      </form>

      {loading ? (
        <PanelSkeleton />
      ) : delegations.length === 0 ? (
        <div className="panel center-note">No active delegations configured.</div>
      ) : (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Delegate</th>
                <th>Scope</th>
                <th>Dates</th>
                <th>Reason</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {delegations.map((d) => (
                <tr key={d.id}>
                  <td>{d.to_user?.name || d.to_user?.id}</td>
                  <td>{d.request_types?.includes('*') || !d.request_types?.length ? 'All approvals' : d.request_types.join(', ')}</td>
                  <td>{formatDay(d.valid_from)} → {formatDay(d.valid_to)}</td>
                  <td>{d.reason || '—'}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" className="btn danger-outline small-btn" disabled={busy} onClick={() => endDelegation(d)}>
                      End
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
