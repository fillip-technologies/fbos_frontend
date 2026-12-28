import { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import {
  getWorkers,
  getLeavePlans,
  createLeavePlan,
  updateLeavePlan,
  getLeaveRequests,
  approveLeaveRequest,
  cancelLeaveRequest,
  getWorkerBalances,
} from '../api.js'
import {
  buildLeavePlanBody,
  canCancelLeaveRequest,
  formatRequestDays,
  formatShortLeaveThisYear,
  formatTakenThisYear,
  halfDayWindow,
  isUnlimited,
} from '../leaveRequests.js'
import { formatDate, statusLabel, todayISO, toList } from '../utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/features/people/people.css'
import '@/features/people/jobDescriptions.css'
import FormDialog from '../components/FormDialog.jsx'
import Field from '../components/Field.jsx'
import LeaveApplyDialog from '../components/LeaveApplyDialog.jsx'
import useMyWorker from '../useMyWorker.js'
import { followName, suggestCode } from '@/shared/utils/codes.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { searchRows } from '@/shared/utils/search.js'

const EMPTY_FORM = {
  code: '',
  name: '',
  is_unlimited: false,
  is_paid: false,
  annual_quota: 12,
  accrual_frequency: 'annual',
  carryforward_max: 5,
  is_encashable: false,
}

export default function LeaveManager() {
  const { user } = useAuth()
  const canApprove = hasAccess(user, ACCESS.approveLeaves)
  const { worker: me, missing } = useMyWorker()
  const [params, setParams] = useSearchParams()
  const [balanceState, setBalanceState] = useState({ workerId: null, items: [] })
  const [onlyPending, setOnlyPending] = useState(false)
  const [plans, setPlans] = useState([])
  const [requests, setRequests] = useState([])
  const [workers, setWorkers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingPlan, setEditingPlan] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [cancelling, setCancelling] = useState(null)
  const [cancellingBusy, setCancellingBusy] = useState(false)
  const [cancelError, setCancelError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const workerNames = useMemo(
    () => Object.fromEntries(workers.map((w) => [w.id, `${w.first_name} ${w.last_name}`.trim()])),
    [workers],
  )
  const today = todayISO()
  const nowDate = new Date()
  const now = `${String(nowDate.getHours()).padStart(2, '0')}:${String(nowDate.getMinutes()).padStart(2, '0')}`

  const loadData = async () => {
    try {
      setLoading(true)
      setLoadError(null)
      const [planRes, requestRes, workerRes] = await Promise.all([
        getLeavePlans(),
        getLeaveRequests(),
        // Names only: someone who may not list employees still sees their own leave.
        getWorkers({ limit: 100 }).catch(() => []),
      ])
      setPlans(toList(planRes))
      setRequests(toList(requestRes))
      setWorkers(toList(workerRes))
    } catch (err) {
      setLoadError(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const loadBalances = async (workerId) => {
    try {
      const items = toList(await getWorkerBalances(workerId))
      setBalanceState({ workerId, items })
    } catch (err) {
      setActionError(err)
      setBalanceState((prev) => (prev.workerId === workerId ? prev : { workerId, items: [] }))
    }
  }

  useEffect(() => {
    if (me) loadBalances(me.id)
  }, [me?.id])

  const balancesLoaded = Boolean(me) && balanceState.workerId === me.id
  const balances = balancesLoaded ? balanceState.items : []
  const applying = Boolean(me) && params.get('apply') === '1'
  const setApplying = (open) => setParams(open ? { apply: '1' } : {}, { replace: true })

  // "Sick leave" -> "SICK_LEAVE", or "SICK_LEAVE_2" when a plan already has it.
  const planCodeFor = (name) => suggestCode(name, plans.map((p) => p.code), { style: 'upperSnake', maxLength: 32 })
  const openForm = () => {
    setEditingPlan(null)
    setForm(EMPTY_FORM)
    setError(null)
    setModalOpen(true)
  }

  const openEditForm = (plan) => {
    const unlimited = isUnlimited(plan)
    setEditingPlan(plan)
    setForm({
      code: plan.code,
      name: plan.name,
      is_unlimited: unlimited,
      is_paid: Boolean(plan.is_paid),
      annual_quota: Number(plan.annual_quota),
      accrual_frequency: plan.accrual_frequency,
      carryforward_max: Number(plan.carryforward_max),
      is_encashable: unlimited ? false : Boolean(plan.is_encashable),
    })
    setError(null)
    setModalOpen(true)
  }

  const closeForm = () => {
    setModalOpen(false)
    setEditingPlan(null)
  }

  const handleSavePlan = async (e) => {
    e.preventDefault()
    try {
      setSaving(true)
      setError(null)
      const body = buildLeavePlanBody(form, { editing: Boolean(editingPlan) })
      if (editingPlan) {
        await updateLeavePlan(editingPlan.id, body)
      } else {
        await createLeavePlan(body)
      }
      closeForm()
      loadData()
      if (me) loadBalances(me.id)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const handleApprove = async (id, approved) => {
    try {
      setActionError(null)
      await approveLeaveRequest(id, approved)
      loadData()
    } catch (err) {
      setActionError(err)
    }
  }

  const openCancelDialog = (request) => {
    setCancelError(null)
    setCancelling(request)
  }

  const closeCancelDialog = () => {
    if (cancellingBusy) return
    setCancelling(null)
    setCancelError(null)
  }

  const confirmCancel = async () => {
    if (!cancelling) return
    try {
      setCancellingBusy(true)
      setCancelError(null)
      await cancelLeaveRequest(cancelling.id)
      setCancelling(null)
      loadData()
      if (me) loadBalances(me.id)
    } catch (err) {
      setCancelError(err)
    } finally {
      setCancellingBusy(false)
    }
  }

  const waiting = requests.filter((r) => r.status === 'pending' && canApprove && r.worker_id !== me?.id)
  const [q, setQ] = useState('')
  const shownRequests = searchRows(onlyPending ? waiting : requests, q, (r) => [
    r.worker_name,
    workerNames[r.worker_id],
    r.reason,
    statusLabel(r.status),
    formatDate(r.start_date),
    formatDate(r.end_date),
    formatRequestDays(r),
  ])
  const pagedShownRequests = usePageSlice(shownRequests)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Leave Management</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Leave balance, leave application and approval.
          </p>
        </div>
        <div className="row-actions">
          {canApprove && (
            <button type="button" className="btn secondary" onClick={openForm}>
              + Create leave plan
            </button>
          )}
          {me && (
            <button type="button" className="btn" onClick={() => setApplying(true)}>
              Apply for leave
            </button>
          )}
        </div>
      </div>

      {missing && (
        <div className="alert">Your login has no employee record yet, so you can't apply for leave. HR can add one under Users and employees.</div>
      )}

      {me && (
        <div className="people-section">
          <h2>My leave balance</h2>
          {balances.length === 0 ? (
            <div className="panel center-note">No leave types yet. HR creates them first.</div>
          ) : (
            <div className="cards">
              {balances.map((b) => {
                if (isUnlimited(b)) {
                  const shortText = formatShortLeaveThisYear(b)
                  return (
                    <div key={b.leave_plan_id} className="panel">
                      <div className="stat-value">No limit</div>
                      <div className="stat-sub">{b.plan_name}</div>
                      <div className="stat-sub">{formatTakenThisYear(b)}</div>
                      {shortText && <div className="stat-sub">{shortText}</div>}
                    </div>
                  )
                }
                return (
                  <div key={b.leave_plan_id} className="panel">
                    <div className="stat-value">{Number(b.current_balance)}</div>
                    <div className="stat-sub">days of {b.plan_name} left</div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      <ErrorBanner error={loadError} onRetry={loadData} />
      <ErrorBanner error={actionError} />

      {waiting.length > 0 && (
        <div className="alert warn hr-attention">
          <span><strong>{waiting.length}</strong> leave {waiting.length === 1 ? 'application is' : 'applications are'} waiting for your decision.</span>
          {!onlyPending && <button type="button" className="btn small-btn" onClick={() => setOnlyPending(true)}>Show them</button>}
        </div>
      )}

      <div className="people-section">
        <h2>Leave plans</h2>
        {plans.length === 0 ? (
          <div className="panel center-note">{loading ? 'Loading leave plans...' : 'No leave plans yet.'}</div>
        ) : (
          <div className="cards">
            {plans.map((p) => {
              const unlimited = isUnlimited(p)
              return (
                <div key={p.id} className="panel">
                  <div className="section-head">
                    <span className="mono">{p.code}</span>
                    <div className="row-actions">
                      {!unlimited && p.is_encashable && <span className="chip">Encashable</span>}
                      {canApprove && (
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          aria-label={`Edit ${p.name}`}
                          onClick={() => openEditForm(p)}
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="stat-value">{p.name}</div>
                  <div className="stat-sub">{p.is_paid ? 'Paid' : 'Unpaid'}</div>
                  {unlimited ? (
                    <div className="stat-sub">No limit</div>
                  ) : (
                    <>
                      <div className="stat-sub">{p.annual_quota} days a year</div>
                      <div className="stat-sub">
                        Carry forward up to {p.carryforward_max} days ({statusLabel(p.accrual_frequency)})
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="people-section">
        <h2>Leave applications</h2>
        {canApprove && (
          <div className="jd-filters" role="group" aria-label="Filter applications">
            <button type="button" className={`jd-filter-chip${!onlyPending ? ' active' : ''}`} aria-pressed={!onlyPending} onClick={() => setOnlyPending(false)}>All ({requests.length})</button>
            <button type="button" className={`jd-filter-chip${onlyPending ? ' active' : ''}`} aria-pressed={onlyPending} onClick={() => setOnlyPending(true)}>Waiting for me ({waiting.length})</button>
          </div>
        )}
        {requests.length > 0 && (
          <div className="toolbar">
            <SearchBox value={q} placeholder="Search employee, reason or status" immediate onChange={setQ} />
          </div>
        )}
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Employee</th>
                <th>From</th>
                <th>To</th>
                <th>Days</th>
                <th>Reason</th>
                <th>Status</th>
                <th className="right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton cols={7} />
              ) : shownRequests.length === 0 ? (
                <tr><td colSpan={7} className="center-note">{q ? `No applications match “${q}”.` : onlyPending ? 'Nothing is waiting for you.' : 'No leave applications yet.'}</td></tr>
              ) : (
                pagedShownRequests.rows.map((r) => {
                  const windowText = halfDayWindow(r)
                  const showApprove = r.status === 'pending' && canApprove && r.worker_id !== me?.id
                  const showCancel = canCancelLeaveRequest(r, { myWorkerId: me?.id, today, now })
                  return (
                    <tr key={r.id}>
                      <td>{r.worker_id === me?.id ? 'You' : r.worker_name || workerNames[r.worker_id] || <span className="mono muted">{r.worker_id}</span>}</td>
                      <td>{formatDate(r.start_date)}</td>
                      <td>{formatDate(r.end_date)}</td>
                      <td>
                        <strong>{formatRequestDays(r)}</strong>
                        {windowText && <div className="muted small">{windowText}</div>}
                      </td>
                      <td>{r.reason || <span className="muted">—</span>}</td>
                      <td><StatusBadge status={r.status} label={statusLabel(r.status)} /></td>
                      <td className="right">
                        {(showApprove || showCancel) && (
                          <div className="table-actions">
                            {showApprove && (
                              <>
                                <button type="button" className="btn small-btn" onClick={() => handleApprove(r.id, true)}>
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="btn danger-outline small-btn"
                                  onClick={() => handleApprove(r.id, false)}
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {showCancel && (
                              <button
                                type="button"
                                className="btn secondary small-btn"
                                onClick={() => openCancelDialog(r)}
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pagedShownRequests.pagerProps} />
      </div>

      {applying && balancesLoaded && (
        <LeaveApplyDialog
          workerId={me.id}
          balances={balances}
          onClose={() => setApplying(false)}
          onSaved={() => {
            setApplying(false)
            loadData()
            if (me) loadBalances(me.id)
          }}
        />
      )}

      {cancelling && (
        <Dialog title="Cancel leave request" onClose={closeCancelDialog}>
          <p className="dialog-intro">
            Cancel your leave request for{' '}
            <strong>
              {cancelling.start_date === cancelling.end_date
                ? formatDate(cancelling.start_date)
                : `${formatDate(cancelling.start_date)} to ${formatDate(cancelling.end_date)}`}
            </strong>{' '}
            ({formatRequestDays(cancelling)})?
          </p>
          <ErrorBanner error={cancelError} />
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={closeCancelDialog} disabled={cancellingBusy}>
              Keep leave
            </button>
            <button type="button" className="btn danger" onClick={confirmCancel} disabled={cancellingBusy} aria-busy={cancellingBusy}>
              {cancellingBusy ? 'Cancelling...' : 'Cancel leave'}
            </button>
          </div>
        </Dialog>
      )}

      {modalOpen && (
        <FormDialog
          title={editingPlan ? 'Edit leave plan' : 'Create a leave plan'}
          intro={
            editingPlan
              ? "Changing a plan does not change anyone's existing balance."
              : 'A plan sets how much of one kind of leave people get, and whether unused days can roll over.'
          }
          onClose={closeForm}
          onSubmit={handleSavePlan}
          submitLabel={editingPlan ? 'Save changes' : 'Create plan'}
          savingLabel={editingPlan ? 'Saving...' : 'Creating...'}
          saving={saving}
          error={error}
        >
          <div className="grid-2">
            <Field label="Name" required error={fieldErrors.name}>
              <input
                type="text"
                value={form.name}
                onChange={(e) =>
                  setForm({
                    ...form,
                    name: e.target.value,
                    code: editingPlan ? form.code : followName(form.code, form.name, e.target.value, planCodeFor),
                  })
                }
                placeholder="e.g. Sick and medical leave"
                autoFocus
              />
            </Field>
            <Field
              label="Code"
              required={!editingPlan}
              error={fieldErrors.code}
              hint={editingPlan ? 'Code cannot be changed.' : 'Filled in from the name and unique. You can change it.'}
            >
              <input
                type="text"
                className="upper"
                maxLength={32}
                value={form.code}
                readOnly={Boolean(editingPlan)}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="SICK_LEAVE"
              />
            </Field>
          </div>
          <div className="field">
            <span className="pr-fieldset-legend" id="leave-pay-label">Pay</span>
            <div className="segmented leave-part-segmented" role="group" aria-labelledby="leave-pay-label">
              <button
                type="button"
                className={!form.is_paid ? 'active' : undefined}
                aria-pressed={!form.is_paid}
                onClick={() => setForm({ ...form, is_paid: false })}
              >
                Unpaid
              </button>
              <button
                type="button"
                className={form.is_paid ? 'active' : undefined}
                aria-pressed={Boolean(form.is_paid)}
                onClick={() => setForm({ ...form, is_paid: true })}
              >
                Paid
              </button>
            </div>
            <div className="hint">Unpaid leave cuts pay in payroll.</div>
            {fieldErrors.is_paid && <div className="field-error">{fieldErrors.is_paid}</div>}
          </div>
          <div className="field check-field">
            <label htmlFor="is_unlimited">
              <input
                id="is_unlimited"
                type="checkbox"
                checked={form.is_unlimited}
                onChange={(e) =>
                  setForm({
                    ...form,
                    is_unlimited: e.target.checked,
                    ...(e.target.checked ? { is_encashable: false } : {}),
                  })
                }
              />
              No limit
            </label>
            <div className="hint">People can take as much as they need. Every request still needs approval.</div>
          </div>
          {!form.is_unlimited && (
            <>
              <div className="grid-2">
                <Field label="Days per year" required error={fieldErrors.annual_quota}>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={form.annual_quota}
                    onChange={(e) => setForm({ ...form, annual_quota: e.target.value })}
                  />
                </Field>
                <Field label="Max carry forward (days)" required error={fieldErrors.carryforward_max}>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={form.carryforward_max}
                    onChange={(e) => setForm({ ...form, carryforward_max: e.target.value })}
                  />
                </Field>
                <Field label="Accrual" error={fieldErrors.accrual_frequency}>
                  <select
                    value={form.accrual_frequency}
                    onChange={(e) => setForm({ ...form, accrual_frequency: e.target.value })}
                  >
                    <option value="annual">Annual</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                  </select>
                </Field>
              </div>
              <div className="field check-field">
                <label htmlFor="is_encashable">
                  <input
                    id="is_encashable"
                    type="checkbox"
                    checked={form.is_encashable}
                    onChange={(e) => setForm({ ...form, is_encashable: e.target.checked })}
                  />
                  Unused days can be paid out when someone leaves (full and final)
                </label>
                {fieldErrors.is_encashable && <div className="field-error">{fieldErrors.is_encashable}</div>}
              </div>
            </>
          )}
        </FormDialog>
      )}
    </div>
  )
}
