import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import useAccessCatalog from '@/features/access/useAccessCatalog.js'
import UnitSelect from '@/features/access/components/UnitSelect.jsx'
import { friendlyMessage, getFieldErrors } from '@/shared/api/errors.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import '@/features/people/people.css'
import {
  createLatePermission,
  deleteLatePermission,
  getAllWorkers,
  getLatePermissions,
  getPayrollPolicy,
  updatePayrollPolicy,
} from '../api.js'
import Field from '../components/Field.jsx'
import FormDialog from '../components/FormDialog.jsx'
import {
  buildLatePermissionPayload,
  buildPolicyPayload,
  calculateLateExample,
  DEFAULT_POLICY,
  LATE_METHOD_OPTIONS,
  LATE_PERMISSION_SCOPE_OPTIONS,
  latePermissionScopeLabel,
  permissionSpanDays,
  policyFormSignature,
  policyToForm,
  validateLatePermissionForm,
  validatePolicyForm,
} from '../payrollReview.js'
import useMyWorker from '../useMyWorker.js'
import { formatCurrency, formatDate, todayISO, workerDisplayName } from '../utils.js'

const FORBIDDEN_RULES_MSG =
  'Payroll rules cover the whole company, so only people with company-wide payroll access can open them.'

const emptyPermForm = () => {
  const today = todayISO()
  return {
    scope: 'company',
    unit_id: '',
    worker_id: '',
    start_date: today,
    end_date: today,
    reason: '',
  }
}

export default function PayrollRules() {
  const { user } = useAuth()
  const { activeOrg, orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageCompensation)
  const canReadUnits = hasAccess(user, ACCESS.orgUnits)
  const currency = activeOrg?.base_currency || 'INR'
  const { worker: me } = useMyWorker()

  const policyQuery = useQuery(
    ['payroll-policy', orgId],
    ({ signal }) => getPayrollPolicy({ signal }),
    { enabled: Boolean(orgId) },
  )

  const [permFilter, setPermFilter] = useState({ from: '', to: '' })
  const filterRangeInvalid = Boolean(permFilter.from && permFilter.to && permFilter.to < permFilter.from)
  const permQuery = useQuery(
    ['late-permissions', orgId, permFilter.from, permFilter.to],
    ({ signal }) =>
      getLatePermissions(
        {
          from: permFilter.from || undefined,
          to: permFilter.to || undefined,
        },
        { signal },
      ),
    { enabled: Boolean(orgId) && !filterRangeInvalid, keepPrevious: true },
  )

  const { units } = useAccessCatalog(canReadUnits ? orgId : null)
  const unitNameById = useMemo(
    () => Object.fromEntries((units || []).map((u) => [u.id, u.name])),
    [units],
  )

  const workersQuery = useLookup(
    ['workers-all-picker', orgId],
    ({ signal }) => getAllWorkers(orgId, {}, { signal }),
    { enabled: Boolean(orgId && canManage) },
  )
  const allWorkers = useMemo(
    () => (Array.isArray(workersQuery.data?.data) ? workersQuery.data.data : []),
    [workersQuery.data],
  )
  const workerNameById = useMemo(
    () => Object.fromEntries(allWorkers.map((w) => [w.id, workerDisplayName(w)])),
    [allWorkers],
  )
  const selectableWorkers = useMemo(
    () =>
      allWorkers
        .filter((w) => w.status !== 'exited' && (!me?.id || w.id !== me.id))
        .sort((a, b) => workerDisplayName(a).localeCompare(workerDisplayName(b))),
    [allWorkers, me?.id],
  )

  const [form, setForm] = useState(() => policyToForm(DEFAULT_POLICY))
  const [savedBaseline, setSavedBaseline] = useState(() => policyToForm(DEFAULT_POLICY))
  const [formReady, setFormReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [validationErrors, setValidationErrors] = useState({})
  const [saveNotice, setSaveNotice] = useState('')

  // Clearly labelled worked-example inputs (never saved or sent to the server).
  const [example, setExample] = useState({
    salary: '30000',
    daysInMonth: '30',
    totalLates: '7',
    minutesPerLate: '20',
    shiftHours: '8',
  })

  // Late permissions dialogs & errors
  const [permModalOpen, setPermModalOpen] = useState(false)
  const [permForm, setPermForm] = useState(emptyPermForm)
  const [permValidation, setPermValidation] = useState({})
  const [permSaving, setPermSaving] = useState(false)
  const [permError, setPermError] = useState(null)
  const [permNotice, setPermNotice] = useState('')
  const [permActionError, setPermActionError] = useState(null)
  const [removingPerm, setRemovingPerm] = useState(null)
  const [removingBusy, setRemovingBusy] = useState(false)

  // Reset form baseline when the saved policy arrives (or when organization changes).
  useEffect(() => {
    setFormReady(false)
    setSaveError(null)
    setValidationErrors({})
    setSaveNotice('')
    setPermNotice('')
    setPermActionError(null)
  }, [orgId])

  useEffect(() => {
    if (!policyQuery.data || formReady) return
    const next = policyToForm(policyQuery.data)
    setForm(next)
    setSavedBaseline(next)
    setFormReady(true)
  }, [policyQuery.data, formReady])

  const isDirty = formReady && policyFormSignature(form) !== policyFormSignature(savedBaseline)
  const serverFieldErrors = getFieldErrors(saveError)
  const fieldErr = (name) => validationErrors[name] || serverFieldErrors[name]

  const permissions = useMemo(() => (Array.isArray(permQuery.data) ? permQuery.data : []), [permQuery.data])
  const pagedPermissions = usePageSlice(permissions)

  const worked = useMemo(
    () =>
      calculateLateExample(form, {
        salary: example.salary,
        daysInMonth: example.daysInMonth,
        totalLates: example.totalLates,
        minutesPerLate: example.minutesPerLate,
        shiftHours: example.shiftHours,
      }),
    [form, example],
  )

  const permServerErrors = getFieldErrors(permError)
  const permErr = (name) => permValidation[name] || permServerErrors[name]
  const permSpan = permissionSpanDays(permForm.start_date, permForm.end_date)

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }))
    setSaveNotice('')
    setValidationErrors((prev) => {
      if (!prev[name]) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  function handleDiscard() {
    setForm(savedBaseline)
    setValidationErrors({})
    setSaveError(null)
    setSaveNotice('')
  }

  async function handleSavePolicy(e) {
    e.preventDefault()
    if (!canManage) return
    const check = validatePolicyForm(form)
    setValidationErrors(check.errors)
    if (!check.valid) return

    try {
      setSaving(true)
      setSaveError(null)
      setSaveNotice('')
      const payload = buildPolicyPayload(form, policyQuery.data || savedBaseline)
      const saved = await updatePayrollPolicy(payload)
      policyQuery.setData(saved)
      const next = policyToForm(saved)
      setForm(next)
      setSavedBaseline(next)
      invalidate(['payroll-run-review', orgId])
      invalidate(['payroll-worker', orgId])
      setSaveNotice('Late rules saved.')
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  function openAddPermission() {
    setPermForm(emptyPermForm())
    setPermValidation({})
    setPermError(null)
    setPermModalOpen(true)
  }

  function updatePermField(name, value) {
    setPermForm((prev) => {
      if (name === 'scope') {
        return { ...prev, scope: value, unit_id: '', worker_id: '' }
      }
      return { ...prev, [name]: value }
    })
    setPermValidation((prev) => {
      if (!prev[name] && !(name === 'scope' && (prev.unit_id || prev.worker_id))) return prev
      const next = { ...prev }
      delete next[name]
      if (name === 'scope') {
        delete next.unit_id
        delete next.worker_id
      }
      return next
    })
  }

  async function handleCreatePermission(e) {
    e.preventDefault()
    const check = validateLatePermissionForm(permForm, { myWorkerId: me?.id })
    setPermValidation(check.errors)
    if (!check.valid) return

    try {
      setPermSaving(true)
      setPermError(null)
      setPermNotice('')
      await createLatePermission(buildLatePermissionPayload(permForm))
      setPermModalOpen(false)
      setPermNotice('Late permission added.')
      invalidate(['late-permissions', orgId])
      invalidate(['payroll-run-review', orgId])
      invalidate(['payroll-worker', orgId])
    } catch (err) {
      setPermError(err)
    } finally {
      setPermSaving(false)
    }
  }

  async function handleRemovePermission() {
    if (!removingPerm) return
    try {
      setRemovingBusy(true)
      setPermActionError(null)
      setPermNotice('')
      await deleteLatePermission(removingPerm.id)
      setRemovingPerm(null)
      setPermNotice('Late permission removed.')
      invalidate(['late-permissions', orgId])
      invalidate(['payroll-run-review', orgId])
      invalidate(['payroll-worker', orgId])
    } catch (err) {
      setRemovingPerm(null)
      setPermActionError(err)
    } finally {
      setRemovingBusy(false)
    }
  }

  if (policyQuery.error?.status === 403 || permQuery.error?.status === 403) {
    return (
      <div>
        <p className="pr-back">
          <Link to="/people/payroll">← Salary &amp; Reimbursement</Link>
        </p>
        <div className="page-head">
          <div>
            <h1>Late rules</h1>
          </div>
        </div>
        <ErrorBanner error={policyQuery.error || permQuery.error} message={FORBIDDEN_RULES_MSG} />
      </div>
    )
  }

  const showFreeLates = form.late_method !== 'none'
  const showPerCount = form.late_method === 'per_count'
  const showFixed = form.late_method === 'fixed'
  const showMinutes = form.late_method === 'minutes'

  return (
    <div>
      <p className="pr-back">
        <Link to="/people/payroll">← Salary &amp; Reimbursement</Link>
      </p>

      <div className="page-head">
        <div>
          <h1>Late rules</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            How late arrivals and half days affect monthly pay, plus temporary late permissions.
          </p>
        </div>
      </div>

      <div className="alert info">
        Rule changes reach a calculated month only when it is recalculated, and never change approved or paid months.
      </div>

      {!canManage && (
        <div className="alert info">
          You have read-only access to payroll rules. Ask someone with payroll management access to make changes.
        </div>
      )}

      {saveNotice && <div className="alert success" role="status">{saveNotice}</div>}
      <ErrorBanner error={policyQuery.error} onRetry={policyQuery.reload} />
      <ErrorBanner error={saveError} />

      {policyQuery.loading && !policyQuery.data ? (
        <PanelSkeleton lines={6} />
      ) : policyQuery.data && (
        <div className="pr-split pr-rules-layout">
          <form className="panel" style={{ padding: 0 }} onSubmit={handleSavePolicy} noValidate>
            <div className="pr-panel-head">
              <h2>Late deductions</h2>
              {isDirty && <span className="pr-unsaved-note" role="status">Unsaved changes</span>}
            </div>

            <div className="pr-panel-body">
              <fieldset className="pr-method-group" disabled={!canManage || saving}>
                <legend className="pr-fieldset-legend">How should counted lates be deducted?</legend>
                <div className="pr-method-list">
                  {LATE_METHOD_OPTIONS.map((opt) => {
                    const checked = form.late_method === opt.value
                    return (
                      <label key={opt.value} className={`pr-method-option${checked ? ' is-selected' : ''}`}>
                        <input
                          type="radio"
                          name="late_method"
                          value={opt.value}
                          checked={checked}
                          onChange={() => updateField('late_method', opt.value)}
                        />
                        <span className="pr-method-copy">
                          <strong>{opt.label}</strong>
                          <span>{opt.description}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              {showFreeLates && (
                <div className="pr-rule-fields">
                  <div className="grid-2">
                    <Field
                      label="Free lates each month"
                      required
                      hint="Earliest lates first (0 to 31)."
                      error={fieldErr('free_lates_per_month')}
                    >
                      <input
                        type="number"
                        min="0"
                        max="31"
                        step="1"
                        inputMode="numeric"
                        disabled={!canManage || saving}
                        value={form.free_lates_per_month}
                        onChange={(e) => updateField('free_lates_per_month', e.target.value)}
                      />
                    </Field>

                    {showPerCount && (
                      <Field
                        label="Lates per deduction"
                        required
                        hint="Whole groups only (1 to 31)."
                        error={fieldErr('lates_per_deduction')}
                      >
                        <input
                          type="number"
                          min="1"
                          max="31"
                          step="1"
                          inputMode="numeric"
                          disabled={!canManage || saving}
                          value={form.lates_per_deduction}
                          onChange={(e) => updateField('lates_per_deduction', e.target.value)}
                        />
                      </Field>
                    )}

                    {showPerCount && (
                      <Field
                        label="Part of a day per deduction"
                        required
                        hint="For example 0.5 for half a day (above 0, up to 5)."
                        error={fieldErr('deduction_day_fraction')}
                      >
                        <input
                          type="number"
                          min="0.01"
                          max="5"
                          step="0.05"
                          inputMode="decimal"
                          disabled={!canManage || saving}
                          value={form.deduction_day_fraction}
                          onChange={(e) => updateField('deduction_day_fraction', e.target.value)}
                        />
                      </Field>
                    )}

                    {showFixed && (
                      <Field
                        label={`Fixed amount per late (${currency})`}
                        required
                        hint="Must be above 0."
                        error={fieldErr('fixed_amount_per_late')}
                      >
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          inputMode="decimal"
                          disabled={!canManage || saving}
                          value={form.fixed_amount_per_late}
                          onChange={(e) => updateField('fixed_amount_per_late', e.target.value)}
                        />
                      </Field>
                    )}
                  </div>

                  {showMinutes && (
                    <p className="muted small" style={{ margin: '8px 0 0' }}>
                      A minute&apos;s pay uses the day&apos;s pay divided by the default shift&apos;s full-day hours (or 8 hours if no default shift is set).
                    </p>
                  )}
                </div>
              )}

              <div className="pr-halfday-block">
                <label className="pr-switch-row" htmlFor="half_day_cut">
                  <input
                    id="half_day_cut"
                    type="checkbox"
                    disabled={!canManage || saving}
                    checked={form.half_day_cut}
                    onChange={(e) => updateField('half_day_cut', e.target.checked)}
                  />
                  <span className="pr-method-copy">
                    <strong>Cut half a day&apos;s pay for a half day</strong>
                    <span>
                      {form.half_day_cut
                        ? 'On: a half day without approved leave cuts 0.5 day of pay.'
                        : 'Off: a half day is paid in full.'}
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {canManage && (
              <div className="pr-save-bar">
                <div className="muted small">
                  {isDirty ? 'You have unsaved changes.' : 'All changes saved.'}
                </div>
                <div className="pr-actions">
                  {isDirty && (
                    <button
                      type="button"
                      className="btn secondary"
                      disabled={saving}
                      onClick={handleDiscard}
                    >
                      Discard changes
                    </button>
                  )}
                  <button
                    type="submit"
                    className="btn"
                    disabled={saving || !isDirty}
                    aria-busy={saving}
                  >
                    {saving ? 'Saving...' : 'Save rules'}
                  </button>
                </div>
              </div>
            )}
          </form>

          <aside className="panel" style={{ padding: 0 }} aria-label="Worked example">
            <div className="pr-panel-head">
              <h2>Worked example</h2>
              <span className="muted small">Example only</span>
            </div>
            <div className="pr-panel-body">
              <div className="grid-2">
                <Field label={`Example salary (${currency})`}>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    inputMode="decimal"
                    value={example.salary}
                    onChange={(e) => setExample((prev) => ({ ...prev, salary: e.target.value }))}
                  />
                </Field>
                <Field label="Days in month">
                  <input
                    type="number"
                    min="1"
                    max="31"
                    step="1"
                    inputMode="numeric"
                    value={example.daysInMonth}
                    onChange={(e) => setExample((prev) => ({ ...prev, daysInMonth: e.target.value }))}
                  />
                </Field>
                <Field label="Example lates">
                  <input
                    type="number"
                    min="0"
                    max="31"
                    step="1"
                    inputMode="numeric"
                    value={example.totalLates}
                    onChange={(e) => setExample((prev) => ({ ...prev, totalLates: e.target.value }))}
                  />
                </Field>
                {showMinutes && (
                  <>
                    <Field label="Avg minutes late">
                      <input
                        type="number"
                        min="0"
                        max="480"
                        step="5"
                        inputMode="numeric"
                        value={example.minutesPerLate}
                        onChange={(e) => setExample((prev) => ({ ...prev, minutesPerLate: e.target.value }))}
                      />
                    </Field>
                    <Field label="Shift full-day hours">
                      <input
                        type="number"
                        min="1"
                        max="24"
                        step="0.5"
                        inputMode="decimal"
                        value={example.shiftHours}
                        onChange={(e) => setExample((prev) => ({ ...prev, shiftHours: e.target.value }))}
                      />
                    </Field>
                  </>
                )}
              </div>

              <dl className="pr-example-rows">
                <div>
                  <dt>One day&apos;s pay</dt>
                  <dd className="mono">{formatCurrency(worked.dayRate, currency)}</dd>
                </div>
                {worked.method === 'none' ? (
                  <div>
                    <dt>Late rule</dt>
                    <dd>No deduction</dd>
                  </div>
                ) : (
                  <>
                    <div>
                      <dt>Free lates used</dt>
                      <dd>{worked.freeUsed} of {worked.freeLates}</dd>
                    </div>
                    <div>
                      <dt>Counted lates</dt>
                      <dd>{worked.counted}</dd>
                    </div>
                    {worked.method === 'per_count' && (
                      <>
                        <div>
                          <dt>Whole groups ({worked.latesPerDeduction || '—'} each)</dt>
                          <dd>{worked.groups}</dd>
                        </div>
                        {worked.leftover > 0 && (
                          <div>
                            <dt>Leftover ignored</dt>
                            <dd>{worked.leftover}</dd>
                          </div>
                        )}
                      </>
                    )}
                    {worked.method === 'minutes' && (
                      <div>
                        <dt>Counted late minutes</dt>
                        <dd>{worked.countedMinutes} min</dd>
                      </div>
                    )}
                  </>
                )}
                <div className="is-total">
                  <dt>Late deduction</dt>
                  <dd className="mono">{formatCurrency(worked.deduction, currency)}</dd>
                </div>
              </dl>

              <p className="muted small" style={{ margin: '10px 0 0' }}>
                {form.half_day_cut
                  ? <>With the half-day switch on, one half day cuts <strong className="mono">{formatCurrency(worked.halfDayDeduction, currency)}</strong>.</>
                  : 'With the half-day switch off, a half day is paid in full.'}
              </p>
            </div>
          </aside>
        </div>
      )}

      <section className="people-section">
        <div className="pr-filter-bar">
          <div>
            <h2 style={{ margin: 0 }}>Late permissions</h2>
            <p className="muted small" style={{ margin: '2px 0 0' }}>
              Dates where late arrivals are allowed for everyone, a department, or one employee.
            </p>
          </div>
          {canManage && (
            <button type="button" className="btn secondary" onClick={openAddPermission}>
              + Add permission
            </button>
          )}
        </div>

        <div className="pr-perm-filters">
          <Field label="From date" id="perm-filter-from">
            <input
              type="date"
              value={permFilter.from}
              onChange={(e) => setPermFilter((prev) => ({ ...prev, from: e.target.value }))}
            />
          </Field>
          <Field label="To date" id="perm-filter-to">
            <input
              type="date"
              value={permFilter.to}
              onChange={(e) => setPermFilter((prev) => ({ ...prev, to: e.target.value }))}
            />
          </Field>
          {(permFilter.from || permFilter.to) && (
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => setPermFilter({ from: '', to: '' })}
            >
              Clear dates
            </button>
          )}
        </div>

        {filterRangeInvalid && (
          <div className="alert warn">To date cannot be earlier than from date.</div>
        )}
        {permNotice && <div className="alert success" role="status">{permNotice}</div>}
        <ErrorBanner error={permActionError} />
        {!filterRangeInvalid && (
          <ErrorBanner
            error={permQuery.error}
            message={permQuery.error ? friendlyMessage(permQuery.error) : null}
            onRetry={permQuery.reload}
          />
        )}

        <div className={`panel${permQuery.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Covers</th>
                <th>Dates</th>
                <th>Reason</th>
                {canManage && <th className="right">Action</th>}
              </tr>
            </thead>
            <tbody>
              {permQuery.loading && permissions.length === 0 ? (
                <TableSkeleton cols={canManage ? 4 : 3} rows={3} />
              ) : permissions.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 4 : 3} className="center-note">
                    {permFilter.from || permFilter.to
                      ? 'No late permissions overlap those dates.'
                      : 'No late permissions added yet.'}
                  </td>
                </tr>
              ) : (
                pagedPermissions.rows.map((p) => {
                  const covers = latePermissionScopeLabel(p, {
                    unitName: (id) => (id ? unitNameById[id] || null : null),
                    workerName: (id) => (id ? workerNameById[id] || null : null),
                  })
                  const dates =
                    p.start_date === p.end_date
                      ? formatDate(p.start_date)
                      : `${formatDate(p.start_date)} to ${formatDate(p.end_date)}`
                  return (
                    <tr key={p.id}>
                      <td>
                        <strong>{covers}</strong>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{dates}</td>
                      <td className="muted small">{p.reason || '—'}</td>
                      {canManage && (
                        <td className="right">
                          <button
                            type="button"
                            className="btn danger-outline small-btn"
                            onClick={() => setRemovingPerm(p)}
                          >
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pagedPermissions.pagerProps} />
      </section>

      {permModalOpen && (
        <FormDialog
          title="Add late permission"
          intro="Allows late arrivals on these dates without using free lates or deducting pay. A single permission covers at most 366 days."
          onClose={() => setPermModalOpen(false)}
          onSubmit={handleCreatePermission}
          submitLabel="Add permission"
          savingLabel="Adding..."
          saving={permSaving}
          error={permError}
        >
          <div className="field">
            <span className="pr-fieldset-legend" id="perm-scope-label">Who it covers</span>
            <div className="segmented leave-part-segmented" role="group" aria-labelledby="perm-scope-label">
              {LATE_PERMISSION_SCOPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={permForm.scope === opt.value ? 'active' : undefined}
                  aria-pressed={permForm.scope === opt.value}
                  onClick={() => updatePermField('scope', opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {permForm.scope === 'unit' && (
            <Field
              label="Department"
              required
              error={permErr('unit_id')}
              hint={!canReadUnits ? 'Your login does not have permission to read departments.' : undefined}
            >
              <UnitSelect
                units={units}
                value={permForm.unit_id || null}
                emptyLabel="Select a department…"
                disabled={!canReadUnits}
                onChange={(id) => updatePermField('unit_id', id || '')}
              />
            </Field>
          )}

          {permForm.scope === 'worker' && (
            <Field
              label="Employee"
              required
              error={permErr('worker_id')}
              hint="You cannot give a late permission to yourself."
            >
              <SearchableSelect
                searchPlaceholder="Search employee…"
                emptyText={workersQuery.loading ? 'Loading employees…' : 'No matching employees'}
                value={permForm.worker_id}
                onChange={(e) => updatePermField('worker_id', e.target.value)}
              >
                <option value="">Select an employee…</option>
                {selectableWorkers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {workerDisplayName(w)}{w.worker_code ? ` (${w.worker_code})` : ''}
                  </option>
                ))}
              </SearchableSelect>
            </Field>
          )}

          <div className="grid-2">
            <Field label="Start date" required error={permErr('start_date')}>
              <input
                type="date"
                value={permForm.start_date}
                onChange={(e) => updatePermField('start_date', e.target.value)}
              />
            </Field>
            <Field
              label="End date"
              required
              error={permErr('end_date')}
              hint={
                permSpan !== null && permSpan >= 1 && permSpan <= 366
                  ? `${permSpan} ${permSpan === 1 ? 'day' : 'days'} (max 366)`
                  : 'At most 366 days.'
              }
            >
              <input
                type="date"
                value={permForm.end_date}
                onChange={(e) => updatePermField('end_date', e.target.value)}
              />
            </Field>
          </div>

          <Field label="Reason" required error={permErr('reason')}>
            <textarea
              rows={2}
              value={permForm.reason}
              onChange={(e) => updatePermField('reason', e.target.value)}
              placeholder="For example: Heavy rain disruption or client visit"
            />
          </Field>
        </FormDialog>
      )}

      {removingPerm && (
        <Dialog title="Remove late permission?" onClose={() => !removingBusy && setRemovingPerm(null)}>
          <p className="pr-confirm-note">
            Remove the late permission for{' '}
            <strong>
              {latePermissionScopeLabel(removingPerm, {
                unitName: (id) => (id ? unitNameById[id] || null : null),
                workerName: (id) => (id ? workerNameById[id] || null : null),
              })}
            </strong>{' '}
            ({removingPerm.start_date === removingPerm.end_date
              ? formatDate(removingPerm.start_date)
              : `${formatDate(removingPerm.start_date)} to ${formatDate(removingPerm.end_date)}`})?
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn secondary"
              disabled={removingBusy}
              onClick={() => setRemovingPerm(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={removingBusy}
              aria-busy={removingBusy}
              onClick={handleRemovePermission}
            >
              {removingBusy ? 'Removing...' : 'Remove permission'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
