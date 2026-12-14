import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { devApi } from '@/features/software-dev/api.js'
import { qaApi } from '@/features/qa/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

const CASE_TYPES = ['functional', 'regression', 'integration', 'security', 'uat']
const SEVERITIES = ['blocker', 'critical', 'major', 'minor', 'trivial']
const DEFECT_STATUSES = ['open', 'triaged', 'fixing', 'ready_for_qa', 'verified', 'closed', 'wont_fix']
const OUTCOMES = ['pending', 'passed', 'failed', 'blocked', 'skipped']

export default function QaTesting() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageQa)
  const canReadReleases = hasAccess(user, ACCESS.softwareDev)
  const [params, setParams] = useSearchParams()
  const tab = ['runs', 'defects', 'signoffs'].includes(params.get('tab')) ? params.get('tab') : 'cases'

  const [dialog, setDialog] = useState(null) // 'case' | 'run' | 'defect'
  const [selectedRunId, setSelectedRunId] = useState(null)
  const [signoffReleaseId, setSignoffReleaseId] = useState('')
  const [decision, setDecision] = useState('approved')
  const [signoffNotes, setSignoffNotes] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)

  const summary = useQuery(['qa-summary', orgId], (o) => qaApi.summary(orgId, o), { enabled: Boolean(orgId) })
  const cases = useQuery(['qa-cases', orgId], (o) => qaApi.testCases(orgId, {}, o), { enabled: Boolean(orgId) })
  const runs = useQuery(['qa-runs', orgId], (o) => qaApi.testRuns(orgId, {}, o), { enabled: Boolean(orgId && tab === 'runs') })
  const runDetail = useQuery(['qa-run', orgId, selectedRunId], (o) => qaApi.getTestRun(orgId, selectedRunId, o), { enabled: Boolean(orgId && selectedRunId && tab === 'runs') })
  const defects = useQuery(['qa-defects', orgId], (o) => qaApi.defects(orgId, {}, o), { enabled: Boolean(orgId && tab === 'defects') })
  const releases = useLookup(['dev-releases', orgId], (o) => devApi.releases(orgId, {}, o).then((r) => r.data || []), { enabled: Boolean(orgId && canReadReleases) })
  const signoffs = useQuery(['qa-signoffs', orgId, signoffReleaseId], (o) => qaApi.signoffs(orgId, signoffReleaseId, o), { enabled: Boolean(orgId && signoffReleaseId && tab === 'signoffs') })

  const refresh = () => {
    invalidate(['qa-summary', orgId])
    invalidate(['qa-cases', orgId])
    invalidate(['qa-runs', orgId])
    invalidate(['qa-defects', orgId])
    if (selectedRunId) invalidate(['qa-run', orgId, selectedRunId])
    if (signoffReleaseId) invalidate(['qa-signoffs', orgId, signoffReleaseId])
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
  const caseRows = cases.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>QA & testing</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Test cases, execution runs, defect tracking and release QA signoffs.
            {' '}A separate tracker, not under a project or a task.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canWrite && tab === 'cases' && <button type="button" className="btn" onClick={() => setDialog('case')}>+ Test case</button>}
          {canWrite && tab === 'runs' && <button type="button" className="btn" onClick={() => setDialog('run')}>+ Test run</button>}
          {canWrite && tab === 'defects' && <button type="button" className="btn" onClick={() => setDialog('defect')}>+ Defect</button>}
        </div>
      </div>

      {s && (
        <div className="stat-row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <Stat label="Test cases" value={s.total_test_cases} sub={`${s.active_test_cases} active`} />
          <Stat label="Test runs" value={s.test_runs_count} />
          <Stat label="Open defects" value={s.open_defects} sub={`${s.open_blockers_or_critical} blocker/critical`} />
          <Stat label="Approved signoffs" value={s.approved_signoffs} />
        </div>
      )}

      <div className="version-tabs" role="tablist" style={{ marginBottom: 16 }}>
        {[['cases', 'Test cases'], ['runs', 'Test runs'], ['defects', 'Defects'], ['signoffs', 'Release signoffs']].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`version-tab${tab === k ? ' active' : ''}`} onClick={() => setParams(k === 'cases' ? {} : { tab: k }, { replace: true })}>
            {label}
          </button>
        ))}
      </div>

      <ErrorBanner error={error || summary.error || cases.error || runs.error || defects.error || signoffs.error} onRetry={refresh} />

      {tab === 'cases' && (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Key / Title</th><th>Type</th><th>Priority</th><th>Status</th></tr></thead>
            <tbody>
              {cases.loading ? <TableSkeleton cols={4} rows={4} /> : caseRows.length === 0 ? (
                <tr><td colSpan={4} className="center-note">No test cases yet.</td></tr>
              ) : caseRows.map((c) => (
                <tr key={c.id}>
                  <td><div style={{ fontWeight: 600 }}>{c.title}</div><div className="muted small mono">{c.case_key}</div></td>
                  <td>{c.case_type}</td>
                  <td>{c.priority}</td>
                  <td><StatusBadge status={c.status === 'active' ? 'active' : 'draft'} label={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'runs' && (
        <>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Run</th><th>Environment</th><th>Passed / Failed / Pending</th><th>Status</th><th /></tr></thead>
              <tbody>
                {runs.loading ? <TableSkeleton cols={5} rows={3} /> : (runs.data?.data ?? []).length === 0 ? (
                  <tr><td colSpan={5} className="center-note">No test runs yet.</td></tr>
                ) : runs.data.data.map((r) => (
                  <tr key={r.id}>
                    <td><div style={{ fontWeight: 600 }}>{r.name}</div><div className="muted small mono">{r.run_no}</div></td>
                    <td>{r.environment}</td>
                    <td className="mono small">{r.passed_count} / {r.failed_count} / {r.pending_count}</td>
                    <td><StatusBadge status={r.status === 'completed' ? 'done' : r.status} label={r.status.replace('_', ' ')} /></td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="btn secondary small-btn" onClick={() => setSelectedRunId(r.id === selectedRunId ? null : r.id)}>Results</button>
                        {canWrite && r.status !== 'completed' && (
                          <button type="button" className="btn small-btn" disabled={busyId === r.id} onClick={() => act(r.id, () => qaApi.completeTestRun(orgId, r.id))}>Complete</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selectedRunId && runDetail.data && (
            <div className="panel" style={{ marginTop: 16 }}>
              <h2 style={{ marginTop: 0, fontSize: 16 }}>{runDetail.data.run_no} · {runDetail.data.name}</h2>
              <table>
                <thead><tr><th>Test case</th><th>Outcome</th></tr></thead>
                <tbody>
                  {runDetail.data.results.map((res) => {
                    const tc = caseRows.find((c) => c.id === res.test_case_id)
                    return (
                      <tr key={res.id}>
                        <td>{tc ? `${tc.case_key} · ${tc.title}` : res.test_case_id}</td>
                        <td>
                          {canWrite ? (
                            <select
                              value={res.outcome}
                              disabled={busyId === res.id}
                              onChange={(e) => act(res.id, () => qaApi.recordResults(orgId, runDetail.data.id, [{ test_case_id: res.test_case_id, outcome: e.target.value }]))}
                            >
                              {OUTCOMES.map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          ) : <StatusBadge status={res.outcome === 'passed' ? 'done' : res.outcome === 'failed' ? 'failed' : 'draft'} label={res.outcome} />}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'defects' && (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Defect</th><th>Severity</th><th>Status</th><th>Reported</th></tr></thead>
            <tbody>
              {defects.loading ? <TableSkeleton cols={4} rows={3} /> : (defects.data?.data ?? []).length === 0 ? (
                <tr><td colSpan={4} className="center-note">No defects logged.</td></tr>
              ) : defects.data.data.map((d) => (
                <tr key={d.id}>
                  <td><div style={{ fontWeight: 600 }}>{d.title}</div><div className="muted small mono">{d.defect_key}</div></td>
                  <td><StatusBadge status={['blocker', 'critical'].includes(d.severity) ? 'failed' : 'escalated'} label={d.severity} /></td>
                  <td>
                    {canWrite ? (
                      <select value={d.status} disabled={busyId === d.id} onChange={(e) => act(d.id, () => qaApi.updateDefect(orgId, d.id, { status: e.target.value }))}>
                        {DEFECT_STATUSES.map((st) => <option key={st} value={st}>{st.replace('_', ' ')}</option>)}
                      </select>
                    ) : <StatusBadge status={d.status} label={d.status.replace('_', ' ')} />}
                  </td>
                  <td className="small muted">{formatDateTime(d.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'signoffs' && (
        <div className="panel">
          <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            {canReadReleases ? (
              <select value={signoffReleaseId} onChange={(e) => setSignoffReleaseId(e.target.value)} aria-label="Select release">
                <option value="">Choose a release…</option>
                {(releases.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.version_tag} ({r.environment} · {r.status})</option>)}
              </select>
            ) : (
              <input placeholder="Release UUID" value={signoffReleaseId} onChange={(e) => setSignoffReleaseId(e.target.value)} />
            )}
          </div>

          {signoffReleaseId && (
            <>
              {canWrite && (
                <form
                  style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    act('signoff', async () => {
                      await qaApi.signOff(orgId, signoffReleaseId, { decision, notes: signoffNotes.trim() || null })
                      setSignoffNotes('')
                    })
                  }}
                >
                  <select value={decision} onChange={(e) => setDecision(e.target.value)}>
                    <option value="approved">Approve release</option>
                    <option value="conditional">Conditional approval</option>
                    <option value="rejected">Reject release</option>
                  </select>
                  <input placeholder="Signoff notes" value={signoffNotes} onChange={(e) => setSignoffNotes(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
                  <button className="btn" disabled={busyId === 'signoff'}>Record signoff</button>
                </form>
              )}

              <table>
                <thead><tr><th>Decision</th><th>Passed / Failed / Blockers</th><th>Notes</th><th>Signed off</th></tr></thead>
                <tbody>
                  {signoffs.loading ? <TableSkeleton cols={4} rows={2} /> : (signoffs.data ?? []).length === 0 ? (
                    <tr><td colSpan={4} className="center-note">No QA signoffs recorded for this release yet.</td></tr>
                  ) : signoffs.data.map((so) => (
                    <tr key={so.id}>
                      <td><StatusBadge status={so.decision === 'approved' ? 'done' : so.decision === 'rejected' ? 'failed' : 'escalated'} label={so.decision} /></td>
                      <td className="mono small">{so.passed_count} / {so.failed_count} / {so.open_blocker_defects}</td>
                      <td className="small">{so.notes || '—'}</td>
                      <td className="small muted">{formatDateTime(so.signed_off_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}

      {dialog === 'case' && <CreateCaseDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }} />}
      {dialog === 'run' && <CreateRunDialog orgId={orgId} cases={caseRows} onClose={() => setDialog(null)} onSaved={(r) => { setDialog(null); setSelectedRunId(r.id); refresh() }} />}
      {dialog === 'defect' && <CreateDefectDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }} />}
    </div>
  )
}

function Stat({ label, value, sub }) {
  return <div className="panel" style={{ minWidth: 130 }}><div className="stat-label">{label}</div><div className="stat-value">{value}</div>{sub && <div className="stat-sub">{sub}</div>}</div>
}

function CreateCaseDialog({ orgId, onClose, onSaved }) {
  const [title, setTitle] = useState('')
  const [caseType, setCaseType] = useState('functional')
  const [expected, setExpected] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await qaApi.createTestCase(orgId, { title: title.trim(), case_type: caseType, expected_result: expected.trim() || null })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New test case" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="qa-t">Title</label><input id="qa-t" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="qa-ct">Type</label>
          <select id="qa-ct" value={caseType} onChange={(e) => setCaseType(e.target.value)}>
            {CASE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="qa-exp">Expected result</label><textarea id="qa-exp" rows={3} value={expected} onChange={(e) => setExpected(e.target.value)} /></div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Create'}</button></div>
      </form>
    </Dialog>
  )
}

function CreateRunDialog({ orgId, cases, onClose, onSaved }) {
  const [name, setName] = useState('')
  const [env, setEnv] = useState('staging')
  const [picked, setPicked] = useState(() => new Set(cases.map((c) => c.id)))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const toggle = (id) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const created = await qaApi.createTestRun(orgId, { name: name.trim(), environment: env, test_case_ids: [...picked] })
      onSaved(created)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New test run" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="qr-n">Run name</label><input id="qr-n" required value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="qr-e">Environment</label>
          <select id="qr-e" value={env} onChange={(e) => setEnv(e.target.value)}>
            {['dev', 'staging', 'uat', 'production'].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Include test cases ({picked.size})</label>
          <div style={{ maxHeight: 160, overflowY: 'auto', display: 'grid', gap: 4 }}>
            {cases.map((c) => (
              <label key={c.id} className="inline-check">
                <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                <span className="small">{c.case_key} · {c.title}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Start run'}</button></div>
      </form>
    </Dialog>
  )
}

function CreateDefectDialog({ orgId, onClose, onSaved }) {
  const [title, setTitle] = useState('')
  const [severity, setSeverity] = useState('major')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await qaApi.createDefect(orgId, { title: title.trim(), severity, description: description.trim() || null })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="Log defect" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="qd-t">Title</label><input id="qd-t" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="qd-s">Severity</label>
          <select id="qd-s" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            {SEVERITIES.map((sv) => <option key={sv} value={sv}>{sv}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="qd-d">Description</label><textarea id="qd-d" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div className="row-actions"><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button className="btn" disabled={saving}>{saving ? 'Logging…' : 'Log defect'}</button></div>
      </form>
    </Dialog>
  )
}
