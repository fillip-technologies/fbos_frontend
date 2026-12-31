import { useState } from 'react'
import { kpisApi } from '@/features/management/api.js'
import {
  kpiValue,
  RESULT_STATUS,
  scopeKind,
  scopeLabel,
  sortTargets,
  TARGET_STATUS,
  targetActions,
  targetProblem,
} from '@/features/management/kpis.js'
import { percent } from '@/features/management/utils.js'
import { friendlyMessage } from '@/shared/api/errors.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const RESULT_BADGE = { green: 'green', amber: 'amber', red: 'red' }

// Targets for one period: one KPI can have a target for the company, for each branch, department or
// team, and for each person. A target counts only once it is approved; until then it is a draft.
export default function KpiTargets({
  orgId, period, kpis, units, people, goals, canManage, canCalculate, canReadResults, creating, onCloseCreate,
}) {
  const periodId = period?.id
  const [kpiCode, setKpiCode] = useState('')
  const [kind, setKind] = useState('')
  const [editing, setEditing] = useState(null) // { target, mode: 'edit' | 'revise' }
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [calc, setCalc] = useState(null)

  const targets = useQuery(['kpi-targets', orgId, periodId], ({ signal }) => kpisApi.targets(orgId, { period_id: periodId }, { signal }), {
    enabled: Boolean(orgId && periodId),
  })
  const results = useQuery(['kpi-results', orgId, periodId], ({ signal }) => kpisApi.results(orgId, { period_id: periodId }, { signal }), {
    enabled: Boolean(orgId && periodId && canReadResults),
  })

  const unitName = (id) => units.find((u) => u.id === id)?.name
  const personName = (id) => people.find((p) => p.id === id)?.name
  const label = (scope) => scopeLabel(scope, { unitName, personName })
  const kpiByCode = new Map((kpis ?? []).map((k) => [k.code, k]))
  const resultFor = (t) =>
    (results.data ?? []).find(
      (r) => r.kpi.code === t.kpi.code && (r.scope.unit_id ?? null) === (t.scope.unit_id ?? null) &&
        (r.scope.user_id ?? null) === (t.scope.user_id ?? null) && (r.scope.vertical_id ?? null) === (t.scope.vertical_id ?? null)
    )

  const rows = sortTargets(
    (targets.data ?? []).filter((t) => (!kpiCode || t.kpi.code === kpiCode) && (!kind || scopeKind(t.scope) === kind) && t.status !== 'superseded'),
    label
  )
  const paged = usePageSlice(rows)
  const drafts = rows.filter((t) => t.status === 'draft')
  const kpiOptions = [...new Map((targets.data ?? []).map((t) => [t.kpi.code, t.kpi])).values()].sort((a, b) => a.name.localeCompare(b.name))

  const reload = () => { targets.reload(); if (canReadResults) results.reload() }

  async function run(id, action) {
    setBusyId(id)
    setActionError(null)
    try {
      await action()
      reload()
    } catch (err) {
      setActionError(err)
    }
    setBusyId(null)
  }

  async function submitDrafts() {
    setBusyId('all')
    setActionError(null)
    const failed = []
    for (const t of drafts) {
      try {
        await kpisApi.submitTarget(orgId, t.id, t.version)
      } catch (err) {
        failed.push(`${t.kpi.name} (${label(t.scope)}): ${friendlyMessage(err)}`)
      }
    }
    if (failed.length) setActionError(new Error(`${failed.length} not sent. ${failed.join(' · ')}`))
    setBusyId(null)
    reload()
  }

  async function calculate() {
    setBusyId('calc')
    setActionError(null)
    setCalc(null)
    try {
      const done = await kpisApi.calculate(orgId, { period_id: periodId })
      setCalc(done)
      reload()
    } catch (err) {
      setActionError(err)
    }
    setBusyId(null)
  }

  if (!period) return <div className="panel center-note">Choose a period.</div>
  return (
    <>
      <ErrorBanner error={targets.error || results.error} onRetry={reload} />
      <ErrorBanner error={actionError} />
      {calc && (
        <div className="panel small" role="status" style={{ marginBottom: 12 }}>
          Results for {period.name} worked out: {calc.calculated} changed, {calc.unchanged} already up to date.
        </div>
      )}
      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={kpiCode} onChange={(e) => setKpiCode(e.target.value)} aria-label="KPI">
          <option value="">Every KPI</option>
          {kpiOptions.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="For">
          <option value="">Company, units and people</option>
          <option value="company">Whole company</option>
          <option value="unit">Branches, departments, teams</option>
          <option value="person">People</option>
        </select>
        <div className="row-actions" style={{ marginLeft: 'auto' }}>
          {canManage && drafts.length > 0 && (
            <button className="btn secondary" disabled={busyId !== null} aria-busy={busyId === 'all'} onClick={submitDrafts}>
              Send {drafts.length === 1 ? 'the draft' : `${drafts.length} drafts`} for approval
            </button>
          )}
          {canCalculate && (
            <button className="btn secondary" disabled={busyId !== null || period.status === 'closed'} aria-busy={busyId === 'calc'} onClick={calculate}
              title={period.status === 'closed' ? 'This period is closed; its results are frozen.' : 'Work out every KPI result of this period again'}>
              Calculate results
            </button>
          )}
        </div>
      </div>

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th>KPI</th><th>For</th><th>Target</th><th>Stretch</th><th>Status</th>{canReadResults && <th>Actual so far</th>}<th /></tr>
          </thead>
          <tbody>
            {targets.loading ? <TableSkeleton cols={canReadResults ? 7 : 6} rows={4} /> : rows.length === 0 ? (
              <tr><td colSpan={canReadResults ? 7 : 6} className="center-note">
                {(targets.data ?? []).length === 0
                  ? canManage ? `No targets for ${period.name} yet. Set them with + Targets.` : `No targets for ${period.name} yet.`
                  : 'No target matches.'}
              </td></tr>
            ) : (
              paged.rows.map((t) => {
                const result = canReadResults ? resultFor(t) : null
                const kpi = kpiByCode.get(t.kpi.code)
                return (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{t.kpi.name}</div>
                      <div className="muted small mono">{t.kpi.code}</div>
                    </td>
                    <td>
                      {label(t.scope)}
                      {t.goal_id && <div className="muted small">For goal {goals.find((g) => g.id === t.goal_id)?.name || ''}</div>}
                    </td>
                    <td>{kpiValue(t.target_value, t.kpi.unit)}</td>
                    <td>{kpiValue(t.stretch_value, t.kpi.unit)}</td>
                    <td>
                      <StatusBadge status={t.status} label={TARGET_STATUS[t.status] || t.status} />
                      {t.revision_no > 1 && <div className="muted small">Revision {t.revision_no}</div>}
                    </td>
                    {canReadResults && (
                      <td className="small">
                        {result ? (
                          <>
                            {kpiValue(result.actual_value, t.kpi.unit)}
                            {result.achievement_pct != null && <span className="muted"> · {percent(result.achievement_pct)}</span>}
                            <div><StatusBadge status={RESULT_BADGE[result.status] || 'none'} label={RESULT_STATUS[result.status] || result.status} /></div>
                          </>
                        ) : <span className="muted">Not calculated</span>}
                      </td>
                    )}
                    <td>
                      {canManage && (
                        <div className="row-actions" style={{ gap: 6 }}>
                          {targetActions(t).includes('edit') && (
                            <button className="btn secondary small-btn" disabled={busyId !== null} onClick={() => setEditing({ target: t, mode: 'edit', kpi })}>Change</button>
                          )}
                          {targetActions(t).includes('submit') && (
                            <button className="btn small-btn" disabled={busyId !== null} aria-busy={busyId === t.id}
                              onClick={() => run(t.id, () => kpisApi.submitTarget(orgId, t.id, t.version))}>Send for approval</button>
                          )}
                          {targetActions(t).includes('revise') && period.status !== 'closed' && (
                            <button className="btn secondary small-btn" disabled={busyId !== null} onClick={() => setEditing({ target: t, mode: 'revise', kpi })}>Revise</button>
                          )}
                        </div>
                      )}
                      {t.status === 'pending_approval' && (
                        <button className="btn secondary small-btn" disabled={busyId !== null} aria-busy={busyId === t.id}
                          title="Pick up the approver's decision"
                          onClick={() => run(t.id, () => kpisApi.target(orgId, t.id))}>Check approval</button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paged.pagerProps} />

      {creating && (
        <TargetsDialog orgId={orgId} period={period} kpis={(kpis ?? []).filter((k) => k.status === 'active')}
          units={units} people={people} goals={goals} existing={targets.data ?? []}
          onClose={onCloseCreate} onSaved={() => { onCloseCreate(); reload() }} />
      )}
      {editing && (
        <TargetValueDialog orgId={orgId} target={editing.target} mode={editing.mode} kpi={editing.kpi} label={label(editing.target.scope)}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />
      )}
    </>
  )
}

// One KPI, one period: a row for the whole company, one per unit and one per person picked.
// Rows left blank make no target; rows that already have an open or approved target are shown, not repeated.
function TargetsDialog({ orgId, period, kpis, units, people, goals, existing, onClose, onSaved }) {
  const [kpiCode, setKpiCode] = useState(kpis[0]?.code || '')
  const [goalId, setGoalId] = useState('')
  const [values, setValues] = useState({}) // scopeKey -> { target, stretch }
  const [personIds, setPersonIds] = useState([])
  const [personPick, setPersonPick] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [problem, setProblem] = useState(null)
  const kpi = kpis.find((k) => k.code === kpiCode)

  const scopes = [
    { key: 'company', scope: {}, label: 'Whole company' },
    ...units.map((u) => ({ key: `u:${u.id}`, scope: { unit_id: u.id }, label: u.name, hint: u.unit_type })),
    ...personIds.map((id) => ({ key: `p:${id}`, scope: { user_id: id }, label: people.find((p) => p.id === id)?.name || 'A person', hint: 'person' })),
  ]
  const taken = (scope) =>
    existing.find(
      (t) => t.kpi.code === kpiCode && ['draft', 'pending_approval', 'approved'].includes(t.status) &&
        (t.scope.unit_id ?? null) === (scope.unit_id ?? null) && (t.scope.user_id ?? null) === (scope.user_id ?? null) && !t.scope.vertical_id
    )
  const set = (key, field, value) => setValues((v) => ({ ...v, [key]: { ...v[key], [field]: value } }))
  const filled = scopes.filter((s) => !taken(s.scope) && String(values[s.key]?.target ?? '').trim() !== '')

  async function submit(e) {
    e.preventDefault()
    if (!kpi) return setProblem('Choose a KPI.')
    if (!filled.length) return setProblem('Enter at least one target.')
    for (const s of filled) {
      const p = targetProblem(values[s.key].target, values[s.key].stretch ?? '', kpi.direction)
      if (p) return setProblem(`${s.label}: ${p}`)
    }
    setProblem(null)
    setSaving(true)
    setError(null)
    const failed = []
    for (const s of filled) {
      const v = values[s.key]
      try {
        await kpisApi.createTarget(orgId, {
          kpi_code: kpi.code, period_id: period.id, scope: s.scope, goal_id: goalId || null,
          target_value: Number(v.target), stretch_value: String(v.stretch ?? '').trim() === '' ? null : Number(v.stretch),
        })
      } catch (err) {
        failed.push(`${s.label}: ${friendlyMessage(err)}`)
      }
    }
    if (failed.length) {
      setError(new Error(`${filled.length - failed.length} saved, ${failed.length} not: ${failed.join(' · ')}`))
      setSaving(false)
      return
    }
    onSaved()
  }

  return (
    <Dialog title={`Targets for ${period.name}`} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        {problem && <div className="field-error" role="alert" style={{ marginBottom: 12 }}>{problem}</div>}
        {kpis.length === 0 ? (
          <div className="panel center-note">Add a KPI first, on the KPIs tab.</div>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div className="field">
                <label htmlFor="tg-kpi">KPI</label>
                <select id="tg-kpi" value={kpiCode} onChange={(e) => { setKpiCode(e.target.value); setValues({}) }}>
                  {kpis.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
                </select>
                {kpi && <div className="hint">{kpi.direction === 'lower_is_better' ? 'Lower is better.' : 'Higher is better.'}</div>}
              </div>
              <div className="field">
                <label htmlFor="tg-goal">Part of goal (optional)</label>
                <select id="tg-goal" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                  <option value="">None</option>
                  {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <div className="hint">The goal&rsquo;s owner can then follow these targets.</div>
              </div>
            </div>
            <div className="hint" style={{ margin: '4px 0 8px' }}>Leave a row blank for no target. Targets are saved as drafts; send them for approval afterwards.</div>
            <div style={{ maxHeight: 360, overflowY: 'auto', border: '1px solid var(--border, #e2e8f0)', borderRadius: 'var(--r)' }}>
              <table>
                <thead><tr><th>For</th><th>Target</th><th>Stretch (optional)</th></tr></thead>
                <tbody>
                  {scopes.map((s) => {
                    const already = taken(s.scope)
                    return (
                      <tr key={s.key}>
                        <td>
                          {s.label}
                          {s.hint && <span className="muted small"> ({s.hint})</span>}
                        </td>
                        {already ? (
                          <td colSpan={2} className="muted small">
                            Already {TARGET_STATUS[already.status]?.toLowerCase()}: {kpiValue(already.target_value, already.kpi.unit)}
                          </td>
                        ) : (
                          <>
                            <td><input type="number" step="any" value={values[s.key]?.target ?? ''} onChange={(e) => set(s.key, 'target', e.target.value)} aria-label={`Target for ${s.label}`} style={{ width: 130 }} /></td>
                            <td><input type="number" step="any" value={values[s.key]?.stretch ?? ''} onChange={(e) => set(s.key, 'stretch', e.target.value)} aria-label={`Stretch for ${s.label}`} style={{ width: 130 }} /></td>
                          </>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {people.length > 0 && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                <select value={personPick} onChange={(e) => setPersonPick(e.target.value)} aria-label="Add a person">
                  <option value="">Add a person…</option>
                  {people.filter((p) => !personIds.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name || p.email}</option>)}
                </select>
                <button type="button" className="btn secondary small-btn" disabled={!personPick}
                  onClick={() => { setPersonIds((ids) => [...ids, personPick]); setPersonPick('') }}>Add row</button>
              </div>
            )}
          </>
        )}
        <div className="row-actions" style={{ marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving || !kpis.length} aria-busy={saving}>
            {saving ? 'Saving…' : filled.length > 1 ? `Save ${filled.length} targets` : 'Save target'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

// Change a draft's numbers, or start a revision of an approved or rejected target.
function TargetValueDialog({ orgId, target, mode, kpi, label, onClose, onSaved }) {
  const [value, setValue] = useState(String(target.target_value))
  const [stretch, setStretch] = useState(target.stretch_value != null ? String(target.stretch_value) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const problem = targetProblem(value, stretch, kpi?.direction)

  async function submit(e) {
    e.preventDefault()
    if (problem) return
    setSaving(true)
    setError(null)
    const body = { target_value: Number(value), stretch_value: stretch.trim() === '' ? null : Number(stretch) }
    try {
      await (mode === 'edit' ? kpisApi.updateTarget(orgId, target.id, target.version, body) : kpisApi.reviseTarget(orgId, target.id, body))
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`${mode === 'edit' ? 'Change target' : 'Revise target'}: ${target.kpi.name}, ${label}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        {mode === 'revise' && (
          <p className="muted small">The current target ({kpiValue(target.target_value, target.kpi.unit)}) stays in force until the revision is approved.</p>
        )}
        <div className="field">
          <label htmlFor="tv-value">Target</label>
          <input id="tv-value" type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="tv-stretch">Stretch (optional)</label>
          <input id="tv-stretch" type="number" step="any" value={stretch} onChange={(e) => setStretch(e.target.value)} />
        </div>
        {problem && <div className="field-error">{problem}</div>}
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving || Boolean(problem)} aria-busy={saving}>{saving ? 'Saving…' : mode === 'edit' ? 'Save' : 'Save revision as draft'}</button>
        </div>
      </form>
    </Dialog>
  )
}
