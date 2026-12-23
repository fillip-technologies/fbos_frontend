import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { getPayrollRuns, createPayrollRun, disbursePayrollRun, getReimbursements, approveReimbursement } from '../api.js'
import { formatCurrency, formatDate, statusLabel, toList } from '../utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/features/people/people.css'
import FormDialog from '../components/FormDialog.jsx'
import Field from '../components/Field.jsx'
import ClaimDialog from '../components/ClaimDialog.jsx'
import PayslipsDialog from '../components/PayslipsDialog.jsx'
import useMyWorker from '../useMyWorker.js'
import { CLAIM_CATEGORIES } from '../selfService.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { searchRows } from '@/shared/utils/search.js'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const newForm = () => ({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 })

function payrollPostingMessage(rawError) {
  const text = String(rawError || '')
  if (text.includes('PERIOD_CLOSED')) return 'The month is closed in the books; reopen it or ask the accountant.'
  if (text.includes('ENTRY_NOT_BALANCED')) return 'The payroll totals did not balance; check deductions and try again.'
  if (text.includes('PERMISSION_DENIED') || text.includes('HTTP 403')) return 'Missing access to post payroll to the books.'
  return 'The books refused this payroll posting.'
}

export default function PayrollHub() {
  const { user } = useAuth()
  const canReadComp = hasAccess(user, ACCESS.compensation)
  const canManage = hasAccess(user, ACCESS.manageCompensation)
  const canBooks = hasAccess(user, ACCESS.books)
  const { worker: me, missing } = useMyWorker()
  const [params, setParams] = useSearchParams()
  // Only payroll managers/readers load company pay runs; every employee still sees their own claims.
  const [seesRuns, setSeesRuns] = useState(canReadComp)
  const [payslipsOf, setPayslipsOf] = useState(null)
  const [runs, setRuns] = useState([])
  const [reimbursements, setReimbursements] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState(newForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const loadData = async () => {
    try {
      setLoading(true)
      setLoadError(null)
      // Pay run totals cover everyone, so People refuses them to anyone without company-wide access;
      // their own claims still show.
      const [runRes, claimRes] = await Promise.all([
        !canReadComp ? [] : getPayrollRuns().catch((err) => {
          if (err.status !== 403) throw err
          setSeesRuns(false)
          return []
        }),
        getReimbursements(),
      ])
      setRuns(toList(runRes))
      setReimbursements(toList(claimRes))
    } catch (err) {
      setLoadError(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const openForm = () => {
    setForm(newForm())
    setError(null)
    setModalOpen(true)
  }

  const handleCreateRun = async (e) => {
    e.preventDefault()
    try {
      setSaving(true)
      setError(null)
      await createPayrollRun({ year: Number(form.year), month: Number(form.month) })
      setModalOpen(false)
      loadData()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const claiming = Boolean(me) && params.get('claim') === '1'
  const setClaiming = (open) => setParams(open ? { claim: '1' } : {}, { replace: true })

  const act = async (action) => {
    try {
      setActionError(null)
      await action()
      loadData()
    } catch (err) {
      setActionError(err)
    }
  }

  const handleDisburse = (id) => {
    if (!window.confirm('Disburse this payroll run? This finalizes the payslips and queues the payments.')) return
    act(() => disbursePayrollRun(id))
  }

  const waitingClaims = canManage ? reimbursements.filter((c) => c.status === 'submitted' && c.worker_id !== me?.id) : []
  const unpaidRuns = canManage ? runs.filter((r) => r.status === 'calculated') : []
  const [claimQuery, setClaimQuery] = useState('')
  const shownClaims = searchRows(reimbursements, claimQuery, (c) => [c.claim_code, CLAIM_CATEGORIES[c.category] || c.category, c.description, statusLabel(c.status), formatDate(c.spent_date)])
  const pagedReimbursements = usePageSlice(shownClaims)
  const pagedRuns = usePageSlice(runs)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Salary &amp; Reimbursement</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Monthly payroll, payslips and reimbursement.
          </p>
        </div>
        <div className="row-actions">
          {canManage && (
            <button type="button" className="btn secondary" onClick={openForm}>
              + Run payroll
            </button>
          )}
          {me && (
            <button type="button" className="btn" onClick={() => setClaiming(true)}>
              Reimbursement claim
            </button>
          )}
        </div>
      </div>

      {missing && (
        <div className="alert">Your login has no employee record yet, so you can't claim a reimbursement. HR can add one under Users and employees.</div>
      )}

      <ErrorBanner error={loadError} onRetry={loadData} />
      <ErrorBanner error={actionError} />

      {(waitingClaims.length > 0 || unpaidRuns.length > 0) && (
        <div className="alert warn hr-attention">
          <span>
            {unpaidRuns.length > 0 && <><strong>{unpaidRuns.length}</strong> pay {unpaidRuns.length === 1 ? 'run is' : 'runs are'} calculated but not paid yet. </>}
            {waitingClaims.length > 0 && <><strong>{waitingClaims.length}</strong> reimbursement {waitingClaims.length === 1 ? 'claim is' : 'claims are'} waiting for your decision.</>}
          </span>
        </div>
      )}

      {seesRuns && (
      <div className="people-section">
        <h2>Pay runs</h2>
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Code</th>
                <th>Period</th>
                <th>Employees</th>
                <th>Gross</th>
                <th>Deductions</th>
                <th>Net</th>
                <th>Status</th>
                <th className="right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton cols={8} rows={3} />
              ) : runs.length === 0 ? (
                <tr><td colSpan={8} className="center-note">No pay runs yet.{canManage ? ' Use “+ Run payroll” to calculate the first one.' : ''}</td></tr>
              ) : (
                pagedRuns.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.payroll_code}</td>
                    <td><strong>{MONTHS[r.month - 1] || r.month} {r.year}</strong></td>
                    <td>{r.total_workers}</td>
                    <td>{formatCurrency(r.total_gross)}</td>
                    <td className="amount-neg">-{formatCurrency(r.total_deductions)}</td>
                    <td><strong>{formatCurrency(r.total_net)}</strong></td>
                    <td>
                      <StatusBadge status={r.status} label={statusLabel(r.status)} />
                      {r.status === 'disbursed' && r.posting_status === 'failed' && (
                        <div className="field-error" style={{ marginTop: 4 }} title={r.posting_error || ''}>
                          Not posted to accounts: {payrollPostingMessage(r.posting_error)}
                        </div>
                      )}
                      {r.status === 'disbursed' && r.posting_status === 'pending' && (
                        <div className="muted small" style={{ marginTop: 4 }}>Posting pending…</div>
                      )}
                    </td>
                    <td className="right">
                      <button type="button" className="btn secondary small-btn" onClick={() => setPayslipsOf(r)}>
                        Payslips
                      </button>{' '}
                      {r.status === 'disbursed' && canBooks && r.posting_status === 'posted' && (
                        <>
                          <Link className="btn secondary small-btn" to={`/books?tab=journal&source_type=payroll_run&source_id=${r.id}`}>
                            Posted to accounts
                          </Link>{' '}
                        </>
                      )}
                      {r.status === 'calculated' && canManage && (
                        <button type="button" className="btn small-btn" onClick={() => handleDisburse(r.id)}>
                          Disburse
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pagedRuns.pagerProps} />
      </div>

      )}

      <div className="people-section">
        <h2>Reimbursement claims</h2>
        {reimbursements.length > 0 && (
          <div className="toolbar">
            <SearchBox value={claimQuery} placeholder="Search claim, category, description or status" immediate onChange={setClaimQuery} />
          </div>
        )}
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Claim</th>
                <th>Category</th>
                <th>Amount</th>
                <th>Date</th>
                <th>Description</th>
                <th>Status</th>
                <th className="right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeleton cols={7} rows={4} />
              ) : shownClaims.length === 0 ? (
                <tr><td colSpan={7} className="center-note">{claimQuery ? `No claims match “${claimQuery}”.` : 'No reimbursement claims yet.'}</td></tr>
              ) : (
                pagedReimbursements.rows.map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.claim_code}</td>
                    <td>{CLAIM_CATEGORIES[c.category] || c.category}</td>
                    <td><strong>{formatCurrency(c.amount, c.currency)}</strong></td>
                    <td>{formatDate(c.spent_date)}</td>
                    <td className="muted small">{c.description || '—'}</td>
                    <td><StatusBadge status={c.status} label={statusLabel(c.status)} /></td>
                    <td className="right">
                      {c.status === 'submitted' && canManage && c.worker_id !== me?.id && (
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn small-btn"
                            onClick={() => act(() => approveReimbursement(c.id, true))}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="btn danger-outline small-btn"
                            onClick={() => act(() => approveReimbursement(c.id, false))}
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
        <Pager {...pagedReimbursements.pagerProps} />
      </div>

      {payslipsOf && (
        <PayslipsDialog
          run={payslipsOf}
          title={`Payslips: ${MONTHS[payslipsOf.month - 1] || payslipsOf.month} ${payslipsOf.year}`}
          onClose={() => setPayslipsOf(null)}
        />
      )}

      {claiming && (
        <ClaimDialog
          workerId={me.id}
          onClose={() => setClaiming(false)}
          onSaved={() => {
            setClaiming(false)
            loadData()
          }}
        />
      )}

      {modalOpen && (
        <FormDialog
          title="Run payroll"
          intro="Calculates payslips for every active employee for the month. Nothing is paid until you disburse the run."
          onClose={() => setModalOpen(false)}
          onSubmit={handleCreateRun}
          submitLabel="Calculate payroll"
          savingLabel="Calculating..."
          saving={saving}
          error={error}
        >
          <div className="grid-2">
            <Field label="Month" required error={fieldErrors.month}>
              <select value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })}>
                {MONTHS.map((name, i) => (
                  <option key={name} value={i + 1}>{name}</option>
                ))}
              </select>
            </Field>
            <Field label="Year" required error={fieldErrors.year}>
              <input
                type="number"
                min="2000"
                max="2100"
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value })}
              />
            </Field>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
