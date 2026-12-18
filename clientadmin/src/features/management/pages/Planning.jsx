import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { kpisApi, planningApi } from '@/features/management/api.js'
import { CheckInDialog, RagBadge } from '@/features/management/components.jsx'
import CorrectiveActionsPanel from '@/features/management/CorrectiveActionsPanel.jsx'
import PlanTreePanel from '@/features/management/PlanTreePanel.jsx'
import { PERSPECTIVES, PERSPECTIVE_LABELS } from '@/features/management/scorecardPerspective.js'
import { byStart, goalDescendants, goalKpiProblem, GOAL_STATUS_LABELS, PRIORITY_LABELS, sameGoalKpis } from '@/features/management/utils.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { usersApi } from '@/features/users/api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

// Fiscal years (with their quarters and months) and the goals that cascade through them.
export default function Planning() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canYears = hasAccess(user, ACCESS.manageFiscalYears)
  const canGoals = hasAccess(user, ACCESS.manageGoals)
  const canReadGoals = hasAccess(user, ACCESS.goals)
  const canReadActions = hasAccess(user, ACCESS.correctiveActions)
  const canCheckIn = hasAccess(user, ACCESS.checkIn)
  const [params, setParams] = useSearchParams()
  const tabs = [
    ['goals', 'Goals & years'],
    ...(canReadGoals ? [['plan', 'Plan tree']] : []),
    ...(canReadActions ? [['actions', 'Corrective actions']] : []),
  ]
  const wantedTab = params.get('tab')
  const tab = tabs.some(([k]) => k === wantedTab) ? wantedTab : 'goals'
  const setTab = (next) => setParams(next === 'goals' ? {} : { tab: next }, { replace: true })
  const [dialog, setDialog] = useState(null) // 'year' | 'goal'
  const [editingGoal, setEditingGoal] = useState(null)
  const [checkingIn, setCheckingIn] = useState(null)

  const years = useQuery(['mgmt-years', orgId], ({ signal }) => planningApi.fiscalYears(orgId, { signal }).then(byStart), {
    enabled: Boolean(orgId && hasAccess(user, { permissions: ['management.fiscal_year.read'] })),
  })
  const [unitId, setUnitId] = useState('')
  const units = useLookup(['org-units', orgId, 'all'], ({ signal }) => orgUnitsApi.listAll(orgId, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.orgUnits)),
  })
  const activeUnits = (units.data ?? []).filter((u) => u.status !== 'inactive')
  const unitNames = new Map((units.data ?? []).map((u) => [u.id, u.name]))
  const allGoals = useQuery(['mgmt-goals', orgId], ({ signal }) => planningApi.goals(orgId, { limit: 100 }, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.goals)),
  })
  const unitGoals = useQuery(
    ['mgmt-goals', orgId, 'unit', unitId],
    ({ signal }) => planningApi.goals(orgId, { limit: 100, unit_id: unitId }, { signal }),
    { enabled: Boolean(orgId && unitId && hasAccess(user, ACCESS.goals)) },
  )
  const goals = unitId ? unitGoals : allGoals
  const [perspectiveFilter, setPerspectiveFilter] = useState('')
  const canKpis = hasAccess(user, ACCESS.kpis)
  const kpis = useQuery(['kpis', orgId], ({ signal }) => kpisApi.list(orgId, { signal }), {
    enabled: Boolean(orgId && canGoals && canKpis),
  })
  const shownGoals = (goals.data?.data ?? []).filter((g) => (
    !perspectiveFilter || (perspectiveFilter === NO_PERSPECTIVE ? !g.perspective : g.perspective === perspectiveFilter)
  ))
  const pagedGoals = usePageSlice(shownGoals)
  const goalNames = new Map((allGoals.data?.data ?? []).map((g) => [g.id, g.name]))
  const reload = () => {
    invalidate(['mgmt-years', orgId])
    invalidate(['mgmt-goals', orgId])
    invalidate(['mgmt-scorecard', orgId])
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Planning</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>Fiscal years, and the goals the company, its departments and its teams are working towards.</p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {tab === 'goals' && canYears && <button className="btn secondary" onClick={() => setDialog('year')}>+ Fiscal year</button>}
          {tab === 'goals' && canGoals && <button className="btn" onClick={() => setDialog('goal')}>+ Goal</button>}
        </div>
      </div>

      {tabs.length > 1 && (
        <div className="version-tabs" role="tablist" aria-label="Planning views" style={{ marginBottom: 16 }}>
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={`version-tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'plan' ? (
        <PlanTreePanel orgId={orgId} years={years.data ?? []} />
      ) : tab === 'actions' ? (
        <CorrectiveActionsPanel orgId={orgId} user={user} years={years.data ?? []} />
      ) : (
        <>
          <ErrorBanner error={years.error || goals.error} />

      {hasAccess(user, { permissions: ['management.fiscal_year.read'] }) && (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Fiscal year</th><th>From</th><th>To</th><th>Status</th></tr></thead>
            <tbody>
              {years.loading ? <TableSkeleton cols={4} rows={3} /> : (years.data ?? []).length === 0 ? (
                <tr><td colSpan={4} className="center-note">No fiscal years yet.</td></tr>
              ) : (
                years.data.map((y) => (
                  <tr key={y.id}>
                    <td style={{ fontWeight: 600 }}>{y.code}</td>
                    <td>{formatDate(y.start_date)}</td>
                    <td>{formatDate(y.end_date)}</td>
                    <td><StatusBadge status={y.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {hasAccess(user, ACCESS.goals) && (
        <div className="toolbar" style={{ marginTop: 16 }}>
          {activeUnits.length > 0 && (
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)} aria-label="Goals of">
              <option value="">All goals</option>
              {activeUnits.map((u) => <option key={u.id} value={u.id}>{unitLabel(u)}</option>)}
            </select>
          )}
          <select value={perspectiveFilter} onChange={(e) => setPerspectiveFilter(e.target.value)} aria-label="Perspective">
            <option value="">Every perspective</option>
            {PERSPECTIVES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            <option value={NO_PERSPECTIVE}>Not themed</option>
          </select>
        </div>
      )}

      {hasAccess(user, ACCESS.goals) && (
        <>
        <div className="panel" style={{ padding: 0, overflowX: 'auto', marginTop: 16 }}>
          <table>
            <thead><tr><th>Goal</th><th>For</th><th>Owner</th><th>Period</th><th>Priority</th><th>Latest check-in</th><th /></tr></thead>
            <tbody>
              {goals.loading ? <TableSkeleton cols={7} rows={4} /> : shownGoals.length === 0 ? (
                <tr><td colSpan={7} className="center-note">
                  {perspectiveFilter && (goals.data?.data ?? []).length > 0 ? 'No goals with this perspective.' : unitId ? 'No goals for this unit yet.' : 'No goals yet.'}
                </td></tr>
              ) : (
                pagedGoals.rows.map((g) => (
                  <tr key={g.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{g.name}</div>
                      <div className="muted small mono">{g.code}</div>
                      {g.parent_goal_id && <div className="muted small">Part of {goalNames.get(g.parent_goal_id) || 'another goal'}</div>}
                      {g.perspective && PERSPECTIVE_LABELS[g.perspective] && (
                        <div style={{ marginTop: 4 }}><span className="badge">{PERSPECTIVE_LABELS[g.perspective]}</span></div>
                      )}
                      {g.kpis?.length > 0 && <div className="muted small">Measured by {g.kpis.map((k) => k.name).join(', ')}</div>}
                      {g.status && g.status !== 'active' && <StatusBadge status={g.status === 'achieved' ? 'done' : g.status === 'missed' ? 'lost' : 'cancelled'} label={GOAL_STATUS_LABELS[g.status] || g.status} />}
                    </td>
                    <td>{g.scope?.unit_id ? unitNames.get(g.scope.unit_id) || 'A unit' : <span className="muted">Whole company</span>}</td>
                    <td>{g.owner?.name || 'Unknown'}</td>
                    <td>{g.period?.name || <span className="muted">Any</span>}</td>
                    <td><StatusBadge status={g.priority} label={PRIORITY_LABELS[g.priority]} /></td>
                    <td>
                      {g.latest_check_in ? (
                        <><RagBadge rag={g.latest_check_in.rag} /> <span className="muted small">{g.latest_check_in.narrative}</span></>
                      ) : <span className="muted">None</span>}
                    </td>
                    <td>
                      <div className="row-actions" style={{ gap: 6 }}>
                        {canGoals && <button className="btn secondary small-btn" onClick={() => setEditingGoal(g)}>Edit</button>}
                        {canCheckIn && <button className="btn secondary small-btn" onClick={() => setCheckingIn(g)}>Check in</button>}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pagedGoals.pagerProps} />
        </>
      )}
        </>
      )}

      {dialog === 'year' && <FiscalYearDialog orgId={orgId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); reload() }} />}
      {dialog === 'goal' && (
        <GoalDialog
          orgId={orgId}
          me={user}
          years={years.data ?? []}
          units={activeUnits}
          goals={allGoals.data?.data ?? []}
          kpis={kpis.data ?? []}
          kpisState={!canKpis ? 'no-access' : kpis.loading ? 'loading' : kpis.error ? 'error' : 'ready'}
          defaultUnitId={unitId}
          onClose={() => setDialog(null)} onSaved={() => { setDialog(null); reload() }} />
      )}
      {editingGoal && (
        <GoalDialog
          orgId={orgId}
          me={user}
          years={years.data ?? []}
          units={activeUnits}
          goals={allGoals.data?.data ?? []}
          kpis={kpis.data ?? []}
          kpisState={!canKpis ? 'no-access' : kpis.loading ? 'loading' : kpis.error ? 'error' : 'ready'}
          goal={editingGoal}
          onClose={() => setEditingGoal(null)} onSaved={() => { setEditingGoal(null); reload() }} />
      )}
      {checkingIn && (
        <CheckInDialog orgId={orgId} goal={checkingIn} onClose={() => setCheckingIn(null)} onSaved={() => { setCheckingIn(null); reload() }} />
      )}
    </div>
  )
}

function useSubmit(action, onSaved) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await action()
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }
  return { saving, error, submit }
}

const fieldError = (error, field) => getFieldErrors(error)?.[field]
const NO_PERIOD = 'none'
const NO_PERSPECTIVE = 'none'

const UNIT_TYPES = { branch: 'branch', department: 'department', team: 'team' }
const unitLabel = (unit) => (UNIT_TYPES[unit.unit_type] ? `${unit.name} (${UNIT_TYPES[unit.unit_type]})` : unit.name)

function FiscalYearDialog({ orgId, onClose, onSaved }) {
  const year = new Date().getFullYear()
  const [code, setCode] = useState(`FY${year}`)
  const [start, setStart] = useState(`${year}-04-01`)
  const [end, setEnd] = useState(`${year + 1}-03-31`)
  const [months, setMonths] = useState(true)
  const { saving, error, submit } = useSubmit(
    () => planningApi.createFiscalYear(orgId, { code: code.trim(), start_date: start, end_date: end, period_types: months ? ['quarter', 'month'] : ['quarter'] }),
    onSaved
  )
  return (
    <Dialog title="New fiscal year" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field">
          <label htmlFor="fy-code">Name</label>
          <input id="fy-code" value={code} onChange={(e) => setCode(e.target.value)} required />
          {fieldError(error, 'code') && <div className="field-error">{fieldError(error, 'code')}</div>}
        </div>
        <div className="field"><label htmlFor="fy-start">Starts</label><input id="fy-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} required /></div>
        <div className="field">
          <label htmlFor="fy-end">Ends</label>
          <input id="fy-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
          {fieldError(error, 'end_date') && <div className="field-error">{fieldError(error, 'end_date')}</div>}
        </div>
        <label className="field"><input type="checkbox" checked={months} onChange={(e) => setMonths(e.target.checked)} /> <span style={{ display: 'inline' }}>Also create the months</span></label>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create (with quarters)'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function GoalDialog({ orgId, me, years, units, goals, kpis = [], kpisState = 'ready', goal = null, defaultUnitId, onClose, onSaved }) {
  const editing = Boolean(goal)
  const [code, setCode] = useState(goal?.code || '')
  const [name, setName] = useState(goal?.name || '')
  const [description, setDescription] = useState(goal?.description || '')
  const [owner, setOwner] = useState(goal?.owner?.id || me?.id || '')
  const [priority, setPriority] = useState(goal?.priority || 'medium')
  const [status, setStatus] = useState(goal?.status || 'active')
  // Editing: '' keeps the goal's period, NO_PERIOD unties it, a year picks a new one.
  const [yearId, setYearId] = useState('')
  const [periodId, setPeriodId] = useState('')
  const [unitId, setUnitId] = useState(goal ? goal.scope?.unit_id || '' : defaultUnitId || '')
  const [parentId, setParentId] = useState(goal?.parent_goal_id || '')
  const [perspective, setPerspective] = useState(goal?.perspective || '')
  const [links, setLinks] = useState(() => (goal?.kpis ?? []).map((k) => ({ kpi_code: k.kpi_code, weight: String(k.weight) })))
  const [linkPick, setLinkPick] = useState('')
  const people = useLookup(['users', orgId, 'all'], ({ signal }) => usersApi.list(orgId, { limit: 100 }, { signal }).then((r) => r.data || []), {
    enabled: Boolean(orgId),
  })
  const periods = useLookup(['mgmt-periods', orgId, yearId], ({ signal }) => planningApi.periods(orgId, yearId, { signal }).then(byStart), {
    enabled: Boolean(orgId && yearId && yearId !== NO_PERIOD),
  })
  const linkProblem = goalKpiProblem(links)
  const { saving, error, submit } = useSubmit(async () => {
    if (linkProblem) throw new Error(linkProblem)
    const items = links.map((l) => ({ kpi_code: l.kpi_code, weight: Number(l.weight) }))
    if (!editing) {
      const created = await planningApi.createGoal(orgId, {
        code: code.trim(),
        name: name.trim(),
        description: description.trim() || null,
        owner_user_id: owner,
        priority,
        period_id: yearId && yearId !== NO_PERIOD ? periodId || null : null,
        parent_goal_id: parentId || null,
        perspective: perspective || null,
        scope: { unit_id: unitId || null },
      })
      if (items.length) await planningApi.setGoalKpis(orgId, created.id, items)
      return
    }
    const body = {}
    if (name.trim() !== goal.name) body.name = name.trim()
    if ((description.trim() || null) !== (goal.description || null)) body.description = description.trim() || null
    if (owner !== goal.owner?.id) body.owner_user_id = owner
    if (priority !== goal.priority) body.priority = priority
    if (status !== goal.status) body.status = status
    if ((parentId || null) !== (goal.parent_goal_id || null)) body.parent_goal_id = parentId || null
    if ((perspective || null) !== (goal.perspective || null)) body.perspective = perspective || null
    if ((unitId || null) !== (goal.scope?.unit_id || null)) body.scope = { unit_id: unitId || null, vertical_id: goal.scope?.vertical_id || null }
    if (yearId === NO_PERIOD && goal.period) body.period_id = null
    else if (yearId && yearId !== NO_PERIOD && (periodId || null) !== (goal.period?.id || null)) body.period_id = periodId || null
    if (Object.keys(body).length) await planningApi.updateGoal(orgId, goal.id, goal.version, body)
    if (!sameGoalKpis(goal.kpis, items)) await planningApi.setGoalKpis(orgId, goal.id, items)
  }, onSaved)
  const users = people.data?.length ? people.data : me ? [{ id: me.id, name: me.name || 'Me' }] : []
  const ownerMissing = goal?.owner?.id && !users.some((u) => u.id === goal.owner.id)
  // A goal can't sit under itself or under one of its own sub-goals.
  const parentOptions = editing ? goals.filter((g) => !goalDescendants(goals, goal.id).has(g.id)) : goals
  const kpiName = (code) => kpis.find((k) => k.code === code)?.name || code
  const freeKpis = kpis.filter((k) => k.status !== 'retired' && !links.some((l) => l.kpi_code === k.code))
  const totalWeight = links.reduce((sum, l) => sum + (Number(l.weight) || 0), 0)
  return (
    <Dialog title={editing ? `Edit goal: ${goal.name}` : 'New goal'} onClose={onClose} wide={editing || kpis.length > 0}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="g-code">Code</label><input id="g-code" value={code} onChange={(e) => setCode(e.target.value)} required disabled={editing} />
          {fieldError(error, 'code') && <div className="field-error">{fieldError(error, 'code')}</div>}</div>
        <div className="field"><label htmlFor="g-name">Name</label><input id="g-name" value={name} onChange={(e) => setName(e.target.value)} required /></div>
        <div className="field">
          <label htmlFor="g-description">What it means (optional)</label>
          <textarea id="g-description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="g-owner">Owner</label>
          <select id="g-owner" value={owner} onChange={(e) => setOwner(e.target.value)} required>
            {ownerMissing && <option value={goal.owner.id}>{goal.owner.name || 'Current owner'}</option>}
            {users.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="g-unit">For</label>
          <select id="g-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            <option value="">The whole company</option>
            {units.map((u) => <option key={u.id} value={u.id}>{unitLabel(u)}</option>)}
          </select>
          <div className="hint">A branch, department or team works towards this goal.</div>
        </div>
        <div className="field">
          <label htmlFor="g-parent">Part of goal</label>
          <select id="g-parent" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">None (a top goal)</option>
            {parentOptions.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <div className="hint">E.g. a team goal that adds up to its department&rsquo;s goal.</div>
          {fieldError(error, 'parent_goal_id') && <div className="field-error">{fieldError(error, 'parent_goal_id')}</div>}
        </div>
        <div className="field">
          <label htmlFor="g-priority">Priority</label>
          <select id="g-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {Object.entries(PRIORITY_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="g-perspective">Perspective</label>
          <select id="g-perspective" value={perspective} onChange={(e) => setPerspective(e.target.value)}>
            <option value="">Not themed</option>
            {PERSPECTIVES.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <div className="hint">Balanced scorecard area this goal supports.</div>
        </div>
        {editing && (
          <div className="field">
            <label htmlFor="g-status">Status</label>
            <select id="g-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(GOAL_STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <div className="hint">Only active goals are on the Scorecard.</div>
          </div>
        )}
        <div className="field">
          <label htmlFor="g-year">{editing ? 'Period' : 'Fiscal year'}</label>
          <select id="g-year" value={yearId} onChange={(e) => { setYearId(e.target.value); setPeriodId('') }}>
            {editing ? (
              <>
                <option value="">Keep: {goal.period?.name || 'not tied to a period'}</option>
                {goal.period && <option value={NO_PERIOD}>Not tied to a period</option>}
              </>
            ) : <option value="">Not tied to a period</option>}
            {years.map((y) => <option key={y.id} value={y.id}>{editing ? `Change to a period of ${y.code}` : y.code}</option>)}
          </select>
          {fieldError(error, 'period_id') && <div className="field-error">{fieldError(error, 'period_id')}</div>}
        </div>
        {yearId && yearId !== NO_PERIOD && (
          <div className="field">
            <label htmlFor="g-period">Period</label>
            <select id="g-period" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
              <option value="">The whole year</option>
              {(periods.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        )}
        <fieldset className="field" style={{ border: 0, padding: 0, margin: '8px 0' }}>
            <legend style={{ fontWeight: 600, marginBottom: 6 }}>KPIs that measure it</legend>
            <div className="hint" style={{ marginBottom: 6 }}>
              The goal&rsquo;s score is the weighted average of these KPIs&rsquo; achievement for the goal&rsquo;s company or unit.
            </div>
            {kpis.length === 0 && links.length === 0 && (
              <div className="muted small">
                {kpisState === 'no-access' ? 'You need access to KPIs to pick the ones that measure this goal.'
                  : kpisState === 'loading' ? 'Loading KPIs…'
                  : kpisState === 'error' ? 'The KPI list could not be loaded. Close this form and try again.'
                  : <>No KPIs yet. Add them on <Link to="/kpis">KPIs &amp; targets</Link>, then pick them here and give each a weight.</>}
              </div>
            )}
            {links.length > 0 && (
              <table>
                <thead><tr><th>KPI</th><th>Weight</th><th>Share</th><th /></tr></thead>
                <tbody>
                  {links.map((l, i) => (
                    <tr key={l.kpi_code}>
                      <td>{kpiName(l.kpi_code)}</td>
                      <td>
                        <input type="number" min="0.01" max="999" step="any" value={l.weight} style={{ width: 90 }} aria-label={`Weight of ${kpiName(l.kpi_code)}`}
                          onChange={(e) => setLinks((list) => list.map((x, j) => (j === i ? { ...x, weight: e.target.value } : x)))} />
                      </td>
                      <td className="muted small">{totalWeight > 0 ? `${Math.round(((Number(l.weight) || 0) / totalWeight) * 100)}%` : '—'}</td>
                      <td><button type="button" className="btn secondary small-btn" onClick={() => setLinks((list) => list.filter((_, j) => j !== i))}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {freeKpis.length > 0 && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                <select value={linkPick} onChange={(e) => setLinkPick(e.target.value)} aria-label="Add a KPI">
                  <option value="">Add a KPI…</option>
                  {freeKpis.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
                </select>
                <button type="button" className="btn secondary small-btn" disabled={!linkPick}
                  onClick={() => { setLinks((list) => [...list, { kpi_code: linkPick, weight: '1' }]); setLinkPick('') }}>Add</button>
              </div>
            )}
            {linkProblem && <div className="field-error">{linkProblem}</div>}
        </fieldset>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving || Boolean(linkProblem)} aria-busy={saving}>{saving ? 'Saving…' : editing ? 'Save goal' : 'Create goal'}</button>
        </div>
      </form>
    </Dialog>
  )
}
