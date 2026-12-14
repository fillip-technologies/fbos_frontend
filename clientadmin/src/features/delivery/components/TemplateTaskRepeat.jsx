import { useState } from 'react'
import RepeatPicker from '@/features/delivery/components/RepeatPicker.jsx'
import { buildRepeatPayload, parseRepeatConfig } from '@/features/delivery/repeatRules.js'
import { UNTIL_LABELS } from '@/features/delivery/templatePlan.js'

// A template task's repeat as the API keeps it, from the picker's settings.
function toRepeat(cfg, until) {
  const payload = buildRepeatPayload(cfg)
  return {
    rrule: payload.rrule,
    rdates: payload.rdates || [],
    timezone: payload.timezone,
    ...(payload.due_in_days != null ? { due_in_days: payload.due_in_days } : {}),
    ...(until ? { until } : {}),
    mode: payload.mode,
  }
}

// "Repeat this task" for a project template's task, in the template editor and on the install
// screen. `value` is the repeat ({ rrule, rdates, timezone, due_in_days, until, mode }) or null.
// A repeating task is installed as repeating work whose tasks land in its stage on the board.
// `startsOn` (YYYY-MM-DD, the install screen) lets the picker's preview count from the task's start.
export default function TemplateTaskRepeat({
  orgId,
  value,
  onChange,
  idPrefix,
  label = 'Repeat this task',
  disabledReason = '',
  startsOn = '',
  milestoneOngoing = false,
}) {
  const [cfg, setCfg] = useState(() => ({ ...parseRepeatConfig(value), ...(startsOn ? { startsOn } : {}) }))
  const until = value?.until || ''

  function toggle(on) {
    onChange(on ? toRepeat(cfg, until) : null)
  }
  function changePattern(next) {
    setCfg(next)
    onChange(toRepeat(next, until))
  }

  return (
    <div className="field">
      <label className="inline-check">
        <input type="checkbox" checked={Boolean(value)} disabled={!value && Boolean(disabledReason)} onChange={(e) => toggle(e.target.checked)} />
        {label}
      </label>
      {!value && disabledReason && <div className="hint">{disabledReason}</div>}
      {value && (
        <>
          <RepeatPicker orgId={orgId} value={cfg} onChange={changePattern} includeDueInDays compact inTemplate idPrefix={idPrefix} />
          <div className="field" style={{ marginTop: 8 }}>
            <label htmlFor={`${idPrefix}_until`}>Stops at</label>
            <select id={`${idPrefix}_until`} value={until} onChange={(e) => onChange({ ...value, ...(e.target.value ? { until: e.target.value } : { until: undefined }) })}>
              <option value="">
                {milestoneOngoing ? 'Ongoing (until the recurring contract ends)' : 'Default: end of the milestone, or of the project for ongoing work'}
              </option>
              {Object.entries(UNTIL_LABELS)
                .filter(([key]) => !(milestoneOngoing && key === 'milestone_end'))
                .map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select>
            <div className="hint">
              {milestoneOngoing
                ? 'Each task lands in this stage of the workstream’s board.'
                : 'Dates count from when the task starts in its milestone. Each task lands in this stage of the milestone’s board.'}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
