import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { complianceApi } from '@/features/compliance/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const RISK_CATEGORIES = ['operational', 'security', 'financial', 'legal', 'strategic']
const RISK_STATUSES = ['open', 'mitigating', 'accepted', 'closed']

export default function Compliance() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageCompliance)
  const [params, setParams] = useSearchParams()
  const tab = ['requirements', 'audits'].includes(params.get('tab')) ? params.get('tab') : 'risks'

  const [dialog, setDialog] = useState(null) // 'risk' | 'req' | 'audit'
  const [selectedReqId, setSelectedReqId] = useState(null)
  const [selectedAuditId, setSelectedAuditId] = useState(null)
  const [evPeriod, setEvPeriod] = useState('')
  const [obsTitle, setObsTitle] = useState('')
  const [obsFinding, setObsFinding] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)

  const summary = useQuery(['risk-summary', orgId], (o) => complianceApi.riskSummary(orgId, o), { enabled: Boolean(orgId) })
  const risks = useQuery(['risks', orgId], (o) => complianceApi.risks(orgId, {}, o), { enabled: Boolean(orgId && tab === 'risks') })
  const reqs = useQuery(['compliance-reqs', orgId], (o) => complianceApi.requirements(orgId, {}, o), { enabled: Boolean(orgId && tab === 'requirements') })
  const evidence = useQuery(['compliance-evidence', orgId, selectedReqId], (o) => complianceApi.evidence(orgId, selectedReqId, o), { enabled: Boolean(orgId && selectedReqId && tab === 'requirements') })
  const audits = useQuery(['internal-audits', orgId], (o) => complianceApi.audits(orgId, {}, o), { enabled: Boolean(orgId && tab === 'audits') })
  const auditDetail = useQuery(['internal-audit', orgId, selectedAuditId], (o) => complianceApi.getAudit(orgId, selectedAuditId, o), { enabled: Boolean(orgId && selectedAuditId && tab === 'audits') })

  const refresh = () => {
    invalidate(['risk-summary', orgId])
    invalidate(['risks', orgId])
    invalidate(['compliance-reqs', orgId])
    invalidate(['internal-audits', orgId])
    if (selectedReqId) invalidate(['compliance-evidence', orgId, selectedReqId])
    if (selectedAuditId) invalidate(['internal-audit', orgId, selectedAuditId])
  }

  async function act(id, fn) {
    setBusyId(id)
    setError(null)
    try {
      await fn()
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  const s = summary.data

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Risk, compliance & audit</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Enterprise risk register, regulatory frameworks with evidence reviews, and internal audit observations.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && tab === 'risks' && <button type="button" className="btn" onClick={() => setDialog('risk')}>+ Log risk</button>}
          {canManage && tab === 'requirements' && <button type="button" className="btn" onClick={() => setDialog('req')}>+ Requirement</button>}
          {canManage && tab === 'audits' && <button type="button" className="btn" onClick={() => setDialog('audit')}>+ Internal audit</button>}
        </div>
      </div>

      {s && (
        <div className="stat-row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <Stat label="Risks" value={s.total} sub={`${s.open_count} open`} />
          <Stat label="High score" value={s.high_risks} />
          <Stat label="Medium score" value={s.medium_risks} />
          <Stat label="Low score" value={s.low_risks} />
        </div>
      )}

      <div className="version-tabs" role="tablist" style={{ marginBottom: 16 }}>
        {[['risks', 'Risk register'], ['requirements', 'Compliance requirements'], ['audits', 'Internal audits']].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`version-tab${tab === k ? ' active' : ''}`} onClick={() => setParams(k === 'risks' ? {} : { tab: k }, { replace: true })}>
            {label}
          </button>
        ))}
      </div>

      <ErrorBanner error={error || summary.error || risks.error || reqs.error || audits.error} onRetry={refresh} />

      {tab === 'risks' && (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Risk</th><th>Category</th><th>L × I (Score)</th><th>Review by</th><th>Status</th></tr></thead>
            <tbody>
              {risks.loading ? <TableSkeleton cols={5} rows={4} /> : (risks.data?.data ?? []).length === 0 ? (
                <tr><td colSpan={5} className="center-note">No risks registered.</td></tr>
              ) : risks.data.data.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.title}</div>
                    <div className="muted small mono">{r.risk_key}</div>
                    {r.mitigation_plan && <div className="muted small">{r.mitigation_plan}</div>}
                  </td>
                  <td>{r.category}</td>
                  <td className="mono">{r.likelihood} × {r.impact} = <strong>{r.inherent_score}</strong></td>
                  <td className="small muted">{formatDate(r.review_by)}</td>
                  <td>
                    {canManage ? (
                      <select value={r.status} disabled={busyId === r.id} onChange={(e) => act(r.id, () => complianceApi.updateRisk(orgId, r.id, { status: e.target.value }))}>
                        {RISK_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                    ) : <StatusBadge status={r.status === 'closed' ? 'done' : r.status} label={r.status} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'requirements' && (
        <>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Code / Framework</th><th>Requirement</th><th>Frequency</th><th>Next due</th><th>Evidence</th><th /></tr></thead>
              <tbody>
                {reqs.loading ? <TableSkeleton cols={6} rows={4} /> : (reqs.data?.data ?? []).length === 0 ? (
                  <tr><td colSpan={6} className="center-note">No compliance requirements added.</td></tr>
                ) : reqs.data.data.map((q) => (
                  <tr key={q.id}>
                    <td><div className="mono" style={{ fontWeight: 600 }}>{q.code}</div><div className="muted small">{q.framework}</div></td>
                    <td className="small">{q.requirement}</td>
                    <td>{q.frequency}</td>
                    <td className="small muted">{formatDate(q.next_due)}</td>
                    <td className="small">{q.approved_count} / {q.evidence_count} approved</td>
                    <td><button type="button" className="btn secondary small-btn" onClick={() => setSelectedReqId(q.id === selectedReqId ? null : q.id)}>Evidence</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedReqId && (
            <div className="panel" style={{ marginTop: 16 }}>
              <h2 style={{ marginTop: 0, fontSize: 16 }}>Evidence log</h2>
              {canManage && (
                <form
                  style={{ display: 'flex', gap: 8, marginBottom: 12 }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    act('add-ev', async () => {
                      await complianceApi.addEvidence(orgId, selectedReqId, { period: evPeriod.trim() })
                      setEvPeriod('')
                    })
                  }}
                >
                  <input required placeholder="Period (e.g. Q1-2026)" value={evPeriod} onChange={(e) => setEvPeriod(e.target.value)} />
                  <button className="btn secondary small-btn" disabled={busyId === 'add-ev'}>+ Submit evidence</button>
                </form>
              )}
              <table>
                <thead><tr><th>Period</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {evidence.loading ? <TableSkeleton cols={3} rows={2} /> : (evidence.data ?? []).length === 0 ? (
                    <tr><td colSpan={3} className="center-note">No evidence items submitted yet.</td></tr>
                  ) : evidence.data.map((ev) => (
                    <tr key={ev.id}>
                      <td>{ev.period}</td>
                      <td><StatusBadge status={ev.status === 'approved' ? 'done' : ev.status === 'rejected' ? 'failed' : 'draft'} label={ev.status} /></td>
                      <td>
                        {canManage && ev.status === 'submitted' && (
                          <div className="row-actions">
                            <button type="button" className="btn small-btn" disabled={busyId === ev.id} onClick={() => act(ev.id, () => complianceApi.reviewEvidence(orgId, ev.id, 'approved'))}>Approve</button>
                            <button type="button" className="btn secondary small-btn" disabled={busyId === ev.id} onClick={() => act(ev.id, () => complianceApi.reviewEvidence(orgId, ev.id, 'rejected'))}>Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'audits' && (
        <>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Audit</th><th>Framework</th><th>Schedule</th><th>Status</th><th /></tr></thead>
              <tbody>
                {audits.loading ? <TableSkeleton cols={5} rows={3} /> : (audits.data?.data ?? []).length === 0 ? (
                  <tr><td colSpan={5} className="center-note">No internal audits scheduled.</td></tr>
                ) : audits.data.data.map((a) => (
                  <tr key={a.id}>
                    <td><div style={{ fontWeight: 600 }}>{a.title}</div><div className="muted small mono">{a.audit_no}</div></td>
                    <td>{a.framework || '—'}</td>
                    <td className="small">{formatDate(a.scheduled_start)} – {formatDate(a.scheduled_end)}</td>
                    <td><StatusBadge status={a.status === 'completed' ? 'done' : a.status} label={a.status.replace('_', ' ')} /></td>
                    <td><button type="button" className="btn secondary small-btn" onClick={() => setSelectedAuditId(a.id === selectedAuditId ? null : a.id)}>Observations</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedAuditId && auditDetail.data && (
            <div className="panel" style={{ marginTop: 16 }}>
              <h2 style={{ marginTop: 0, fontSize: 16 }}>{auditDetail.data.audit_no} · {auditDetail.data.title}</h2>
              {canManage && (
                <form
                  style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    act('add-obs', async () => {
                      await complianceApi.addObservation(orgId, selectedAuditId, { title: obsTitle.trim(), finding: obsFinding.trim() })
                      setObsTitle('')
                      setObsFinding('')
                    })
                  }}
                >
                  <input required placeholder="Observation title" value={obsTitle} onChange={(e) => setObsTitle(e.target.value)} />
                  <input required placeholder="Finding" value={obsFinding} onChange={(e) => setObsFinding(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
                  <button className="btn secondary small-btn" disabled={busyId === 'add-obs'}>+ Add observation</button>
                </form>
              )}
              <table>
                <thead><tr><th>Key / Title</th><th>Finding</th><th>Severity</th><th>Status</th></tr></thead>
                <tbody>
                  {auditDetail.data.observations.length === 0 ? (
                    <tr><td colSpan={4} className="center-note">No observations recorded.</td></tr>
                  ) : auditDetail.data.observations.map((o) => (
                    <tr key={o.id}>
                      <td><div style={{ fontWeight: 600 }}>{o.title}</div><div className="muted small mono">{o.obs_key}</div></td>
                      <td className="small">{o.finding}</td>
                      <td>{o.severity}</td>
                      <td>
                        {canManage ? (
                          <select value={o.status} disabled={busyId === o.id} onChange={(e) => act(o.id, () => complianceApi.updateObservation(orgId, o.id, { status: e.target.value }))}>
                            {['open', 'remediated', 'verified', 'closed'].map((st) => <option key={st} value={st}>{st}</option>)}
                          </select>
                        ) : <StatusBadge status={o.status} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {dialog === 'risk' && <CreateRiskDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }} />}
      {dialog === 'req' && <CreateReqDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }} />}
      {dialog === 'audit' && <CreateAuditDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={(a) => { setDialog(null); setSelectedAuditId(a.id); refresh() }} />}
    </div>
  )
}

function Stat({ label, value, sub }) {
  return <div className="panel" style={{ minWidth: 120 }}><div className="stat-label">{label}</div><div className="stat-value">{value}</div>{sub && <div className="stat-sub">{sub}</div>}</div>
}

function CreateRiskDialog({ orgId, onClose, onSaved }) {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('operational')
  const [likelihood, setLikelihood] = useState(3)
  const [impact, setImpact] = useState(3)
  const [mitigation, setMitigation] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await complianceApi.createRisk(orgId, {
        title: title.trim(),
        category,
        likelihood: Number(likelihood),
        impact: Number(impact),
        mitigation_plan: mitigation.trim() || null,
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="Log risk" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="rk-t">Title</label><input id="rk-t" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="rk-c">Category</label>
          <select id="rk-c" value={category} onChange={(e) => setCategory(e.target.value)}>
            {RISK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="rk-l">Likelihood (1-5)</label><input id="rk-l" type="number" min="1" max="5" value={likelihood} onChange={(e) => setLikelihood(e.target.value)} /></div>
        <div className="field"><label htmlFor="rk-i">Impact (1-5)</label><input id="rk-i" type="number" min="1" max="5" value={impact} onChange={(e) => setImpact(e.target.value)} /></div>
        <div className="field"><label htmlFor="rk-m">Mitigation plan</label><textarea id="rk-m" rows={3} value={mitigation} onChange={(e) => setMitigation(e.target.value)} /></div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Log risk'}</button></div>
      </form>
    </Dialog>
  )
}

function CreateReqDialog({ orgId, onClose, onSaved }) {
  const [code, setCode] = useState('')
  const [framework, setFramework] = useState('ISO-27001')
  const [requirement, setRequirement] = useState('')
  const [nextDue, setNextDue] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await complianceApi.createRequirement(orgId, { code: code.trim(), framework: framework.trim(), requirement: requirement.trim(), next_due: nextDue || null })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New compliance requirement" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="cr-c">Control code</label><input id="cr-c" required value={code} onChange={(e) => setCode(e.target.value)} /></div>
        <div className="field"><label htmlFor="cr-f">Framework</label><input id="cr-f" required value={framework} onChange={(e) => setFramework(e.target.value)} /></div>
        <div className="field"><label htmlFor="cr-r">Requirement</label><textarea id="cr-r" required rows={3} value={requirement} onChange={(e) => setRequirement(e.target.value)} /></div>
        <div className="field"><label htmlFor="cr-d">Next due date</label><input id="cr-d" type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} /></div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create'}</button></div>
      </form>
    </Dialog>
  )
}

function CreateAuditDialog({ orgId, onClose, onSaved }) {
  const [title, setTitle] = useState('')
  const [framework, setFramework] = useState('')
  const [start, setStart] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const created = await complianceApi.createAudit(orgId, { title: title.trim(), framework: framework.trim() || null, scheduled_start: start || null })
      onSaved(created)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="Schedule internal audit" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="au-t">Title</label><input id="au-t" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field"><label htmlFor="au-f">Framework (optional)</label><input id="au-f" value={framework} onChange={(e) => setFramework(e.target.value)} /></div>
        <div className="field"><label htmlFor="au-s">Scheduled start</label><input id="au-s" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Schedule'}</button></div>
      </form>
    </Dialog>
  )
}
