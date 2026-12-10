import {
  ASSIGN_MODES,
  ROLE_KINDS,
  describeAssigneeRule,
} from '@/features/delivery/assigneeRules.js'
import AssigneeOptions from '@/features/delivery/components/AssigneeOptions.jsx'
import { getPositions } from '@/features/people/api.js'
import { useLookup } from '@/shared/api/useQuery.js'

// Toggle between picking a specific person or a dynamic company role/place (head of unit,
// reporting manager, linked record owner, or holder of a budgeted position).
export default function AssigneeRolePicker({
  orgId,
  owningUnitId = '',
  names,
  assignablePeople = null,
  assignableMeta = {},
  me,
  value,
  onChange,
  emptyPersonLabel = 'Leave for team to decide',
  allowReferenceUser = true,
  label = 'Who does it?',
  idPrefix = 'assignee',
}) {
  const { data: posData } = useLookup(
    ['people-positions', orgId],
    () => getPositions({ limit: 100 }).catch(() => ({ data: [] })),
    { enabled: Boolean(orgId) }
  )
  const positions = Array.isArray(posData) ? posData : (posData?.data ?? posData?.items ?? [])
  const units = (names?.units ?? []).filter((u) => u.status !== 'inactive')
  const mode = value?.mode === ASSIGN_MODES.role ? ASSIGN_MODES.role : ASSIGN_MODES.person

  const set = (patch) => onChange({ ...value, ...patch })
  const positionName = (id) => {
    const p = positions.find((x) => x.id === id)
    return p ? (p.title || p.name || p.code || '') : ''
  }

  return (
    <div className="field">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <label htmlFor={`${idPrefix}_picker`} style={{ margin: 0 }}>{label}</label>
        <div className="segmented" role="group" aria-label="Assignment mode">
          <button
            type="button"
            className={mode === ASSIGN_MODES.person ? 'active' : ''}
            aria-pressed={mode === ASSIGN_MODES.person}
            onClick={() => set({ mode: ASSIGN_MODES.person })}
          >
            A specific person
          </button>
          <button
            type="button"
            className={mode === ASSIGN_MODES.role ? 'active' : ''}
            aria-pressed={mode === ASSIGN_MODES.role}
            onClick={() => set({ mode: ASSIGN_MODES.role, unitId: value?.unitId || owningUnitId || '' })}
          >
            A role in the company
          </button>
        </div>
      </div>

      {mode === ASSIGN_MODES.person ? (
        <>
          <select id={`${idPrefix}_picker`} value={value?.personId || ''} onChange={(e) => set({ personId: e.target.value })}>
            <option value="">{emptyPersonLabel}</option>
            <AssigneeOptions people={assignablePeople} me={me} />
          </select>
          {assignableMeta.teamOnly && <div className="hint">Only people in this team can be given its tasks.</div>}
          {assignableMeta.error && <div className="hint">The team’s people couldn’t be loaded, so only you are offered.</div>}
        </>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <select
            id={`${idPrefix}_picker`}
            aria-label="Which role"
            value={value?.roleType || 'unit_head'}
            onChange={(e) => set({
              roleType: e.target.value,
              unitId: value?.unitId || owningUnitId || '',
            })}
          >
            {ROLE_KINDS.map((k) => (
              <option key={k.key} value={k.key}>{k.label}</option>
            ))}
          </select>

          {value?.roleType === 'unit_head' && (
            <select
              aria-label="Head of which unit"
              value={value.unitId || owningUnitId || ''}
              onChange={(e) => set({ unitId: e.target.value })}
              required
            >
              <option value="">Choose team / unit…</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          )}

          {value?.roleType === 'manager_of' && (
            <div style={{ display: 'grid', gap: 6 }}>
              <select
                aria-label="Whose manager"
                value={value.managerUser || 'creator'}
                onChange={(e) => set({ managerUser: e.target.value })}
              >
                <option value="creator">Task creator’s reporting manager</option>
                <option value="assignee">Selected person’s reporting manager</option>
              </select>
              {allowReferenceUser && value.managerUser === 'assignee' && (
                <select
                  aria-label="Reference person"
                  value={value.personId || ''}
                  onChange={(e) => set({ personId: e.target.value })}
                >
                  <option value="">Default to creator</option>
                  <AssigneeOptions people={names?.people ?? assignablePeople} me={me} />
                </select>
              )}
            </div>
          )}

          {value?.roleType === 'position' && (
            <select
              aria-label="Budgeted position"
              value={value.positionId || ''}
              onChange={(e) => set({ positionId: e.target.value })}
              required
            >
              <option value="">{positions.length ? 'Choose position…' : 'No positions available'}</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title || p.name}{p.code ? ` (${p.code})` : ''}
                </option>
              ))}
            </select>
          )}

          {value?.roleType === 'record_owner' && (
            <div className="hint" style={{ margin: 0 }}>
              Assigned to whoever owns the linked project or sales record; left in the team queue if none.
            </div>
          )}

          {value?.roleType && (
            <div className="hint" style={{ margin: 0 }}>
              Resolves to: <strong>
                {describeAssigneeRule(
                  value.roleType === 'unit_head'
                    ? { type: 'unit_head', unit_id: value.unitId || owningUnitId }
                    : value.roleType === 'position'
                      ? { type: 'position', position_id: value.positionId }
                      : value.roleType === 'manager_of'
                        ? { type: 'manager_of', user: value.managerUser || 'creator' }
                        : { type: 'record_owner' },
                  {
                    unitName: (id) => (names?.unitName ? names.unitName({ id }) : ''),
                    positionName,
                  }
                )}
              </strong>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
