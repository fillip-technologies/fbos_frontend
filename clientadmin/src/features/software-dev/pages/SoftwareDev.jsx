import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { devApi } from '@/features/software-dev/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'

const REQ_STATUSES = ['backlog', 'ready', 'in_progress', 'in_review', 'done', 'cancelled']
const ITEM_TYPES = ['requirement', 'story', 'bug', 'chore']
const ENVIRONMENTS = ['dev', 'staging', 'uat', 'production']

export default function SoftwareDev() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageSoftwareDev)
  const [params, setParams] = useSearchParams()
  const tab = ['sprints', 'releases'].includes(params.get('tab')) ? params.get('tab') : 'backlog'

  const [statusFilter, setStatusFilter] = useState('')
  const [dialog, setDialog] = useState(null) // 'req' | 'sprint' | 'release'
  const [prTarget, setPrTarget] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)

  const summary = useQuery(['dev-summary', orgId], (o) => devApi.summary(orgId, {}, o), { enabled: Boolean(orgId) })
  const sprints = useQuery(['dev-sprints', orgId], (o) => devApi.sprints(orgId, {}, o), { enabled: Boolean(orgId) })
  const reqs = useQuery(['dev-reqs', orgId, statusFilter], (o) => devApi.requirements(orgId, { status: statusFilter || undefined }, o), { enabled: Boolean(orgId && tab === 'backlog') })
  const releases = useQuery(['dev-releases', orgId], (o) => devApi.releases(orgId, {}, o), { enabled: Boolean(orgId && tab === 'releases') })

  const refresh = () => {
    invalidate(['dev-summary', orgId])
    invalidate(['dev-sprints', orgId])
    invalidate(['dev-reqs', orgId])
    invalidate(['dev-releases', orgId])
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
  const sprintList = sprints.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Software engineering</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Product requirements, sprint execution, Git pull request links and environment releases.
            {' '}Tracked on its own, not under a project: day-to-day to-dos still live in Tasks.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canWrite && tab === 'backlog' && <button type="button" className="btn" onClick={() => setDialog('req')}>+ Requirement</button>}
          {canWrite && tab === 'sprints' && <button type="button" className="btn" onClick={() => setDialog('sprint')}>+ Sprint</button>}
          {canWrite && tab === 'releases' && <button type="button" className="btn" onClick={() => setDialog('release')}>+ Release</button>}
        </div>
      </div>

      {s && (
        <div className="stat-row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <Stat label="Requirements" value={s.total_requirements} />
          <Stat label="Backlog" value={s.backlog_count} />
          <Stat label="In progress" value={s.in_progress_count} />
          <Stat label="Story points" value={s.total_story_points} />
          <Stat label="Active sprints" value={s.active_sprints} />
          <Stat label="Production releases" value={s.production_releases} />
        </div>
      )}

      <div className="version-tabs" role="tablist" style={{ marginBottom: 16 }}>
        {[['backlog', 'Requirements & backlog'], ['sprints', 'Sprints'], ['releases', 'Releases']].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`version-tab${tab === k ? ' active' : ''}`} onClick={() => setParams(k === 'backlog' ? {} : { tab: k }, { replace: true })}>
            {label}
          </button>
        ))}
      </div>

      <ErrorBanner error={error || summary.error || reqs.error || sprints.error || releases.error} onRetry={refresh} />

      {tab === 'backlog' && (
        <>
          <div className="toolbar" style={{ marginBottom: 12 }}>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter requirement status">
              <option value="">All statuses</option>
              {REQ_STATUSES.map((st) => <option key={st} value={st}>{st.replace('_', ' ')}</option>)}
            </select>
          </div>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Key / Title</th><th>Type</th><th>Points</th><th>Sprint</th><th>PR</th><th>Status</th><th /></tr></thead>
              <tbody>
                {reqs.loading ? <TableSkeleton cols={7} rows={4} /> : (reqs.data?.data ?? []).length === 0 ? (
                  <tr><td colSpan={7} className="center-note">No requirements yet.</td></tr>
                ) : reqs.data.data.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.title}</div>
                      <div className="muted small mono">{r.req_key} · {r.priority}</div>
                    </td>
                    <td>{r.item_type}</td>
                    <td>{r.story_points ?? '—'}</td>
                    <td className="small">
                      {canWrite ? (
                        <select value={r.sprint_id || ''} disabled={busyId === r.id} onChange={(e) => act(r.id, () => devApi.assignSprint(orgId, r.id, e.target.value))}>
                          <option value="">Backlog</option>
                          {sprintList.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}
                        </select>
                      ) : (sprintList.find((sp) => sp.id === r.sprint_id)?.name || 'Backlog')}
                    </td>
                    <td className="small">
                      {r.pr_url ? <a href={r.pr_url} target="_blank" rel="noreferrer">{r.pr_status || 'PR'}</a> : '—'}
                      {canWrite && (
                        <button type="button" className="link-btn" style={{ marginLeft: 6 }} onClick={() => setPrTarget(r)}>Link PR</button>
                      )}
                    </td>
                    <td>
                      {canWrite ? (
                        <select value={r.status} disabled={busyId === r.id} onChange={(e) => act(r.id, () => devApi.updateRequirement(orgId, r.id, r.version, { status: e.target.value }))}>
                          {REQ_STATUSES.map((st) => <option key={st} value={st}>{st.replace('_', ' ')}</option>)}
                        </select>
                      ) : <StatusBadge status={r.status} />}
                    </td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'sprints' && (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Sprint</th><th>Dates</th><th>Status</th><th>Velocity</th><th /></tr></thead>
            <tbody>
              {sprints.loading ? <TableSkeleton cols={5} rows={3} /> : sprintList.length === 0 ? (
                <tr><td colSpan={5} className="center-note">No sprints yet.</td></tr>
              ) : sprintList.map((sp) => (
                <tr key={sp.id}>
                  <td><div style={{ fontWeight: 600 }}>{sp.name}</div>{sp.goal && <div className="muted small">{sp.goal}</div>}</td>
                  <td className="small">{formatDate(sp.start_date)} – {formatDate(sp.end_date)}</td>
                  <td><StatusBadge status={sp.status === 'active' ? 'active' : sp.status === 'completed' ? 'done' : 'draft'} label={sp.status} /></td>
                  <td>{sp.velocity_points ?? '—'}</td>
                  <td>
                    {canWrite && sp.status === 'planned' && <button type="button" className="btn secondary small-btn" disabled={busyId === sp.id} onClick={() => act(sp.id, () => devApi.startSprint(orgId, sp.id))}>Start</button>}
                    {canWrite && sp.status === 'active' && <button type="button" className="btn small-btn" disabled={busyId === sp.id} onClick={() => act(sp.id, () => devApi.completeSprint(orgId, sp.id))}>Complete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'releases' && (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Version</th><th>Environment</th><th>Status</th><th>Deployed</th><th /></tr></thead>
            <tbody>
              {releases.loading ? <TableSkeleton cols={5} rows={3} /> : (releases.data?.data ?? []).length === 0 ? (
                <tr><td colSpan={5} className="center-note">No releases yet.</td></tr>
              ) : releases.data.data.map((rel) => (
                <tr key={rel.id}>
                  <td><div className="mono" style={{ fontWeight: 600 }}>{rel.version_tag}</div>{rel.release_notes && <div className="muted small">{rel.release_notes}</div>}</td>
                  <td>{rel.environment}</td>
                  <td><StatusBadge status={rel.status === 'released' ? 'done' : rel.status === 'rolled_back' ? 'failed' : 'draft'} label={rel.status.replace('_', ' ')} /></td>
                  <td className="small muted">{rel.deployed_at ? formatDateTime(rel.deployed_at) : '—'}</td>
                  <td>
                    <div className="row-actions">
                      {canWrite && ['draft', 'candidate'].includes(rel.status) && <button type="button" className="btn small-btn" disabled={busyId === rel.id} onClick={() => act(rel.id, () => devApi.deployRelease(orgId, rel.id))}>Deploy</button>}
                      {canWrite && rel.status === 'released' && <button type="button" className="btn secondary small-btn" disabled={busyId === rel.id} onClick={() => act(rel.id, () => devApi.rollbackRelease(orgId, rel.id))}>Rollback</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialog === 'req' && <CreateRequirementDialog orgId={orgId} sprints={sprintList} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }} />}
      {dialog === 'sprint' && <CreateSprintDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }} />}
      {dialog === 'release' && <CreateReleaseDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refresh() }} />}
      {prTarget && <LinkPrDialog orgId={orgId} req={prTarget} onClose={() => setPrTarget(null)} onSaved={() => { setPrTarget(null); refresh() }} />}
    </div>
  )
}

function Stat({ label, value }) {
  return <div className="panel" style={{ minWidth: 120 }}><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>
}

function CreateRequirementDialog({ orgId, sprints, onClose, onSaved }) {
  const [title, setTitle] = useState('')
  const [itemType, setItemType] = useState('requirement')
  const [points, setPoints] = useState('')
  const [sprintId, setSprintId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await devApi.createRequirement(orgId, {
        title: title.trim(),
        item_type: itemType,
        story_points: points === '' ? null : Number(points),
        sprint_id: sprintId || null,
      })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New requirement" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="dr-title">Title</label><input id="dr-title" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="dr-type">Item type</label>
          <select id="dr-type" value={itemType} onChange={(e) => setItemType(e.target.value)}>
            {ITEM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="dr-pts">Story points</label><input id="dr-pts" type="number" min="0" max="100" value={points} onChange={(e) => setPoints(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="dr-sp">Sprint (optional)</label>
          <select id="dr-sp" value={sprintId} onChange={(e) => setSprintId(e.target.value)}>
            <option value="">Backlog</option>
            {sprints.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}
          </select>
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function CreateSprintDialog({ orgId, onClose, onSaved }) {
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [start, setStart] = useState(todayIso())
  const [end, setEnd] = useState(todayIso())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await devApi.createSprint(orgId, { name: name.trim(), goal: goal.trim() || null, start_date: start, end_date: end })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New sprint" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="sp-name">Sprint name</label><input id="sp-name" required value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="sp-goal">Goal (optional)</label><input id="sp-goal" value={goal} onChange={(e) => setGoal(e.target.value)} /></div>
        <div className="field"><label htmlFor="sp-start">Start date</label><input id="sp-start" type="date" required value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div className="field"><label htmlFor="sp-end">End date</label><input id="sp-end" type="date" required value={end} onChange={(e) => setEnd(e.target.value)} /></div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create sprint'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function CreateReleaseDialog({ orgId, onClose, onSaved }) {
  const [tag, setTag] = useState('')
  const [env, setEnv] = useState('staging')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await devApi.createRelease(orgId, { version_tag: tag.trim(), environment: env, release_notes: notes.trim() || null })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New release" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="rel-tag">Version tag</label><input id="rel-tag" required placeholder="v1.4.0" value={tag} onChange={(e) => setTag(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="rel-env">Environment</label>
          <select id="rel-env" value={env} onChange={(e) => setEnv(e.target.value)}>
            {ENVIRONMENTS.map((eName) => <option key={eName} value={eName}>{eName}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="rel-notes">Release notes</label><textarea id="rel-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create release'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function LinkPrDialog({ orgId, req, onClose, onSaved }) {
  const [prUrl, setPrUrl] = useState(req.pr_url || '')
  const [prStatus, setPrStatus] = useState(req.pr_status || 'open')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await devApi.linkPr(orgId, req.id, { pr_url: prUrl.trim(), pr_status: prStatus })
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Link PR to ${req.req_key}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="pr-url">PR URL</label><input id="pr-url" type="url" required value={prUrl} onChange={(e) => setPrUrl(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="pr-st">PR status</label>
          <select id="pr-st" value={prStatus} onChange={(e) => setPrStatus(e.target.value)}>
            <option value="open">Open</option>
            <option value="merged">Merged</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Saving…' : 'Save PR link'}</button>
        </div>
      </form>
    </Dialog>
  )
}
