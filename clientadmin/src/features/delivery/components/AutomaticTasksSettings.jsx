import { useState } from 'react'
import { setupApi } from '@/features/delivery/api.js'
import { ROLE_KINDS, describeAssigneeRule } from '@/features/delivery/assigneeRules.js'
import {
  buildAutomaticTaskPatch,
  effectiveAutomaticRule,
  groupCatalogByArea,
} from '@/features/delivery/myWork.js'
import { getPositions } from '@/features/people/api.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

function sameRule(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

// Per-event toggles, due-day offsets, and role assignment overrides for W5 automatic tasks.
export default function AutomaticTasksSettings({ orgId, names, canManage = true }) {
  const { data: settings, error: loadError, reload, setData } = useQuery(
    ['delivery-settings', orgId],
    ({ signal }) => setupApi.settings(orgId, { signal }),
    { enabled: Boolean(orgId) }
  )
  const { data: posData } = useLookup(
    ['people-positions', orgId],
    ({ signal }) => getPositions({ limit: 100 }, { signal }).catch(() => ({ data: [] })),
    { enabled: Boolean(orgId) }
  )
  const positions = Array.isArray(posData) ? posData : (posData?.data ?? posData?.items ?? [])
  const units = (names?.units ?? []).filter((u) => u.status !== 'inactive')
  const [busyKey, setBusyKey] = useState(null)
  const [editingKey, setEditingKey] = useState(null)
  const [draftDue, setDraftDue] = useState(0)
  const [draftRoleMode, setDraftRoleMode] = useState('default')
  const [draftRoleType, setDraftRoleType] = useState('record_owner')
  const [draftUnitId, setDraftUnitId] = useState('')
  const [draftPositionId, setDraftPositionId] = useState('')
  const [draftManagerUser, setDraftManagerUser] = useState('creator')
  const [error, setError] = useState(null)

  const positionName = (id) => {
    const p = positions.find((x) => x.id === id)
    return p ? (p.title || p.name || p.code || '') : ''
  }

  async function saveEventPatch(eventEntry, patch) {
    setBusyKey(eventEntry.key)
    setError(null)
    try {
      const updated = await setupApi.updateSettings(
        orgId,
        settings,
        buildAutomaticTaskPatch(settings, eventEntry, patch)
      )
      setData(updated)
      invalidate(['delivery-settings', orgId])
      setEditingKey(null)
    } catch (err) {
      setError(err)
    } finally {
      setBusyKey(null)
    }
  }

  function startEdit(entry, current) {
    setEditingKey(entry.key)
    setDraftDue(current.due_in_days ?? 0)
    const isDefault = sameRule(current.assignee_rule, entry.default_assignee_rule)
    setDraftRoleMode(isDefault ? 'default' : 'custom')
    const rule = current.assignee_rule || entry.default_assignee_rule || { type: 'record_owner' }
    setDraftRoleType(rule.type || 'record_owner')
    setDraftUnitId(rule.unit_id || '')
    setDraftPositionId(rule.position_id || '')
    setDraftManagerUser(rule.user || 'creator')
  }

  function buildDraftRule(entry) {
    if (draftRoleMode === 'default') return entry.default_assignee_rule ?? null
    if (draftRoleType === 'unit_head') return draftUnitId ? { type: 'unit_head', unit_id: draftUnitId } : null
    if (draftRoleType === 'position') return draftPositionId ? { type: 'position', position_id: draftPositionId } : null
    if (draftRoleType === 'manager_of') return { type: 'manager_of', user: draftManagerUser }
    return { type: 'record_owner' }
  }

  if (!settings) {
    return loadError ? <ErrorBanner error={loadError} onRetry={reload} /> : <PanelSkeleton />
  }

  const catalog = settings.automatic_task_catalog || []
  const groups = groupCatalogByArea(catalog)

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="panel">
        <h2 style={{ marginTop: 0, fontSize: 17 }}>Automatic tasks</h2>
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          Tasks created automatically from day-to-day company events so nothing slips through the cracks. All rules start on and close automatically when the matching follow-up happens.
        </p>
        <ErrorBanner error={error} onRetry={reload} />
      </div>

      {groups.map((group) => (
        <section key={group.area} className="panel">
          <h3 style={{ marginTop: 0, fontSize: 16 }}>{group.area}</h3>
          <div style={{ display: 'grid', gap: 10 }}>
            {group.items.map((entry) => {
              const current = effectiveAutomaticRule(settings, entry)
              const busy = busyKey === entry.key
              const isEditing = editingKey === entry.key
              const isCustomAssignee = !sameRule(current.assignee_rule, entry.default_assignee_rule)
              const assigneeSummary = isCustomAssignee
                ? describeAssigneeRule(current.assignee_rule, {
                    unitName: (id) => (names?.unitName ? names.unitName({ id }) : ''),
                    positionName,
                  }) || entry.default_assignee_label
                : `${entry.default_assignee_label} (default)`

              return (
                <div
                  key={entry.key}
                  style={{
                    border: '1px solid var(--line)',
                    borderRadius: 'var(--r-lg)',
                    padding: '12px 14px',
                    background: current.enabled ? 'var(--surface)' : 'var(--sunken)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                    <label className="inline-check" style={{ margin: 0, flex: '1 1 260px', alignItems: 'flex-start' }}>
                      <input
                        type="checkbox"
                        checked={current.enabled}
                        disabled={!canManage || busy}
                        aria-busy={busy}
                        onChange={(e) => saveEventPatch(entry, { enabled: e.target.checked })}
                      />
                      <span>
                        <strong>{entry.label}</strong>
                        <div className="muted small" style={{ marginTop: 2 }}>{entry.description}</div>
                      </span>
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span className="muted small">
                        Due {current.due_in_days === 0 ? 'same day' : `+${current.due_in_days}d`} · {assigneeSummary}
                      </span>
                      {canManage && !isEditing && (
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          disabled={busy}
                          onClick={() => startEdit(entry, current)}
                        >
                          Customize
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div
                      style={{
                        marginTop: 12,
                        paddingTop: 12,
                        borderTop: '1px dashed var(--line)',
                        display: 'grid',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <label className="field" style={{ margin: 0, width: 150 }}>
                          <span>Due offset (days)</span>
                          <input
                            type="number"
                            min={0}
                            max={3650}
                            value={draftDue}
                            onChange={(e) => setDraftDue(Math.max(0, Number(e.target.value) || 0))}
                          />
                        </label>
                        <label className="field" style={{ margin: 0, minWidth: 200 }}>
                          <span>Who gets it</span>
                          <select value={draftRoleMode} onChange={(e) => setDraftRoleMode(e.target.value)}>
                            <option value="default">Default ({entry.default_assignee_label})</option>
                            <option value="custom">Choose role in company…</option>
                          </select>
                        </label>
                        {draftRoleMode === 'custom' && (
                          <label className="field" style={{ margin: 0, minWidth: 220 }}>
                            <span>Role</span>
                            <select value={draftRoleType} onChange={(e) => setDraftRoleType(e.target.value)}>
                              {ROLE_KINDS.map((k) => (
                                <option key={k.key} value={k.key}>{k.label}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        {draftRoleMode === 'custom' && draftRoleType === 'unit_head' && (
                          <label className="field" style={{ margin: 0, minWidth: 220 }}>
                            <span>Team / unit</span>
                            <select value={draftUnitId} onChange={(e) => setDraftUnitId(e.target.value)}>
                              <option value="">Choose team / unit…</option>
                              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                          </label>
                        )}
                        {draftRoleMode === 'custom' && draftRoleType === 'position' && (
                          <label className="field" style={{ margin: 0, minWidth: 220 }}>
                            <span>Budgeted position</span>
                            <select value={draftPositionId} onChange={(e) => setDraftPositionId(e.target.value)}>
                              <option value="">Choose position…</option>
                              {positions.map((p) => (
                                <option key={p.id} value={p.id}>{p.title || p.name}{p.code ? ` (${p.code})` : ''}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        {draftRoleMode === 'custom' && draftRoleType === 'manager_of' && (
                          <label className="field" style={{ margin: 0, minWidth: 220 }}>
                            <span>Whose manager</span>
                            <select value={draftManagerUser} onChange={(e) => setDraftManagerUser(e.target.value)}>
                              <option value="creator">Task creator’s manager</option>
                              <option value="assignee">Record owner’s manager</option>
                            </select>
                          </label>
                        )}
                      </div>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn small-btn"
                          disabled={
                            busy
                            || (draftRoleMode === 'custom' && draftRoleType === 'unit_head' && !draftUnitId)
                            || (draftRoleMode === 'custom' && draftRoleType === 'position' && !draftPositionId)
                          }
                          onClick={() => saveEventPatch(entry, {
                            due_in_days: draftDue,
                            assignee_rule: buildDraftRule(entry),
                          })}
                        >
                          {busy ? 'Saving…' : 'Save rule'}
                        </button>
                        <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => setEditingKey(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
