import { checklistTemplateOptions, taskTypeOptions, teamOptions } from '@/features/sales/api.js'
import {
  GIVEN_TO,
  MAX_DUE_DAYS,
  MAX_ITEMS,
  MONTHS,
  REPEAT_KINDS,
  WEEKDAYS,
  describeRepeat,
  emptyRow,
} from '@/features/sales/recurringWork.js'
import { useLookup } from '@/shared/api/useQuery.js'

const MONTH_DAYS = [...Array.from({ length: 28 }, (_, i) => [i + 1, `Day ${i + 1}`]), [-1, 'Last day']]

// The tasks an offering is delivered as, repeating (S-5). `rows` come from
// `rowsFromRecurringWork`; `onChange(rows)` gets the edited list. Lists the editor can't read
// (no access to teams, task types or templates) just leave that choice empty.
export default function RecurringWorkEditor({ orgId, rows, onChange, disabled = false, idPrefix = 'rw' }) {
  const enabled = Boolean(orgId)
  const { data: teams } = useLookup(['org-units', orgId, 'all'], ({ signal }) => teamOptions(orgId, { signal }), { enabled })
  const { data: taskTypes } = useLookup(['offering-task-types', orgId], ({ signal }) => taskTypeOptions(orgId, { signal }), { enabled })
  const { data: templates } = useLookup(['offering-checklist-templates', orgId], ({ signal }) => checklistTemplateOptions(orgId, { signal }), {
    enabled,
  })
  const activeTeams = (teams ?? []).filter((t) => t.status !== 'archived' && t.status !== 'inactive')

  const update = (index, patch) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  const updateRepeat = (index, patch) => update(index, { repeat: { ...rows[index].repeat, ...patch } })
  const remove = (index) => onChange(rows.filter((_, i) => i !== index))

  function toggleWeekday(index, code) {
    const current = rows[index].repeat.weekdays || []
    const next = current.includes(code) ? current.filter((d) => d !== code) : [...current, code]
    if (next.length) updateRepeat(index, { weekdays: next })
  }

  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: '6px 0 12px' }}>
      <legend style={{ fontWeight: 600 }}>Recurring work</legend>
      <div className="hint" style={{ marginBottom: 8 }}>
        When a project is made from a contract for this offering, these tasks repeat on that project. Billing is not affected.
      </div>
      {rows.map((row, index) => {
        const id = `${idPrefix}-${index}`
        return (
          <div key={row.saved ? row.code : `new-${index}`} className="inline-panel" style={{ marginTop: 0, marginBottom: 8 }}>
            <div className="grid-3">
              <div className="field">
                <label htmlFor={`${id}-title`}>Title *</label>
                <input id={`${id}-title`} maxLength={255} disabled={disabled} value={row.title} onChange={(e) => update(index, { title: e.target.value })} />
                {row.saved && <div className="hint mono">{row.code}</div>}
              </div>
              <div className="field">
                <label htmlFor={`${id}-repeat`}>Repeat</label>
                {row.repeat.kind === 'other' ? (
                  <div className="muted small mono" id={`${id}-repeat`}>{row.repeat.raw}</div>
                ) : (
                  <select id={`${id}-repeat`} disabled={disabled} value={row.repeat.kind} onChange={(e) => updateRepeat(index, { kind: e.target.value })}>
                    {REPEAT_KINDS.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                )}
                <div className="hint">{describeRepeat(row.repeat)}</div>
              </div>
              <div className="field">
                <label htmlFor={`${id}-due`}>Due after (days)</label>
                <input
                  id={`${id}-due`}
                  type="number"
                  min="0"
                  max={MAX_DUE_DAYS}
                  step="1"
                  disabled={disabled}
                  value={row.dueInDays}
                  onChange={(e) => update(index, { dueInDays: e.target.value })}
                />
              </div>
            </div>

            {row.repeat.kind === 'weekly' && (
              <div className="row-actions" role="group" aria-label="Days of the week" style={{ marginBottom: 8 }}>
                {WEEKDAYS.map(([code, label]) => (
                  <label key={code} className="inline-check">
                    <input type="checkbox" disabled={disabled} checked={(row.repeat.weekdays || []).includes(code)} onChange={() => toggleWeekday(index, code)} />
                    {label}
                  </label>
                ))}
              </div>
            )}
            {['monthly', 'quarterly', 'yearly'].includes(row.repeat.kind) && (
              <div className="grid-3">
                {row.repeat.kind === 'yearly' && (
                  <div className="field">
                    <label htmlFor={`${id}-month`}>Month</label>
                    <select id={`${id}-month`} disabled={disabled} value={row.repeat.month} onChange={(e) => updateRepeat(index, { month: Number(e.target.value) })}>
                      {MONTHS.map((name, i) => (
                        <option key={name} value={i + 1}>{name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="field">
                  <label htmlFor={`${id}-day`}>On</label>
                  <select id={`${id}-day`} disabled={disabled} value={row.repeat.monthDay} onChange={(e) => updateRepeat(index, { monthDay: Number(e.target.value) })}>
                    {MONTH_DAYS.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid-3">
              <div className="field">
                <label htmlFor={`${id}-template`}>Checklist template</label>
                <select id={`${id}-template`} disabled={disabled} value={row.templateCode} onChange={(e) => update(index, { templateCode: e.target.value })}>
                  <option value="">None</option>
                  {row.templateCode && !(templates ?? []).some((t) => t.code === row.templateCode) && (
                    <option value={row.templateCode}>{row.templateCode}</option>
                  )}
                  {(templates ?? []).map((t) => (
                    <option key={t.code} value={t.code}>{t.title_template} ({t.code})</option>
                  ))}
                </select>
                <div className="hint">Optional. Its title and checklist are used.</div>
              </div>
              <div className="field">
                <label htmlFor={`${id}-type`}>Task type</label>
                <select
                  id={`${id}-type`}
                  disabled={disabled || Boolean(row.templateCode)}
                  value={row.templateCode ? '' : row.taskTypeCode}
                  onChange={(e) => update(index, { taskTypeCode: e.target.value })}
                >
                  <option value="">{row.templateCode ? 'From the template' : 'The usual task'}</option>
                  {row.taskTypeCode && !(taskTypes ?? []).some((t) => t.code === row.taskTypeCode) && (
                    <option value={row.taskTypeCode}>{row.taskTypeCode}</option>
                  )}
                  {(taskTypes ?? []).map((t) => (
                    <option key={t.code} value={t.code}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor={`${id}-team`}>Team</label>
                <select
                  id={`${id}-team`}
                  disabled={disabled}
                  value={row.unitId}
                  onChange={(e) => update(index, { unitId: e.target.value, ...(e.target.value ? {} : row.givenTo === 'unit_head' ? { givenTo: 'team' } : {}) })}
                >
                  <option value="">The project’s team</option>
                  {row.unitId && !activeTeams.some((t) => t.id === row.unitId) && <option value={row.unitId}>A team</option>}
                  {activeTeams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid-3">
              <div className="field">
                <label htmlFor={`${id}-given`}>Given to</label>
                <select id={`${id}-given`} disabled={disabled} value={row.givenTo} onChange={(e) => update(index, { givenTo: e.target.value, keptRule: null })}>
                  {GIVEN_TO.map(([value, label]) => (
                    <option key={value} value={value} disabled={value === 'unit_head' && !row.unitId}>{label}</option>
                  ))}
                </select>
                {row.keptRule && <div className="hint">Set elsewhere; kept as it is.</div>}
              </div>
            </div>
            {!disabled && (
              <div className="row-actions">
                <button type="button" className="btn secondary small-btn" onClick={() => remove(index)}>Remove</button>
              </div>
            )}
          </div>
        )
      })}
      {!disabled && rows.length < MAX_ITEMS && (
        <button type="button" className="btn secondary small-btn" onClick={() => onChange([...rows, emptyRow()])}>
          + Add repeating task
        </button>
      )}
    </fieldset>
  )
}
