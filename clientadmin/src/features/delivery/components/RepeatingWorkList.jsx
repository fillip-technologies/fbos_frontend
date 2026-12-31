import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { recurringApi } from '@/features/delivery/api.js'
import { buildAssigneeFields, defaultAssigneeConfig, describeAssigneeRule, isAssigneeConfigValid } from '@/features/delivery/assigneeRules.js'
import AssigneeRolePicker from '@/features/delivery/components/AssigneeRolePicker.jsx'
import RepeatPicker from '@/features/delivery/components/RepeatPicker.jsx'
import { buildRepeatPayload, parseRepeatConfig } from '@/features/delivery/repeatRules.js'
import useAssignablePeople from '@/features/delivery/useAssignablePeople.js'
import { formatDay } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

function day(iso) {
  if (!iso) return '—'
  return formatDay(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}Z`)
}

export default function RepeatingWorkList({ orgId, names }) {
  const { user: me } = useAuth()
  const [params, setParams] = useSearchParams()
  const selectedRuleId = params.get('rule') || ''
  const canManage = hasAccess(me, ACCESS.manageTasks)
  const [mineOnly, setMineOnly] = useState(!canManage)
  const { data, error, loading, reload } = useQuery(
    ['recurring-rules', orgId, 'list', mineOnly ? 'mine' : 'all'],
    ({ signal }) => recurringApi.listAll(orgId, mineOnly ? { mine: true } : {}, { signal }),
    { enabled: Boolean(orgId) }
  )

  const rules = data?.data ?? []

  return (
    <div>
      <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0 }}>Repeating work</h3>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Tasks and checklists that are made automatically on a schedule or when the previous one finishes.
          </p>
        </div>
      </div>
      {canManage && (
        <div className="version-tabs" role="group" aria-label="Which repeating rules">
          <button type="button" className={mineOnly ? 'version-tab active' : 'version-tab'} aria-pressed={mineOnly} onClick={() => setMineOnly(true)}>Mine & my teams</button>
          <button type="button" className={!mineOnly ? 'version-tab active' : 'version-tab'} aria-pressed={!mineOnly} onClick={() => setMineOnly(false)}>Whole company</button>
        </div>
      )}

      <ErrorBanner error={error} onRetry={reload} />

      {loading ? (
        <div className="panel muted">Loading repeating work…</div>
      ) : rules.length === 0 ? (
        <div className="panel muted">
          No repeating work rules yet. Turn on “Make this task repeat” when creating a task, or click “Make this repeat” on any task.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {rules.map((rule) => (
            <RepeatingRuleCard
              key={rule.id}
              orgId={orgId}
              rule={rule}
              names={names}
              me={me}
              canManage={canManage}
              highlighted={selectedRuleId === rule.id}
              onClearHighlight={() => {
                const next = new URLSearchParams(params)
                next.delete('rule')
                setParams(next, { replace: true })
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function RepeatingRuleCard({ orgId, rule, names, me, canManage, highlighted, onClearHighlight }) {
  const [editing, setEditing] = useState(false)
  useHoldLive(editing)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  const [repeatCfg, setRepeatCfg] = useState(() => parseRepeatConfig(rule))
  const [teamId, setTeamId] = useState(rule.owning_unit?.id ?? '')
  const [assigneeCfg, setAssigneeCfg] = useState(() =>
    defaultAssigneeConfig({
      personId: rule.assignee?.id ?? '',
      rule: rule.assignee_rule ?? null,
      owningUnitId: rule.owning_unit?.id ?? '',
    })
  )
  const [reviewerId, setReviewerId] = useState(rule.reviewer?.id ?? '')

  const assignable = useAssignablePeople(orgId, teamId)
  const people = names.people || [me].filter(Boolean)
  const units = (names.units || []).filter((u) => u.status !== 'inactive')
  const title = rule.blueprint?.title || (rule.template_code ? `Checklist: ${rule.template_code}` : 'Repeating rule')
  const isPersonal = !rule.owning_unit
  const isCreator = rule.created_by?.id === me?.id
  const canEdit = canManage || (isPersonal && isCreator)

  async function applyUpdate(body) {
    setBusy(true)
    setErr(null)
    try {
      await recurringApi.update(orgId, rule, body)
      invalidate(['recurring-rules', orgId])
      setEditing(false)
      setConfirmEnd(false)
    } catch (e) {
      setErr(e)
    } finally {
      setBusy(false)
    }
  }

  function saveEdit(e) {
    e.preventDefault()
    const payload = buildRepeatPayload(repeatCfg)
    const body = {
      rrule: payload.rrule,
      rdates: payload.rdates,
      timezone: payload.timezone,
      ends_at: payload.ends_at ?? null,
      on_non_working_day: payload.on_non_working_day,
      mode: payload.mode,
      skip_short_months: payload.skip_short_months,
      due_in_days: payload.due_in_days ?? null,
      reviewer_user_id: reviewerId || null,
    }
    if (!isPersonal || canManage) {
      body.owning_unit_id = teamId || null
      Object.assign(body, buildAssigneeFields(assigneeCfg, { fallbackUnitId: teamId, includeClearRule: true }))
    }
    applyUpdate(body)
  }

  const tone = rule.status === 'active' ? 'done' : rule.status === 'paused' ? 'blocked' : 'cancelled'

  return (
    <div className="panel" style={highlighted ? { outline: '2px solid var(--brand)' } : undefined}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong>{title}</strong>
            <StatusBadge status={tone} label={rule.status} />
            {rule.mode === 'after_done' && <span className="badge">After completion</span>}
            {isPersonal && <span className="badge">Personal</span>}
          </div>
          {rule.source?.type === 'delivery.template_task' && (
            <div className="muted small" style={{ marginTop: 4 }}>
              From template: {rule.source.label || 'a project template'}
            </div>
          )}
          <div className="muted small" style={{ marginTop: 4 }}>
            {rule.summary || rule.rrule || 'Custom dates'}
          </div>
          <div className="muted small" style={{ marginTop: 4 }}>
            {rule.owning_unit ? `Team: ${names.unitName(rule.owning_unit)}` : 'Personal'}
            {rule.assignee_rule
              ? ` · Rule: ${describeAssigneeRule(rule.assignee_rule, { unitName: (id) => names.unitName({ id }) })}`
              : rule.assignee
                ? ` · Given to ${names.personName(rule.assignee)}`
                : ''}
            {rule.reviewer ? ` · Checked by ${names.personName(rule.reviewer)}` : ''}
            {rule.status === 'active' && rule.next_run_at ? ` · Next: ${day(rule.next_run_at)}` : ''}
            {rule.last_run_at ? ` · Last made: ${day(rule.last_run_at)}` : ''}
          </div>
        </div>

        <div className="row-actions">
          {highlighted && <button type="button" className="link-btn" onClick={onClearHighlight}>Clear filter</button>}
          {canEdit && rule.status !== 'ended' && !editing && (
            <>
              <button
                type="button"
                className="btn secondary small-btn"
                disabled={busy}
                onClick={() => applyUpdate({ status: rule.status === 'paused' ? 'active' : 'paused' })}
              >
                {rule.status === 'paused' ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                className="btn secondary small-btn"
                disabled={busy}
                onClick={() => {
                  setRepeatCfg(parseRepeatConfig(rule))
                  setTeamId(rule.owning_unit?.id ?? '')
                  setAssigneeCfg(
                    defaultAssigneeConfig({
                      personId: rule.assignee?.id ?? '',
                      rule: rule.assignee_rule ?? null,
                      owningUnitId: rule.owning_unit?.id ?? '',
                    })
                  )
                  setReviewerId(rule.reviewer?.id ?? '')
                  setEditing(true)
                }}
              >
                Edit schedule
              </button>
              {confirmEnd ? (
                <>
                  <button type="button" className="btn danger small-btn" disabled={busy} onClick={() => applyUpdate({ status: 'ended' })}>
                    Confirm end
                  </button>
                  <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => setConfirmEnd(false)}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => setConfirmEnd(true)}>
                  End
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <ErrorBanner error={err} />

      {editing && (
        <form onSubmit={saveEdit} style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
          {!isPersonal || canManage ? (
            <div className="grid-3">
              <div className="field">
                <label htmlFor={`rr_${rule.id}_team`}>Team</label>
                <select
                  id={`rr_${rule.id}_team`}
                  value={teamId}
                  disabled={Boolean(rule.template_code)}
                  onChange={(e) => {
                    const nextTeam = e.target.value
                    setTeamId(nextTeam)
                    setAssigneeCfg((cfg) => ({ ...cfg, personId: '', unitId: cfg.unitId || nextTeam }))
                  }}
                >
                  {!rule.template_code && <option value="">Personal (just me)</option>}
                  {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
              <AssigneeRolePicker
                orgId={orgId}
                owningUnitId={teamId}
                names={names}
                assignablePeople={teamId ? assignable.people : people}
                assignableMeta={{ teamOnly: assignable.teamOnly, error: assignable.error }}
                me={me}
                value={assigneeCfg}
                onChange={setAssigneeCfg}
                emptyPersonLabel={teamId ? 'Team queue' : 'Creator'}
                label="Given to"
                idPrefix={`rr_${rule.id}_assignee`}
              />
              <div className="field">
                <label htmlFor={`rr_${rule.id}_reviewer`}>Checked by</label>
                <select id={`rr_${rule.id}_reviewer`} value={reviewerId} onChange={(e) => setReviewerId(e.target.value)}>
                  <option value="">None</option>
                  {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
            </div>
          ) : null}

          <RepeatPicker orgId={orgId} owningUnitId={teamId || null} value={repeatCfg} onChange={setRepeatCfg} includeDueInDays idPrefix={`rr_${rule.id}`} />

          <div className="row-actions" style={{ marginTop: 10 }}>
            <button type="submit" className="btn" disabled={busy || (( !isPersonal || canManage ) && !isAssigneeConfigValid(assigneeCfg, teamId))} aria-busy={busy}>Save changes</button>
            <button type="button" className="btn secondary" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}
