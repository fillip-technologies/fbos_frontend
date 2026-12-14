import { useEffect, useMemo, useState } from 'react'
import { recurringApi } from '@/features/delivery/api.js'
import {
  MONTH_OPTIONS,
  ORDINAL_POS_OPTIONS,
  WEEKDAY_OPTIONS,
  buildClientSummary,
  buildRepeatPayload,
  defaultRepeatConfig,
  needsShortMonthChoice,
  ordinalDay,
  todayLocalDate,
} from '@/features/delivery/repeatRules.js'
import { formatDay } from '@/features/delivery/utils.js'
import { formatDate } from '@/shared/utils/format.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

const KIND_OPTIONS = [
  ['daily', 'Daily'],
  ['weekly', 'Weekly'],
  ['monthly_date', 'Monthly (by date)'],
  ['monthly_weekday', 'Monthly (by weekday)'],
  ['monthly_working_day', 'Last working day of month'],
  ['quarterly', 'Quarterly'],
  ['half_yearly', 'Half-yearly'],
  ['yearly', 'Yearly'],
  ['custom_dates', 'Custom dates'],
]

export default function RepeatPicker({
  orgId,
  owningUnitId = null,
  value,
  onChange,
  includeDueInDays = false,
  compact = false,
  idPrefix = 'rp',
  // Optional: told the dates the preview found (an empty list when there are none or it failed).
  onPreview,
  // A project template's task: it starts from its milestone and stops with the milestone or the
  // project, and keeps no holiday rule, so start, end and holiday choices are not shown.
  inTemplate = false,
}) {
  const cfg = useMemo(() => defaultRepeatConfig(value), [value])
  const set = (patch) => onChange({ ...cfg, ...patch })
  const [dateDraft, setDateDraft] = useState('')
  const [extraDraft, setExtraDraft] = useState('')
  const [preview, setPreview] = useState(null)
  const [previewError, setPreviewError] = useState(null)
  const [loadingPreview, setLoadingPreview] = useState(false)

  const payload = useMemo(() => buildRepeatPayload(cfg), [cfg])
  const payloadKey = JSON.stringify({ ...payload, owning_unit_id: owningUnitId || null })

  useEffect(() => {
    if (!orgId) return undefined
    if (!payload.rrule && (!payload.rdates || payload.rdates.length === 0)) {
      setPreview({ summary: buildClientSummary(cfg), dates: [] })
      setPreviewError(null)
      return undefined
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoadingPreview(true)
      setPreviewError(null)
      try {
        const res = await recurringApi.preview(
          orgId,
          {
            rrule: payload.rrule,
            rdates: payload.rdates,
            timezone: payload.timezone,
            starts_at: payload.starts_at,
            ends_at: payload.ends_at ?? null,
            owning_unit_id: owningUnitId || null,
            on_non_working_day: payload.on_non_working_day,
            mode: payload.mode,
            skip_short_months: payload.skip_short_months,
            limit: 6,
          },
          { signal: controller.signal }
        )
        if (!controller.signal.aborted) setPreview(res)
      } catch (err) {
        if (!controller.signal.aborted) setPreviewError(err)
      } finally {
        if (!controller.signal.aborted) setLoadingPreview(false)
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [orgId, payloadKey])

  // The form showing the plan reads the same dates; a failed preview means no plan.
  const previewDates = previewError ? null : preview?.dates
  useEffect(() => {
    if (onPreview) onPreview(previewDates ?? [])
  }, [onPreview, previewDates])

  function chooseKind(nextKind) {
    const patch = { kind: nextKind }
    if (nextKind === 'monthly_working_day') {
      patch.onNonWorkingDay = cfg.workingDayTarget === 'last_weekday' ? cfg.onNonWorkingDay : 'move_previous'
    } else if (nextKind === 'custom_dates' && (!cfg.customDates || cfg.customDates.length === 0)) {
      patch.customDates = [todayLocalDate()]
    }
    set(patch)
  }

  function toggleWeekday(code) {
    const cur = cfg.weekdays || []
    if (cur.includes(code)) {
      if (cur.length === 1) return // Keep at least one weekday selected
      set({ weekdays: cur.filter((d) => d !== code) })
    } else {
      const order = WEEKDAY_OPTIONS.map(([c]) => c)
      const next = [...cur, code].sort((a, b) => order.indexOf(a) - order.indexOf(b))
      set({ weekdays: next })
    }
  }

  function toggleMonthDay(dayNum) {
    const cur = cfg.monthDays || []
    if (cur.includes(dayNum)) {
      if (cur.length === 1) return
      set({ lastDayOfMonth: false, monthDays: cur.filter((d) => d !== dayNum) })
    } else {
      set({ lastDayOfMonth: false, monthDays: [...cur, dayNum].sort((a, b) => a - b) })
    }
  }

  function addCustomDate() {
    if (!dateDraft) return
    const cur = cfg.customDates || []
    if (!cur.includes(dateDraft)) set({ customDates: [...cur, dateDraft].sort() })
    setDateDraft('')
  }

  function addExtraDate() {
    if (!extraDraft) return
    const cur = cfg.extraDates || []
    if (!cur.includes(extraDraft)) set({ extraDates: [...cur, extraDraft].sort() })
    setExtraDraft('')
  }

  return (
    <div className="subpanel" style={{ marginTop: 10 }}>
      <div className={compact ? 'grid-2' : 'grid-3'}>
        <div className="field">
          <label htmlFor={`${idPrefix}_kind`}>Repeat pattern</label>
          <select id={`${idPrefix}_kind`} value={cfg.kind} onChange={(e) => chooseKind(e.target.value)}>
            {KIND_OPTIONS.filter(([k]) => !inTemplate || k !== 'monthly_working_day').map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>

        {(cfg.kind === 'daily' || cfg.kind === 'weekly' || cfg.kind === 'monthly_date' || cfg.kind === 'monthly_weekday') && (
          <div className="field">
            <label htmlFor={`${idPrefix}_interval`}>
              Every how many {cfg.kind === 'daily' ? 'days' : cfg.kind === 'weekly' ? 'weeks' : 'months'}?
            </label>
            <input
              id={`${idPrefix}_interval`}
              type="number"
              min={1}
              max={52}
              value={cfg.interval}
              onChange={(e) => set({ interval: Math.max(1, Number.parseInt(e.target.value, 10) || 1) })}
            />
          </div>
        )}

        <div className="field">
          <label htmlFor={`${idPrefix}_time`}>Time of day</label>
          <input
            id={`${idPrefix}_time`}
            type="time"
            value={cfg.timeOfDay}
            onChange={(e) => set({ timeOfDay: e.target.value || '09:00' })}
          />
        </div>
      </div>

      {/* Weekly day checkboxes */}
      {cfg.kind === 'weekly' && (
        <div className="field" style={{ marginTop: 8 }}>
          <label>On these days</label>
          <div className="row-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
            {WEEKDAY_OPTIONS.map(([code, short]) => {
              const active = (cfg.weekdays || []).includes(code)
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  className={`btn small-btn ${active ? '' : 'secondary'}`}
                  onClick={() => toggleWeekday(code)}
                >
                  {short}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Monthly by date: multi-select 1..31 + Last day + 29/30/31 choice */}
      {cfg.kind === 'monthly_date' && (
        <div className="field" style={{ marginTop: 8 }}>
          <label>On day(s) of the month</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
              const active = !cfg.lastDayOfMonth && (cfg.monthDays || []).includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={active}
                  className={`btn small-btn ${active ? '' : 'secondary'}`}
                  style={{ minWidth: 34, padding: '4px 6px' }}
                  onClick={() => toggleMonthDay(d)}
                >
                  {d}
                </button>
              )
            })}
            <button
              type="button"
              aria-pressed={cfg.lastDayOfMonth}
              className={`btn small-btn ${cfg.lastDayOfMonth ? '' : 'secondary'}`}
              onClick={() => set({ lastDayOfMonth: true })}
            >
              Last day
            </button>
          </div>
          {needsShortMonthChoice(cfg) && (
            <div className="alert info" style={{ marginTop: 8 }}>
              <strong>Shorter months (like February):</strong> what should happen when a month does not have that day?
              <div className="row-actions" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="radio"
                    name={`${idPrefix}_short`}
                    checked={cfg.shortMonthMode !== 'skip'}
                    onChange={() => set({ shortMonthMode: 'clamp_last' })}
                  />
                  Run on the last day of that month
                </label>
                <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="radio"
                    name={`${idPrefix}_short`}
                    checked={cfg.shortMonthMode === 'skip'}
                    onChange={() => set({ shortMonthMode: 'skip' })}
                  />
                  Skip months without that date
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Monthly by ordinal weekday (e.g. 2nd & 4th Saturday) */}
      {cfg.kind === 'monthly_weekday' && (
        <div className="field" style={{ marginTop: 8 }}>
          <label>Which weekday(s)?</label>
          {(cfg.ordinalWeekdays || []).map((row, idx) => (
            <div key={idx} className="row-actions" style={{ marginBottom: 6, flexWrap: 'wrap' }}>
              <select
                aria-label="Occurrence position"
                value={row.pos}
                onChange={(e) => {
                  const next = cfg.ordinalWeekdays.map((item, i) => (i === idx ? { ...item, pos: Number(e.target.value) } : item))
                  set({ ordinalWeekdays: next })
                }}
              >
                {ORDINAL_POS_OPTIONS.map(([p, label]) => (
                  <option key={p} value={p}>{label}</option>
                ))}
              </select>
              <select
                aria-label="Weekday"
                value={row.day}
                onChange={(e) => {
                  const next = cfg.ordinalWeekdays.map((item, i) => (i === idx ? { ...item, day: e.target.value } : item))
                  set({ ordinalWeekdays: next })
                }}
              >
                {WEEKDAY_OPTIONS.map(([code, , full]) => (
                  <option key={code} value={code}>{full}</option>
                ))}
              </select>
              {cfg.ordinalWeekdays.length > 1 && (
                <button
                  type="button"
                  className="btn secondary small-btn"
                  onClick={() => set({ ordinalWeekdays: cfg.ordinalWeekdays.filter((_, i) => i !== idx) })}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            className="link-btn"
            onClick={() => set({ ordinalWeekdays: [...(cfg.ordinalWeekdays || []), { pos: 4, day: 'SA' }] })}
          >
            + Add another (e.g. 2nd and 4th Saturday)
          </button>
        </div>
      )}

      {/* Last working day of month */}
      {cfg.kind === 'monthly_working_day' && (
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor={`${idPrefix}_wd_target`}>Which day?</label>
          <select
            id={`${idPrefix}_wd_target`}
            value={cfg.workingDayTarget}
            onChange={(e) => set({
              workingDayTarget: e.target.value,
              onNonWorkingDay: e.target.value === 'last_working' ? 'move_previous' : cfg.onNonWorkingDay,
            })}
          >
            <option value="last_working">Last working day (moves back off holidays & weekly offs)</option>
            <option value="last_weekday">Last Mon–Fri weekday</option>
          </select>
        </div>
      )}

      {/* Quarterly / Half-yearly day */}
      {(cfg.kind === 'quarterly' || cfg.kind === 'half_yearly') && (
        <div className="field" style={{ marginTop: 8, maxWidth: 260 }}>
          <label htmlFor={`${idPrefix}_qday`}>Day of month</label>
          <select
            id={`${idPrefix}_qday`}
            value={cfg.monthDays?.[0] ?? 1}
            onChange={(e) => set({ monthDays: [Number(e.target.value)] })}
          >
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>{ordinalDay(d)}</option>
            ))}
            <option value={-1}>Last day</option>
          </select>
        </div>
      )}

      {/* Yearly month + day */}
      {cfg.kind === 'yearly' && (
        <div className="grid-2" style={{ marginTop: 8 }}>
          <div className="field">
            <label htmlFor={`${idPrefix}_ym`}>Month</label>
            <select id={`${idPrefix}_ym`} value={cfg.yearMonth} onChange={(e) => set({ yearMonth: Number(e.target.value) })}>
              {MONTH_OPTIONS.map(([m, name]) => (
                <option key={m} value={m}>{name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${idPrefix}_yd`}>Day</label>
            <select id={`${idPrefix}_yd`} value={cfg.yearDay} onChange={(e) => set({ yearDay: Number(e.target.value) })}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{ordinalDay(d)}</option>
              ))}
              <option value={-1}>Last day of month</option>
            </select>
          </div>
        </div>
      )}

      {/* Custom dates list */}
      {cfg.kind === 'custom_dates' ? (
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor={`${idPrefix}_cdate`}>Pick dates</label>
          <div className="row-actions">
            <input id={`${idPrefix}_cdate`} type="date" value={dateDraft} onChange={(e) => setDateDraft(e.target.value)} />
            <button type="button" className="btn secondary small-btn" onClick={addCustomDate} disabled={!dateDraft}>Add date</button>
          </div>
          <div className="row-actions" style={{ marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
            {(cfg.customDates || []).map((d) => (
              <span key={d} className="badge">
                {d}{' '}
                <button
                  type="button"
                  aria-label={`Remove ${d}`}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '0 2px' }}
                  onClick={() => set({ customDates: cfg.customDates.filter((x) => x !== d) })}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <details style={{ marginTop: 6 }}>
          <summary className="small muted">Add extra custom dates too (optional)</summary>
          <div className="row-actions" style={{ marginTop: 6 }}>
            <input type="date" value={extraDraft} onChange={(e) => setExtraDraft(e.target.value)} />
            <button type="button" className="btn secondary small-btn" onClick={addExtraDate} disabled={!extraDraft}>Add</button>
            {(cfg.extraDates || []).map((d) => (
              <span key={d} className="badge">
                {d}{' '}
                <button
                  type="button"
                  aria-label={`Remove ${d}`}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '0 2px' }}
                  onClick={() => set({ extraDates: cfg.extraDates.filter((x) => x !== d) })}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </details>
      )}

      {/* Start, ends, holidays policy, and mode */}
      {!inTemplate && (
      <div className={compact ? 'grid-2' : 'grid-3'} style={{ marginTop: 10 }}>
        <div className="field">
          <label htmlFor={`${idPrefix}_start`}>Starts on</label>
          <input id={`${idPrefix}_start`} type="date" value={cfg.startsOn} onChange={(e) => set({ startsOn: e.target.value || todayLocalDate() })} />
        </div>

        <div className="field">
          <label htmlFor={`${idPrefix}_ends_type`}>Ends</label>
          <select id={`${idPrefix}_ends_type`} value={cfg.endsType} onChange={(e) => set({ endsType: e.target.value })}>
            <option value="never">Never stops</option>
            <option value="date">On a date</option>
            <option value="count">After N tasks</option>
          </select>
        </div>

        {cfg.endsType === 'date' && (
          <div className="field">
            <label htmlFor={`${idPrefix}_ends_on`}>End date</label>
            <input id={`${idPrefix}_ends_on`} type="date" value={cfg.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
          </div>
        )}
        {cfg.endsType === 'count' && (
          <div className="field">
            <label htmlFor={`${idPrefix}_count`}>Number of tasks</label>
            <input
              id={`${idPrefix}_count`}
              type="number"
              min={1}
              max={500}
              value={cfg.count}
              onChange={(e) => set({ count: Math.max(1, Number.parseInt(e.target.value, 10) || 1) })}
            />
          </div>
        )}
      </div>
      )}

      <div className={compact ? 'grid-2' : 'grid-3'}>
        {!inTemplate && (
          <div className="field">
            <label htmlFor={`${idPrefix}_holiday`}>If it falls on a holiday or off day</label>
            <select id={`${idPrefix}_holiday`} value={cfg.onNonWorkingDay} onChange={(e) => set({ onNonWorkingDay: e.target.value })}>
              <option value="move_next">Move to next working day</option>
              <option value="move_previous">Move to previous working day</option>
              <option value="keep">Keep that date anyway</option>
            </select>
          </div>
        )}

        <div className="field">
          <label htmlFor={`${idPrefix}_mode`}>When to create the next task</label>
          <select id={`${idPrefix}_mode`} value={cfg.mode} onChange={(e) => set({ mode: e.target.value })}>
            <option value="schedule">On schedule (even if previous is open)</option>
            <option value="after_done">Only after the previous one finishes</option>
          </select>
        </div>

        {includeDueInDays && (
          <div className="field">
            <label htmlFor={`${idPrefix}_due_days`}>Due days after created <span className="muted">(optional)</span></label>
            <input
              id={`${idPrefix}_due_days`}
              type="number"
              min={0}
              max={366}
              placeholder="e.g. 2"
              value={cfg.dueInDays}
              onChange={(e) => set({ dueInDays: e.target.value })}
            />
          </div>
        )}
      </div>

      {/* Live preview panel */}
      <div className="alert info" style={{ marginTop: 8, marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong>{preview?.summary || buildClientSummary(cfg)}</strong>
          {loadingPreview && <span className="muted small">Checking dates…</span>}
        </div>
        {previewError ? (
          <div style={{ marginTop: 6 }}><ErrorBanner error={previewError} /></div>
        ) : (
          preview?.dates?.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <span className="muted small">Next dates: </span>
              <span className="small" style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 6 }}>
                {preview.dates.map((occ, idx) => (
                  <span key={`${occ.scheduled_at}-${idx}`} className="badge" title={occ.moved_from ? `Moved from ${formatDate(occ.moved_from)}` : undefined}>
                    {formatDay(occ.scheduled_at)}
                    {occ.moved_from && (
                      <span className="muted">
                        {' '}(moved from {formatDate(occ.moved_from)} · {occ.non_working_reason === 'holiday' ? 'holiday' : 'off day'})
                      </span>
                    )}
                    {occ.was_kept && (
                      <span className="muted"> ({occ.non_working_reason === 'holiday' ? 'holiday' : 'off day'})</span>
                    )}
                  </span>
                ))}
              </span>
            </div>
          )
        )}
      </div>
    </div>
  )
}
