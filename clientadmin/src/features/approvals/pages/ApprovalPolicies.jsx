import { useState } from 'react'
import { Link } from 'react-router-dom'
import { approvalPoliciesApi } from '@/features/approvals/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const DEFAULT_STEPS = [
  {
    seq: 1,
    name: 'Unit head',
    mode: 'sequential',
    approver_selector: { kind: 'unit_head', fallback: { kind: 'permission_pool', permission: 'finance.expense.approve' } },
    quorum: 'any',
    min_approvals: 1,
    allow_delegation: true,
  },
]

function summarizeSelector(selector) {
  if (!selector || typeof selector !== 'object') return '—'
  const base = selector.kind === 'permission_pool'
    ? `Pool (${selector.permission})`
    : selector.kind === 'context_users'
      ? `Named (${selector.key})`
      : selector.kind?.replace(/_/g, ' ') || 'Custom'
  return selector.fallback ? `${base} → ${summarizeSelector(selector.fallback)}` : base
}

export default function ApprovalPolicies() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(me, ACCESS.manageApprovalPolicies)

  const { data, error: loadError, loading, reload } = useQuery(
    ['approval-policies', orgId],
    ({ signal }) => approvalPoliciesApi.list(orgId, {}, { signal }),
    { enabled: Boolean(orgId) },
  )

  const [showForm, setShowForm] = useState(false)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [subjectType, setSubjectType] = useState('finance.expense')
  const [requestType, setRequestType] = useState('expense')
  const [versionNo, setVersionNo] = useState(1)
  const [priority, setPriority] = useState(10)
  const [statusVal, setStatusVal] = useState('active')
  const [conditionJson, setConditionJson] = useState('{}')
  const [stepsJson, setStepsJson] = useState(JSON.stringify(DEFAULT_STEPS, null, 2))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')

  const policies = data?.data ?? []

  function startNewVersion(p) {
    setCode(p.code)
    setName(p.name)
    setSubjectType(p.subject_type)
    setRequestType(p.request_type)
    setVersionNo(Number(p.version_no || 0) + 1)
    setPriority(p.priority)
    setStatusVal('active')
    setConditionJson(JSON.stringify(p.condition || {}, null, 2))
    setStepsJson(
      JSON.stringify(
        (p.steps || []).map((s) => ({
          seq: s.seq,
          name: s.name,
          mode: s.mode,
          approver_selector: s.approver_selector,
          quorum: s.quorum,
          min_approvals: 1,
          skip_condition: s.skip_condition ?? null,
          allow_delegation: true,
        })),
        null,
        2,
      ),
    )
    setShowForm(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    setError(null)
    setNotice('')
    let parsedCond
    let parsedSteps
    try {
      parsedCond = JSON.parse(conditionJson || '{}')
      parsedSteps = JSON.parse(stepsJson || '[]')
    } catch {
      setError({ message: 'Condition and Steps must be valid JSON.' })
      return
    }
    setBusy(true)
    try {
      await approvalPoliciesApi.create(orgId, {
        code: code.trim(),
        name: name.trim(),
        subject_type: subjectType.trim(),
        request_type: requestType.trim(),
        condition: parsedCond,
        priority: Number(priority),
        version_no: Number(versionNo),
        status: statusVal,
        steps: parsedSteps,
      })
      setShowForm(false)
      setNotice(`Saved policy "${name.trim()}" v${versionNo}.`)
      invalidate(['approval-policies', orgId])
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
          <h1>Approval Policies</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Routing steps, limits and approver pools enforced across Growth Management.
          </p>
        </div>
        <div className="row-actions" style={{ margin: 0 }}>
          <Link className="btn secondary small-btn" to="/approvals">← Approval Dashboard</Link>
          {canManage && (
            <button type="button" className="btn small-btn" onClick={() => setShowForm((s) => !s)}>
              {showForm ? 'Close form' : 'New policy / version'}
            </button>
          )}
        </div>
      </div>

      {notice && <div className="alert success">{notice}</div>}
      <ErrorBanner error={error || loadError} onRetry={loadError ? reload : undefined} />

      {showForm && canManage && (
        <form className="panel" onSubmit={handleSave} style={{ marginBottom: 18 }}>
          <h2 style={{ marginTop: 0, fontSize: 16 }}>Create or version policy</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="pol-code">Code *</label>
              <input id="pol-code" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. expense-default" />
            </div>
            <div className="field">
              <label htmlFor="pol-name">Name *</label>
              <input id="pol-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Expense approval" />
            </div>
            <div className="field">
              <label htmlFor="pol-sub">Subject type *</label>
              <input id="pol-sub" required value={subjectType} onChange={(e) => setSubjectType(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pol-req">Request type *</label>
              <input id="pol-req" required value={requestType} onChange={(e) => setRequestType(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pol-ver">Version #</label>
              <input id="pol-ver" type="number" min="1" required value={versionNo} onChange={(e) => setVersionNo(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pol-prio">Priority</label>
              <input id="pol-prio" type="number" required value={priority} onChange={(e) => setPriority(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pol-status">Status</label>
              <select id="pol-status" value={statusVal} onChange={(e) => setStatusVal(e.target.value)}>
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="retired">Retired</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="pol-cond">Match condition (JSON Logic)</label>
            <textarea id="pol-cond" rows={3} className="mono" value={conditionJson} onChange={(e) => setConditionJson(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pol-steps">Steps (JSON array)</label>
            <textarea id="pol-steps" rows={8} className="mono" value={stepsJson} onChange={(e) => setStepsJson(e.target.value)} />
          </div>
          <div className="row-actions">
            <button className="btn" type="submit" disabled={busy} aria-busy={busy}>Save policy</button>
            <button type="button" className="btn secondary" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      {loading ? (
        <PanelSkeleton />
      ) : policies.length === 0 ? (
        <div className="panel center-note">No custom policies yet. Default policies are created automatically on first request.</div>
      ) : (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Policy</th>
                <th>Subject / Kind</th>
                <th>Version</th>
                <th>Steps</th>
                <th>Condition</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {policies.map((p) => (
                <tr key={`${p.code}-${p.version_no}`}>
                  <td>
                    <strong>{p.name}</strong>
                    <div className="muted small mono">{p.code}</div>
                  </td>
                  <td className="mono small">{p.subject_type} · {p.request_type}</td>
                  <td>
                    v{p.version_no} <StatusBadge status={p.status} />
                  </td>
                  <td className="small">
                    {(p.steps || []).map((s) => (
                      <div key={s.seq}>
                        <strong>{s.seq}. {s.name}</strong> ({s.quorum}) — {summarizeSelector(s.approver_selector)}
                      </div>
                    ))}
                  </td>
                  <td className="mono small">{JSON.stringify(p.condition || {})}</td>
                  {canManage && (
                    <td style={{ textAlign: 'right' }}>
                      <button type="button" className="btn secondary small-btn" onClick={() => startNewVersion(p)}>
                        New version
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
