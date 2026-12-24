import { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { getWorkers, getLeavePlans, createLeavePlan, updateLeavePlan, getLeaveRequests, approveLeaveRequest, getWorkerBalances } from '../api.js'
import { formatDate, statusLabel, toList } from '../utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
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
  const [balances, setBalances] = useState([])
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
  const fieldErrors = getFieldErrors(error)
  const workerNames = useMemo(
    () => Object.fromEntries(workers.map((w) => [w.id, `${w.first_name} ${w.last_name}`.trim()])),
    [workers],
  )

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
      setBalances(toList(await getWorkerBalances(workerId)))
    } catch (err) {
      setActionError(err)
    }
  }

  useEffect(() => {
    if (me) loadBalances(me.id)
  }, [me?.id])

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
    setEditingPlan(plan)
    setForm({
      code: plan.code,
      name: plan.name,
      annual_quota: Number(plan.annual_quota),
      accrual_frequency: plan.accrual_frequency,
      carryforward_max: Number(plan.carryforward_max),
      is_encashable: Boolean(plan.is_encashable),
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
      const body = {
        name: form.name.trim(),
        annual_quota: Number(form.annual_quota),
        accrual_frequency: form.accrual_frequency,
        carryforward_max: Number(form.carryforward_max),
        is_encashable: Boolean(form.is_encashable),
      }
      if (editingPlan) {
        await updateLeavePlan(editingPlan.id, body)
      } else {
        await createLeavePlan({ ...body, code: form.code.trim().toUpperCase() })
      }
      closeForm()
      loadData()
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

  const waiting = requests.filter((r) => r.status === 'pending' && canApprove && r.worker_id !== me?.id)
  const [q, setQ] = useState('')
  const shownRequests = searchRows(onlyPending ? waiting : requests, q, (r) => [workerNames[r.worker_id], r.reason, statusLabel(r.status), formatDate(r.start_date), formatDate(r.end_date)])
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
              {balances.map((b) => (
                <div key={b.leave_plan_id} className="panel">
                  <div className="stat-value">{Number(b.current_balance)}</div>
                  <div className="stat-sub">days of {b.plan_name} left</div>
                </div>
              ))}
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
            {plans.map((p) => (
              <div key={p.id} className="panel">
                <div className="section-head">
                  <span className="mono">{p.code}</span>
                  <div className="row-actions">
                    {p.is_encashable && <span className="chip">Encashable</span>}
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
                <div className="stat-sub">{p.annual_quota} days a year</div>
                <div className="stat-sub">
                  Carry forward up to {p.carryforward_max} days ({statusLabel(p.accrual_frequency)})
                </div>
              </div>
            ))}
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
                pagedShownRequests.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.worker_id === me?.id ? 'You' : workerNames[r.worker_id] || <span className="mono muted">{r.worker_id}</span>}</td>
                    <td>{formatDate(r.start_date)}</td>
                    <td>{formatDate(r.end_date)}</td>
                    <td><strong>{r.days_count}</strong></td>
                    <td>{r.reason || <span className="muted">—</span>}</td>
                    <td><StatusBadge status={r.status} label={statusLabel(r.status)} /></td>
                    <td className="right">
                      {r.status === 'pending' && canApprove && r.worker_id !== me?.id && (
                        <div className="table-actions">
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
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pagedShownRequests.pagerProps} />
      </div>

      {applying && (
        <LeaveApplyDialog
          workerId={me.id}
          balances={balances}
          onClose={() => setApplying(false)}
          onSaved={() => {
            setApplying(false)
            loadData()
          }}
        />
      )}

      {modalOpen && (
        <FormDialog
          title={editingPlan ? 'Edit leave plan' : 'Create a leave plan'}
          intro={
            editingPlan
              ? "Changing a plan does not change anyone's existing balance."
              : 'A plan sets how many days of one kind of leave people get, and how much can roll over.'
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
          </div>
        </FormDialog>
      )}
    </div>
  )
}
