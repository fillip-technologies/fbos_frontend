import { useRef, useState } from 'react'
import { getFieldErrors } from '@/shared/api/errors.js'
import { submitLeaveRequest } from '../api.js'
import {
  buildLeaveRequestBody,
  DAY_PART_OPTIONS,
  defaultLeavePlanId,
  eligibleBalances,
  formatLeaveDuration,
  hasUnlimitedPlan,
  planOptionLabel,
  shortLeaveMinutes,
} from '../leaveRequests.js'
import { daysBetween } from '../selfService.js'
import Field from './Field.jsx'
import FormDialog from './FormDialog.jsx'

// A leave application for yourself. `balances` are your leave types (limited and no-limit).
export default function LeaveApplyDialog({ workerId, balances, onClose, onSaved }) {
  const canShortLeave = hasUnlimitedPlan(balances)
  const [form, setForm] = useState(() => ({
    day_part: 'full_day',
    leave_plan_id: defaultLeavePlanId(balances, 'full_day'),
    start_date: '',
    end_date: '',
    days: '',
    start_time: '',
    end_time: '',
    reason: '',
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const optionRefs = useRef({})
  const fieldErrors = getFieldErrors(error)

  const planOptions = eligibleBalances(balances, form.day_part)
  const isFull = form.day_part === 'full_day'
  const isShort = form.day_part === 'short_leave'
  const span = daysBetween(form.start_date, form.end_date)
  const shortMins = shortLeaveMinutes(form.start_time, form.end_time)
  const shortLength = formatLeaveDuration(shortMins)

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))
  // New dates reset a typed day count, which belonged to the old ones.
  const setDate = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value, days: '' }))

  const selectDayPart = (nextPart) => {
    if (nextPart === 'short_leave' && !canShortLeave) return
    setForm((prev) => {
      const nextEligible = eligibleBalances(balances, nextPart)
      const stillAllowed = nextEligible.some((b) => b.leave_plan_id === prev.leave_plan_id)
      const nextPlanId = stillAllowed ? prev.leave_plan_id : defaultLeavePlanId(balances, nextPart)
      return {
        ...prev,
        day_part: nextPart,
        leave_plan_id: nextPlanId,
        days: '',
      }
    })
  }

  const enabledParts = DAY_PART_OPTIONS.filter((opt) => opt.value !== 'short_leave' || canShortLeave)
  const onPartKeyDown = (e, currentValue) => {
    const idx = enabledParts.findIndex((o) => o.value === currentValue)
    if (idx === -1) return
    let targetIdx = -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') targetIdx = (idx + 1) % enabledParts.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') targetIdx = (idx - 1 + enabledParts.length) % enabledParts.length
    else if (e.key === 'Home') targetIdx = 0
    else if (e.key === 'End') targetIdx = enabledParts.length - 1
    if (targetIdx === -1) return
    e.preventDefault()
    const next = enabledParts[targetIdx].value
    selectDayPart(next)
    optionRefs.current[next]?.focus()
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await submitLeaveRequest(
        buildLeaveRequestBody({
          workerId,
          dayPart: form.day_part,
          leavePlanId: form.leave_plan_id,
          startDate: form.start_date,
          endDate: form.end_date,
          days: form.days,
          span,
          startTime: form.start_time,
          endTime: form.end_time,
          reason: form.reason,
        }),
      )
      onSaved()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Leave application"
      intro="It goes to your approver. If this leave type has a limit, your balance changes only when it is approved."
      onClose={onClose}
      onSubmit={submit}
      submitLabel="Apply"
      savingLabel="Applying..."
      saving={saving}
      error={error}
    >
      <div className="field">
        <span id="leave-day-part-label" className="field-label">Duration</span>
        <div
          className="segmented leave-part-segmented"
          role="radiogroup"
          aria-labelledby="leave-day-part-label"
        >
          {DAY_PART_OPTIONS.map((opt) => {
            const disabled = opt.value === 'short_leave' && !canShortLeave
            const active = form.day_part === opt.value
            return (
              <button
                key={opt.value}
                ref={(el) => { optionRefs.current[opt.value] = el }}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                tabIndex={active ? 0 : -1}
                className={active ? 'active' : undefined}
                onClick={() => selectDayPart(opt.value)}
                onKeyDown={(e) => onPartKeyDown(e, opt.value)}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
        {!canShortLeave && (
          <div className="hint">
            Short leave is only available on a leave type with no limit. Ask HR to set one up first.
          </div>
        )}
      </div>

      <Field label="Leave type" required error={fieldErrors.leave_plan_id}>
        <select value={form.leave_plan_id} onChange={set('leave_plan_id')} autoFocus>
          <option value="">Select a leave type</option>
          {planOptions.map((b) => (
            <option key={b.leave_plan_id} value={b.leave_plan_id}>{planOptionLabel(b)}</option>
          ))}
        </select>
      </Field>

      {isFull ? (
        <>
          <div className="grid-2">
            <Field label="From" required error={fieldErrors.start_date}>
              <input type="date" value={form.start_date} onChange={setDate('start_date')} />
            </Field>
            <Field label="To" required error={fieldErrors.end_date}>
              <input type="date" min={form.start_date || undefined} value={form.end_date} onChange={setDate('end_date')} />
            </Field>
          </div>
          <Field label="Days" required error={fieldErrors.days_count} hint="Leave out weekly offs and holidays.">
            <input type="number" min="0.5" step="0.5" max={span || undefined} value={form.days || span || ''} onChange={set('days')} />
          </Field>
        </>
      ) : (
        <Field label="Date" required error={fieldErrors.start_date || fieldErrors.end_date}>
          <input type="date" value={form.start_date} onChange={setDate('start_date')} />
        </Field>
      )}

      {isShort && (
        <>
          <div className="grid-2">
            <Field label="From time" required error={fieldErrors.start_time}>
              <input type="time" value={form.start_time} onChange={set('start_time')} />
            </Field>
            <Field label="To time" required error={fieldErrors.end_time}>
              <input type="time" value={form.end_time} onChange={set('end_time')} />
            </Field>
          </div>
          {shortLength && (
            <p className="muted small" style={{ margin: '-6px 0 12px' }} aria-live="polite">
              Length: <strong>{shortLength}</strong>
            </p>
          )}
        </>
      )}

      <Field label="Reason" required error={fieldErrors.reason}>
        <textarea rows={2} value={form.reason} onChange={set('reason')} />
      </Field>
    </FormDialog>
  )
}
