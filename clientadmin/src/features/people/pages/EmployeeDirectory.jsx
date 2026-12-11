import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getWorkers, createWorker } from '../api.js'
import { formatDate, identitySyncBadge, statusLabel, toList, todayISO, workerDisplayName } from '../utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import useAccessCatalog from '@/features/access/useAccessCatalog.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/features/people/people.css'
import '@/features/people/jobDescriptions.css'
import ImportFromUsersModal from '../components/ImportFromUsersModal.jsx'
import FormDialog from '../components/FormDialog.jsx'
import Field from '../components/Field.jsx'
import Pager from '@/shared/components/Pager.jsx'

const PAGE_SIZE = 50
const STATUS_CHIPS = [['', 'All'], ['active', 'Active'], ['probation', 'Probation'], ['on_leave', 'On leave'], ['noticed', 'Serving notice'], ['exited', 'Exited']]
const initialsOf = (name) => String(name || '').split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
const SEARCH_DELAY_MS = 300

const newForm = () => ({
  first_name: '',
  last_name: '',
  work_email: '',
  phone: '',
  designation: '',
  employment_type: 'full_time',
  status: 'active',
  date_of_joining: todayISO(),
  custom_worker_code: '',
  attendance_code: '',
})

// The employee directory. On its own (`/people/employees`) it is for someone who may read employees but not
// users. The Users and employees page shows it `embedded` with `hasLogin={false}`: the people without a login.
export default function EmployeeDirectory({ embedded = false, hasLogin, needsCompletion } = {}) {
  const { orgId } = useActiveOrg()
  const { user } = useAuth()
  const canManage = hasAccess(user, ACCESS.manageEmployees)
  // The designation is a role from Identity (the same names "Add from users" uses). Reading roles needs
  // its own permission: without it the field stays a text box so nobody is blocked.
  const { roles } = useAccessCatalog(orgId)
  const roleNames = roles.map((role) => role.name || role.code)
  const [workers, setWorkers] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [stack, setStack] = useState([])
  const [cursorNow, setCursorNow] = useState(null)
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [onlyToComplete, setOnlyToComplete] = useState(Boolean(needsCompletion))
  const [modalOpen, setModalOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [form, setForm] = useState(newForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const showOnlyIncomplete = needsCompletion !== undefined ? Boolean(needsCompletion) : onlyToComplete

  // One page at a time: `before` are the cursors of the pages already passed (for Previous).
  const loadData = async (cursor = null, before = []) => {
    try {
      setLoading(true)
      setLoadError(null)
      const params = { limit: pageSize }
      if (search) params.search = search
      if (statusFilter) params.status = statusFilter
      if (hasLogin !== undefined) params.has_login = hasLogin
      if (showOnlyIncomplete) params.needs_completion = true
      if (cursor) params.cursor = cursor
      const res = await getWorkers(params)
      setWorkers(toList(res))
      setStack(before)
      setCursorNow(cursor)
      setNextCursor(res?.page?.has_more ? res.page.next_cursor : null)
    } catch (err) {
      setLoadError(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => loadData(), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search, statusFilter, hasLogin, showOnlyIncomplete, pageSize])

  const openForm = () => {
    setForm(newForm())
    setError(null)
    setModalOpen(true)
  }

  const handleCreate = async (e) => {
    e.preventDefault()
    try {
      setSaving(true)
      setError(null)
      await createWorker({
        ...form,
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        work_email: form.work_email.trim(),
        phone: form.phone.trim() || null,
        designation: form.designation.trim(),
        custom_worker_code: form.custom_worker_code.trim() || null,
        attendance_code: form.attendance_code.trim() || null,
      })
      setModalOpen(false)
      loadData()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      {embedded ? (
        <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <p className="muted small" style={{ margin: 0 }}>
            {needsCompletion
              ? 'Employee records created from logins that still need checking or missing details filled in.'
              : 'Employees who have no login. Anyone who signs in is on the With a login tab, with their employee record on their page.'}
          </p>
          {canManage && !needsCompletion && <button type="button" className="btn" onClick={openForm}>+ Add employee</button>}
        </div>
      ) : (
        <div className="page-head">
          <div>
            <h1>Employees</h1>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Everyone who works here, with their role, joining date and status.
            </p>
          </div>
          {canManage && (
            <div className="row-actions">
              <MoreMenu>
                <button type="button" className="more-menu-item" onClick={() => setImportOpen(true)}>
                  Add from users
                </button>
              </MoreMenu>
              <button type="button" className="btn" onClick={openForm}>
                + Add employee
              </button>
            </div>
          )}
        </div>
      )}

      <ErrorBanner error={loadError} onRetry={() => loadData()} />

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search by name, email or employee code"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: 240 }}
        />
        <div className="jd-filters" role="group" aria-label="Filter by status">
          {STATUS_CHIPS.map(([key, text]) => (
            <button key={key || 'all'} type="button" className={`jd-filter-chip${statusFilter === key ? ' active' : ''}`} aria-pressed={statusFilter === key} onClick={() => setStatusFilter(key)}>
              {text}
            </button>
          ))}
        </div>
        {needsCompletion === undefined && (
          <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={onlyToComplete} onChange={(e) => setOnlyToComplete(e.target.checked)} />
            To complete
          </label>
        )}
      </div>

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Employee</th>
              <th>Designation</th>
              <th>Joined</th>
              <th>Status</th>
              <th className="right">Profile</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={6} />
            ) : workers.length === 0 ? (
              <tr><td colSpan={6} className="center-note">{search || statusFilter ? 'No employees match these filters.' : 'No employees yet.'}</td></tr>
            ) : (
              workers.map((w) => (
                <tr key={w.id}>
                  <td className="mono">{w.worker_code || '—'}</td>
                  <td>
                    <div className="emp-person">
                      <span className="rec-avatar" aria-hidden="true">{initialsOf(workerDisplayName(w))}</span>
                      <span>
                        <strong>{workerDisplayName(w)}</strong>
                        <div className="muted small">{w.work_email}</div>
                      </span>
                    </div>
                  </td>
                  <td>{w.designation}{w.extra_post_count > 0 && <span className="muted small"> +{w.extra_post_count} more</span>}</td>
                  <td>{formatDate(w.date_of_joining)}</td>
                  <td>
                    <div className="row-actions wrap" style={{ gap: 4 }}>
                      <StatusBadge status={w.status} label={statusLabel(w.status)} />
                      {w.needs_completion && <StatusBadge status="pending" label="To complete" />}
                      {(() => {
                        const syncBadge = identitySyncBadge(w.identity_sync_status)
                        return syncBadge ? <StatusBadge status={syncBadge.status} label={syncBadge.label} /> : null
                      })()}
                    </div>
                  </td>
                  <td className="right">
                    <Link to={w.user_id ? `/users/${w.user_id}?tab=employee` : `/people/employees/${w.id}`}>Open →</Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pager
        page={stack.length + 1}
        pageSize={pageSize}
        total={null}
        hasMore={Boolean(nextCursor)}
        count={workers.length}
        disabled={loading}
        onPage={(n) => (n > stack.length + 1 ? loadData(nextCursor, [...stack, cursorNow]) : loadData(stack[stack.length - 1], stack.slice(0, -1)))}
        onPageSize={setPageSize}
      />

      {importOpen && (
        <ImportFromUsersModal onClose={() => setImportOpen(false)} onImported={() => loadData()} />
      )}

      {modalOpen && (
        <FormDialog
          wide
          title="Add an employee"
          intro="For people who have no login, including existing staff with a past joining date. Someone who already has a login is made an employee from their user page (or with Make employees)."
          onClose={() => setModalOpen(false)}
          onSubmit={handleCreate}
          submitLabel="Save employee"
          saving={saving}
          error={error}
        >
          <div className="grid-2">
            <Field label="First name" required error={fieldErrors.first_name}>
              <input
                type="text"
                value={form.first_name}
                onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                autoFocus
              />
            </Field>
            <Field label="Last name" error={fieldErrors.last_name}>
              <input
                type="text"
                value={form.last_name}
                onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              />
            </Field>
            <Field label="Work email" required error={fieldErrors.work_email}>
              <input
                type="email"
                value={form.work_email}
                onChange={(e) => setForm({ ...form, work_email: e.target.value })}
              />
            </Field>
            <Field label="Phone" error={fieldErrors.phone}>
              <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field
              label="Designation"
              required
              hint={roleNames.length > 0 ? 'A role from Identity, so the two stay the same.' : 'Roles could not be loaded, so type it as it is in Identity.'}
              error={fieldErrors.designation}
            >
              {roleNames.length > 0 ? (
                <select value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                  <option value="">Choose a role…</option>
                  {roleNames.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              ) : (
                <input
                  type="text"
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                  placeholder="e.g. Sales Manager"
                />
              )}
            </Field>
            <Field label="Employment type" error={fieldErrors.employment_type}>
              <select
                value={form.employment_type}
                onChange={(e) => setForm({ ...form, employment_type: e.target.value })}
              >
                <option value="full_time">Full time</option>
                <option value="part_time">Part time</option>
                <option value="contractor">Contractor</option>
                <option value="freelancer">Freelancer</option>
                <option value="intern">Intern</option>
              </select>
            </Field>
            <Field
              label="Date of joining"
              required
              hint="Past dates are fine for existing staff."
              error={fieldErrors.date_of_joining}
            >
              <input
                type="date"
                value={form.date_of_joining}
                onChange={(e) => setForm({ ...form, date_of_joining: e.target.value })}
              />
            </Field>
            <Field
              label="Employee code"
              hint="Optional. Leave empty and a code is generated."
              error={fieldErrors.custom_worker_code}
            >
              <input
                type="text"
                value={form.custom_worker_code}
                onChange={(e) => setForm({ ...form, custom_worker_code: e.target.value })}
                placeholder="e.g. EMP-2020-0042"
              />
            </Field>
            <Field
              label="Machine code"
              hint="Optional attendance machine ID."
              error={fieldErrors.attendance_code}
            >
              <input
                type="text"
                value={form.attendance_code}
                onChange={(e) => setForm({ ...form, attendance_code: e.target.value })}
                placeholder="e.g. 12"
              />
            </Field>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
