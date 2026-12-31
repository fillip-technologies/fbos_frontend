import { lazy, Suspense, useMemo, useState } from 'react'
import { PersonInsights } from '@/features/insights/panels.jsx'
import { canSeeReport } from '@/features/delivery/components/PersonReport.jsx'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { usersApi } from '@/features/users/api.js'
import { getWorkerByUser } from '@/features/people/api.js'
import MakeEmployeeDialog, { canBecomeEmployee } from '@/features/people/components/MakeEmployeeDialog.jsx'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { friendlyMessage, getFieldErrors } from '@/shared/api/errors.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess, isClientAdmin } from '@/features/auth/access.js'
import UserSessions from '@/features/sessions/components/UserSessions.jsx'
import AccessEditor, { loadAccess } from '@/features/access/components/AccessEditor.jsx'
import UnitSelect from '@/features/access/components/UnitSelect.jsx'
import useAccessCatalog from '@/features/access/useAccessCatalog.js'
import {
  actionLabel,
  entityLabel,
  parseCode,
  scopeLabel,
  serviceLabel,
  toRequestAccess,
  withExtraAccessEnd,
} from '@/features/access/permissions.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import '@/features/users/users.css'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { DetailSkeleton, PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime, USER_TYPE_LABELS } from '@/features/users/utils.js'

// The performance report and the employee record, loaded only when their tab is opened.
const PersonReport = lazy(() => import('@/features/delivery/components/PersonReport.jsx'))
const EmployeeDetail = lazy(() => import('@/features/people/pages/EmployeeDetail.jsx'))

function Detail({ label, children }) {
  return (
    <div className="detail">
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

export default function UserDetail() {
  const { id } = useParams()
  const location = useLocation()
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const { catalog, roles, units } = useAccessCatalog(orgId)

  const enabled = Boolean(orgId)
  const userQuery = useQuery(['user', orgId, id], ({ signal }) => usersApi.get(orgId, id, { signal }), { enabled })
  // The rest is optional: without the permission to read it the page still shows the person
  // (and doesn't ask, so the console has no expected 403s).
  const accessQuery = useQuery(['user-permissions', orgId, id], ({ signal }) =>
    usersApi.permissions(orgId, id, { signal }).catch(() => null), { enabled: enabled && hasAccess(me, ACCESS.viewUserAccess) }
  )
  const presetsQuery = useQuery(['user-roles', orgId, id], ({ signal }) => usersApi.roleAssignments(orgId, id, { signal }).catch(() => null), {
    enabled: enabled && hasAccess(me, ACCESS.viewRolePresets),
  })
  const activesQuery = useLookup(
    ['users', orgId, { status: 'active', limit: 100 }],
    ({ signal }) => usersApi.list(orgId, { limit: 100, status: 'active' }, { signal }).catch(() => ({ data: null })),
    { enabled }
  )
  // The employee record People keeps for this login, when there is one and the viewer may read it. Its
  // department, manager, name, phone and employee code are managed there, so they are not edited here.
  const employeeQuery = useQuery(['worker-by-user', orgId, id], ({ signal }) =>
    getWorkerByUser(id, { signal }).catch(() => null), { enabled: enabled && hasAccess(me, ACCESS.people) }
  )
  const employee = employeeQuery.data?.data?.[0] ?? null
  const user = userQuery.data
  const access = accessQuery.data ?? null // GET /users/{id}/permissions
  const presets = presetsQuery.data ?? []
  // Without the user's presets loaded, saving access must leave their presets alone.
  const presetsKnown = Array.isArray(presetsQuery.data)
  const managers = useMemo(() => (activesQuery.data?.data ?? []).filter((m) => m.id !== id), [activesQuery.data, id])
  const loading = userQuery.loading
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(location.state?.notice || '')
  const [mode, setMode] = useState(null) // 'edit' | 'deactivate' | 'access'
  const [makingEmployee, setMakingEmployee] = useState(false)
  // One page for the person: their account (profile, access, sign-ins) and, with People, their employee record.
  const [searchParams, setSearchParams] = useSearchParams()
  const canSeeEmployee = hasAccess(me, ACCESS.people)
  const asked = searchParams.get('tab')
  const canSeePerformance = hasAccess(me, ACCESS.tasks) && canSeeReport(me, id)
  // Their work comes first; a page reached with a message about the account stays on the account.
  const first = canSeePerformance && !notice ? 'performance' : 'account'
  const tab = canSeeEmployee && asked === 'employee' ? 'employee'
    : asked === 'insights' || asked === 'account' ? asked
      : first
  const openTab = (next) => setSearchParams({ tab: next }, { replace: true })
  // Roles of someone People manages change with a role change: open it on the Employee tab.
  const openRoleChange = () => setSearchParams({ tab: 'employee', change: 'role' }, { replace: true })

  // After a change: refetch this person and mark every user list stale.
  const load = () => {
    setError(null)
    userQuery.reload()
    accessQuery.reload()
    presetsQuery.reload()
    if (canSeeEmployee) employeeQuery.reload()
    invalidate(['users', orgId])
    invalidate(['workers-by-users', orgId])
  }

  const unitsById = useMemo(() => Object.fromEntries(units.map((u) => [u.id, u])), [units])
  const describe = useMemo(() => Object.fromEntries(catalog.map((p) => [p.code, p.description])), [catalog])

  async function resend() {
    setError(null)
    try {
      const inv = await usersApi.resendInvitation(orgId, id)
      setNotice(`A new invitation was emailed to ${inv.email}. It is valid until ${formatDateTime(inv.expires_at)}; the previous link no longer works.`)
      load()
    } catch (err) {
      setError(err)
    }
  }

  const done = (message) => {
    setMode(null)
    setNotice(message)
    load()
  }

  async function resetMfa() {
    if (!window.confirm(
      `Turn off two-factor sign-in for ${user.name}? Their recovery codes stop working and they are signed out everywhere. ` +
      'They sign in with their password and turn it on again.',
    )) return
    setError(null)
    try {
      await usersApi.resetMfa(orgId, id)
      setNotice(`Two-factor sign-in is off for ${user.name}, and they were signed out everywhere. They were told by email.`)
      load()
    } catch (err) {
      setError(err)
    }
  }

  if (loading) return <DetailSkeleton />
  if (!user)
    return (
      <div>
        <ErrorBanner error={userQuery.error} onRetry={userQuery.reload} />
        <Link className="btn secondary" to="/users">← Back to users</Link>
      </div>
    )

  const isSelf = me?.id === user.id
  const isDeactivated = user.status === 'deactivated'
  const isTenantAdmin = user.user_type === 'client_admin'
  // Their roles come from their posts in People; access given here is extra access with an end date.
  const managedByPeople = Boolean(user.managed_by_people) && !isTenantAdmin
  const jobPresets = presets.filter((a) => a.source === 'people')
  const extraPresets = presets.filter((a) => a.source !== 'people')
  const jobRoleCodes = new Set(jobPresets.map((a) => a.role.code))
  const allowed = {
    resend: hasAccess(me, ACCESS.inviteUsers),
    edit: hasAccess(me, ACCESS.updateUsers),
    deactivate: hasAccess(me, ACCESS.deactivateUsers),
    editAccess: hasAccess(me, ACCESS.manageUserAccess),
    viewSessions: hasAccess(me, ACCESS.viewUserSessions),
    // Only a client admin can sign out a client admin (the backend enforces the same).
    signOutSessions: hasAccess(me, ACCESS.revokeUserSessions) && (!isTenantAdmin || isClientAdmin(me)),
    // Not your own (a stolen session must not remove the second factor); a client admin's only by a client admin.
    resetMfa: hasAccess(me, ACCESS.updateUsers) && !isSelf && (!isTenantAdmin || isClientAdmin(me)),
    securityLog: hasAccess(me, ACCESS.auditLog),
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {user.name} <StatusBadge status={user.status} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {USER_TYPE_LABELS[user.user_type] || user.user_type} · {user.email}
          </p>
        </div>
        <Link className="btn secondary" to="/users">← Back</Link>
      </div>

      {notice && <div className="alert success">{notice}</div>}

      {(
        <div className="tab-bar" role="tablist">
          {[...(canSeePerformance ? [['performance', 'Performance']] : []), ['account', 'Account'], ...(canSeeEmployee ? [['employee', employee ? 'Employee' : 'Employee record']] : []), ['insights', 'Insights']].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => openTab(key)}>
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'performance' && (
        <Suspense fallback={<PanelSkeleton panels={2} />}>
          <PersonReport key={user.id} userId={user.id} unitId={user.home_unit?.id ?? null} />
        </Suspense>
      )}

      {tab === 'insights' && <PersonInsights userId={user.id} />}

      {tab === 'employee' && (
        <EmployeeTab
          user={user}
          employee={employee}
          loading={employeeQuery.loading}
          canMake={hasAccess(me, ACCESS.manageEmployees)}
          onMake={() => setMakingEmployee(true)}
          openRoleChange={searchParams.get('change') === 'role'}
          onRoleChangeOpened={() => openTab('employee')}
          openEdit={searchParams.get('edit') === '1'}
          onEditOpened={() => openTab('employee')}
          onSaved={load}
        />
      )}
      {makingEmployee && (
        <MakeEmployeeDialog
          user={user}
          onClose={() => setMakingEmployee(false)}
          onDone={() => {
            setMakingEmployee(false)
            employeeQuery.reload()
            invalidate(['workers-by-users', orgId])
            openTab('employee')
            setNotice(`${user.name} is now an employee. People keeps their name, phone, team and manager from here on.`)
          }}
        />
      )}

      {tab === 'account' && (<>
      {mode === null && <ErrorBanner error={error || userQuery.error} onRetry={error ? undefined : userQuery.reload} />}

      {user.status === 'invited' && (
        <div className="alert info invite-banner">
          <span>
            Waiting for {user.name} to activate their account.{' '}
            {user.invitation_expires_at && new Date(user.invitation_expires_at) < new Date()
              ? 'The invitation link has expired.'
              : `The link expires ${formatDateTime(user.invitation_expires_at)}.`}
          </span>
          {allowed.resend && <button className="btn secondary" onClick={resend}>Resend invitation</button>}
        </div>
      )}

      {/* ---------------- Profile ---------------- */}
      <div className="panel form-section">
        <div className="section-head">
          <h2>Profile</h2>
          {!isDeactivated && mode !== 'edit' && (
            <div className="row-actions">
              {allowed.edit && !managedByPeople && !employee && <button className="btn secondary" onClick={() => setMode('edit')}>Edit profile</button>}
              {allowed.edit && employee && (
                <button className="btn secondary" onClick={() => setSearchParams({ tab: 'employee', edit: '1' }, { replace: true })}>
                  Edit in the Employee tab
                </button>
              )}
              {allowed.edit && !employee && managedByPeople && (
                <span className="muted small">Change this on the employee’s record.</span>
              )}
              {!isSelf && allowed.deactivate && (
                <button className="btn danger-outline" onClick={() => setMode('deactivate')}>Deactivate</button>
              )}
            </div>
          )}
        </div>
        {mode === 'edit' ? (
          <ProfileForm orgId={orgId} user={user} units={units} managers={managers} onCancel={() => setMode(null)} onSaved={() => done('Profile saved.')} />
        ) : (
          <div className="details-grid">
            <Detail label="Email">{user.email}</Detail>
            <Detail label="Phone">{user.phone}</Detail>
            <Detail label="Employee code">{user.employee_code && <span className="mono">{user.employee_code}</span>}</Detail>
            <Detail label="User type">{USER_TYPE_LABELS[user.user_type] || user.user_type}</Detail>
            {user.date_of_joining && <Detail label="Date of joining">{formatDate(user.date_of_joining)}</Detail>}
            <Detail label="Works in">{user.home_unit && `${user.home_unit.name} (${user.home_unit.unit_type})`}</Detail>
            <Detail label="Also in teams">
              {user.teams?.length > 0 &&
                user.teams.map((team, i) => (
                  <span key={team.id}>
                    {i > 0 && ', '}
                    <Link to={`/org-units/${team.id}`}>{team.name}</Link>
                  </span>
                ))}
            </Detail>
            <Detail label="Reports to">{user.manager && <Link to={`/users/${user.manager.id}`}>{user.manager.name}</Link>}</Detail>
            <Detail label="Two-factor sign-in">
              {user.mfa_enabled ? 'Enabled' : 'Not set up'}
              {user.mfa_enabled && allowed.resetMfa && !isDeactivated && (
                <>
                  {' · '}
                  <button type="button" className="link-btn danger" onClick={resetMfa}>Turn off</button>
                </>
              )}
            </Detail>
            <Detail label="Last sign-in">{user.last_login_at && formatDateTime(user.last_login_at)}</Detail>
            <Detail label="Added">{formatDateTime(user.created_at)}</Detail>
          </div>
        )}
        {mode === 'deactivate' && (
          <DeactivateForm orgId={orgId} user={user} candidates={managers} onCancel={() => setMode(null)} onDone={() => done(`${user.name} was deactivated and signed out everywhere.`)} />
        )}
      </div>

      {employee && (
        <div className="panel form-section">
          <div className="section-head">
            <h2>Employee record</h2>
            <button type="button" className="link-btn" onClick={() => openTab('employee')}>Open the Employee tab →</button>
          </div>
          <div className="details-grid">
            <Detail label="Designation">{employee.designation}{employee.extra_post_count > 0 && <span className="muted small"> +{employee.extra_post_count} more</span>}</Detail>
            <Detail label="Status"><StatusBadge status={employee.status} label={employee.status.replace(/_/g, ' ')} /></Detail>
            <Detail label="Employee code">{employee.worker_code && <span className="mono">{employee.worker_code}</span>}</Detail>
          </div>
          <p className="muted small" style={{ margin: '10px 0 0' }}>
            Kept by People: name, phone, employee code, where they work and who they report to. Change them in the Employee tab and they follow here.
            Their roles come from their posts and change with a role change, which is approved. Access given by hand below is extra access with an end date.
          </p>
        </div>
      )}

      {/* ---------------- Access ---------------- */}
      <div className="panel form-section">
        <div className="section-head">
          <div>
            <h2>Access</h2>
            <p className="muted small" style={{ margin: '2px 0 0' }}>
              {managedByPeople
                ? 'Their roles come from their job: change them with a role change, which is approved. Extra access given here must end.'
                : 'What this user can do. Every action is checked against these permissions on the server.'}
            </p>
          </div>
          <div className="row-actions">
            {managedByPeople && employee && hasAccess(me, ACCESS.manageEmployees) && !isDeactivated && (
              <button className="btn secondary" onClick={openRoleChange}>Change role</button>
            )}
            {allowed.editAccess && !isTenantAdmin && !isDeactivated && !isSelf && mode !== 'access' && access && (
              <button className="btn secondary" onClick={() => setMode('access')}>{managedByPeople ? 'Add extra access' : 'Edit access'}</button>
            )}
          </div>
        </div>

        {isTenantAdmin ? (
          <div className="alert info">Client administrators have full access to every company of your account. Their access can't be narrowed.</div>
        ) : !access ? (
          <p className="muted">You don't have permission to view this user's access.</p>
        ) : mode === 'access' ? (
          <AccessForm
            orgId={orgId}
            user={user}
            grants={access.permissions}
            assignments={presets}
            presetsKnown={presetsKnown}
            catalog={catalog}
            roles={roles}
            units={units}
            managedByPeople={managedByPeople}
            onCancel={() => setMode(null)}
            onSaved={() => done('Access updated. It applies to their very next request.')}
          />
        ) : (
          <>
            {managedByPeople ? (
              <>
                <PresetChips label="From their job" presets={jobPresets} empty="Their posts give no roles." />
                <PresetChips label="Extra access, not from their job" presets={extraPresets} empty="None." showEnd />
              </>
            ) : (
              presets.length > 0 && <PresetChips label="Role presets applied" presets={presets} />
            )}
            <GrantsTable
              grants={access.permissions}
              unitsById={unitsById}
              describe={describe}
              jobRoleCodes={managedByPeople ? jobRoleCodes : null}
            />
          </>
        )}
      </div>

      {/* ---------------- Sessions ---------------- */}
      {allowed.viewSessions && isSelf && (
        <div className="panel form-section">
          <h2>Sessions</h2>
          <p className="muted" style={{ marginBottom: 0 }}>
            Your own sessions are on <Link to="/profile">your profile</Link>.
          </p>
        </div>
      )}
      {allowed.viewSessions && !isSelf && (
        <UserSessions
          orgId={orgId}
          user={user}
          canSignOut={allowed.signOutSessions}
          logLink={allowed.securityLog ? `/audit-log?user=${user.id}` : null}
        />
      )}
      </>)}
    </div>
  )
}

function EmployeeTab({
  user,
  employee,
  loading,
  canMake,
  onMake,
  openRoleChange,
  onRoleChangeOpened,
  openEdit,
  onEditOpened,
  onSaved,
}) {
  if (loading) return <PanelSkeleton lines={4} />
  if (employee) {
    return (
      <Suspense fallback={<PanelSkeleton lines={4} />}>
        <EmployeeDetail
          workerId={employee.id}
          embedded
          openRoleChange={openRoleChange}
          onRoleChangeOpened={onRoleChangeOpened}
          openEdit={openEdit}
          onEditOpened={onEditOpened}
          onSaved={onSaved}
          loginDeactivated={user.status === 'deactivated'}
        />
      </Suspense>
    )
  }
  const eligible = canBecomeEmployee(user)
  return (
    <div className="panel form-section">
      <h2>Not an employee yet</h2>
      <p className="muted">
        {eligible
          ? `${user.name} has a login but no employee record. Make them an employee to keep their job, posts, documents, bank details, leave, pay and exit here, on this page.`
          : 'Only an active user of type Employee can have an employee record. Contractors, client users and people who have not activated their account cannot.'}
      </p>
      {eligible && canMake && <button type="button" className="btn" onClick={onMake}>Make employee</button>}
      {eligible && !canMake && <p className="muted small">Making someone an employee needs permission to manage employees.</p>}
    </div>
  )
}

// Role presets as chips; `showEnd` marks extra access with its end date (or the lack of one).
function PresetChips({ label, presets, empty, showEnd = false }) {
  if (presets.length === 0 && !empty) return null
  return (
    <div style={{ marginBottom: 14 }}>
      <div className="detail-label">{label}</div>
      {presets.length === 0 ? (
        <span className="muted small">{empty}</span>
      ) : (
        <div className="chips">
          {presets.map((a) => (
            <span key={a.id} className="chip" title={a.granted_by ? `Applied by ${a.granted_by.name}` : undefined}>
              {a.role.name} · {a.scope_unit ? `${a.scope_unit.name} and below` : 'whole company'}
              {a.self_only ? ' · own records' : ''}
              {showEnd && (a.valid_to ? ` · until ${formatDateTime(a.valid_to)}` : ' · no end date')}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// Permissions as an accordion: one folded section per area (Assets, People, Revenue…), opened to show
// that area's rows. `jobRoleCodes` (someone People manages): which roles come from their job, so each
// row says job or extra, and a section says how many extra rows it holds.
function GrantsTable({ grants, unitsById, describe, jobRoleCodes = null }) {
  const [open, setOpen] = useState(() => new Set())
  if (grants.length === 0) {
    return <p className="muted">No permissions yet. This user can sign in but can't open anything.</p>
  }
  const sorted = [...grants].sort((a, b) => a.code.localeCompare(b.code))
  const areas = []
  for (const g of sorted) {
    const { service } = parseCode(g.code)
    const last = areas[areas.length - 1]
    if (last && last.service === service) last.rows.push(g)
    else areas.push({ service, rows: [g] })
  }
  const allOpen = open.size === areas.length
  const toggle = (service) => setOpen((prev) => {
    const next = new Set(prev)
    if (next.has(service)) next.delete(service)
    else next.add(service)
    return next
  })
  const isExtra = (g) => Boolean(jobRoleCodes) && !jobRoleCodes.has(g.source_role)

  return (
    <div className="grant-accordion">
      <div className="grant-accordion-bar">
        <span className="muted small">{grants.length} permissions in {areas.length} areas</span>
        <button type="button" className="link-btn" onClick={() => setOpen(allOpen ? new Set() : new Set(areas.map((a) => a.service)))}>
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>
      {areas.map(({ service, rows }) => {
        const isOpen = open.has(service)
        const extra = rows.filter(isExtra).length
        let lastEntity = null
        return (
          <section key={service} className={`grant-group${isOpen ? ' open' : ''}`}>
            <button type="button" className="grant-group-head" aria-expanded={isOpen} onClick={() => toggle(service)}>
              <span className="grant-group-name">{serviceLabel(service)}</span>
              {extra > 0 && <span className="grant-extra">{extra} extra</span>}
              <span className="grant-count">{rows.length}</span>
              <span className={`caret${isOpen ? '' : ' is-closed'}`} aria-hidden="true" />
            </button>
            {isOpen && (
              <table className="compact">
                <thead>
                  <tr>
                    <th>Permission</th>
                    <th>Scope</th>
                    <th>Source</th>
                    <th>Granted</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.flatMap((g) => {
                    const { entity } = parseCode(g.code)
                    const out = []
                    if (entity !== lastEntity) {
                      lastEntity = entity
                      out.push(
                        <tr key={`h-${entity}-${g.id}`} className="group-row">
                          <td colSpan={4}>{entityLabel(entity, service)}</td>
                        </tr>
                      )
                    }
                    out.push(
                      <tr key={g.id}>
                        <td>
                          <div>{actionLabel(g.code)} <span className="muted small">— {describe[g.code] || ''}</span></div>
                          <div className="mono muted">{g.code}</div>
                        </td>
                        <td>
                          {scopeLabel(g.scope_unit?.id, { ...unitsById, ...(g.scope_unit ? { [g.scope_unit.id]: g.scope_unit } : {}) }, g.self_only)}
                          {g.valid_to && <div className="muted small">until {formatDateTime(g.valid_to)}</div>}
                        </td>
                        <td>
                          {g.source_role ? <span className="chip subtle">{g.source_role} role</span> : 'Direct'}
                          {jobRoleCodes && (
                            isExtra(g)
                              ? <div className="small">Extra access{!g.valid_to && <span className="muted"> · no end date</span>}</div>
                              : <div className="muted small">From their job</div>
                          )}
                        </td>
                        <td className="muted small">
                          {formatDateTime(g.granted_at)}
                          {g.granted_by && <div>by {g.granted_by.name}</div>}
                        </td>
                      </tr>
                    )
                    return out
                  })}
                </tbody>
              </table>
            )}
          </section>
        )
      })}
    </div>
  )
}

function ProfileForm({ orgId, user, units, managers, onCancel, onSaved }) {
  useHoldLive()
  const [form, setForm] = useState({
    name: user.name,
    phone: user.phone || '',
    employee_code: user.employee_code || '',
    home_unit_id: user.home_unit?.id || null,
    manager_user_id: user.manager?.id || '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function submit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    // Send only what changed; null clears phone / employee_code / place / manager.
    const body = {}
    if (form.name.trim() !== user.name) body.name = form.name.trim()
    if ((form.phone.trim() || null) !== (user.phone || null)) body.phone = form.phone.trim() || null
    if ((form.employee_code.trim() || null) !== (user.employee_code || null)) body.employee_code = form.employee_code.trim() || null
    if ((form.home_unit_id || null) !== (user.home_unit?.id || null)) body.home_unit_id = form.home_unit_id || null
    if ((form.manager_user_id || null) !== (user.manager?.id || null)) body.manager_user_id = form.manager_user_id || null
    try {
      if (Object.keys(body).length) await usersApi.update(orgId, user.id, user.version, body)
      onSaved()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <div className="grid-2">
        <div className="field">
          <label htmlFor="e-name">Full name</label>
          <input id="e-name" value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={255} />
          {fieldErrors.name && <div className="field-error">{fieldErrors.name}</div>}
        </div>
        <div className="field">
          <label htmlFor="e-phone">Phone</label>
          <input id="e-phone" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+91 98350 12345" />
          {fieldErrors.phone && <div className="field-error">{fieldErrors.phone}</div>}
        </div>
        <div className="field">
          <label htmlFor="e-code">Employee code</label>
          <input id="e-code" value={form.employee_code} onChange={(e) => set('employee_code', e.target.value)} placeholder="FT-0142" />
          {fieldErrors.employee_code && <div className="field-error">{fieldErrors.employee_code}</div>}
        </div>
        <div className="field">
          <label htmlFor="e-unit">Works in</label>
          <UnitSelect id="e-unit" units={units} value={form.home_unit_id} emptyLabel="— Not placed yet —" onChange={(id) => set('home_unit_id', id)} />
          <div className="hint">
            Moving someone needs access where they move to as well; leaving them unplaced needs access across the whole company.
          </div>
          {fieldErrors.home_unit_id && <div className="field-error">{fieldErrors.home_unit_id}</div>}
        </div>
        <div className="field">
          <label htmlFor="e-manager">Reports to</label>
          <SearchableSelect id="e-manager" searchPlaceholder="Search managers…" value={form.manager_user_id} onChange={(e) => set('manager_user_id', e.target.value)}>
            <option value="">— No manager —</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>{m.name} ({m.email})</option>
            ))}
          </SearchableSelect>
          {fieldErrors.manager_user_id && <div className="field-error">{fieldErrors.manager_user_id}</div>}
        </div>
      </div>
      <div className="row-actions">
        <button className="btn" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
        <button className="btn secondary" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

function DeactivateForm({ orgId, user, candidates, onCancel, onDone }) {
  const [reason, setReason] = useState('')
  const [reassignTo, setReassignTo] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await usersApi.deactivate(orgId, user.id, user.version, {
        reason: reason.trim(),
        reassign_to_user_id: reassignTo || null,
      })
      onDone()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="danger-zone" onSubmit={submit}>
      <h3>Deactivate {user.name}?</h3>
      <p className="muted small">
        They are signed out everywhere and can no longer sign in. {user.status === 'invited' && 'Their invitation link stops working. '}
        Their history is kept.
      </p>
      {error && <div className="alert error">{friendlyMessage(error)}</div>}
      <div className="grid-2">
        <div className="field">
          <label htmlFor="d-reason">Reason *</label>
          <input id="d-reason" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={500} placeholder="Left the company on 30 Sep" />
        </div>
        <div className="field">
          <label htmlFor="d-reassign">Hand their open work to</label>
          <SearchableSelect id="d-reassign" searchPlaceholder="Search people…" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
            <option value="">— Back to unassigned —</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.email})</option>
            ))}
          </SearchableSelect>
        </div>
      </div>
      <div className="row-actions">
        <button className="btn danger" type="submit" disabled={saving || !reason.trim()}>
          {saving ? 'Deactivating…' : 'Deactivate user'}
        </button>
        <button className="btn secondary" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

// Identity's limit (EXTRA_ACCESS_MAX_DAYS, 90): the last day offered stays inside it.
const EXTRA_ACCESS_DAYS = { default: 30, max: 89 }
const dayFromToday = (days) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

function AccessForm({ orgId, user, grants, assignments, presetsKnown, catalog, roles, units, managedByPeople = false, onCancel, onSaved }) {
  const [initial] = useState(() => loadAccess(grants, presetsKnown ? assignments : [], roles))
  const [value, setValue] = useState(initial.value)
  const [reason, setReason] = useState('')
  const [endsOn, setEndsOn] = useState(() => dayFromToday(EXTRA_ACCESS_DAYS.default))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const rolesById = useMemo(() => Object.fromEntries(roles.map((r) => [r.id, r])), [roles])

  async function submit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const body = toRequestAccess(value, { includePresets: presetsKnown })
      await usersApi.replacePermissions(orgId, user.id, {
        ...(managedByPeople ? withExtraAccessEnd(body, grants, presetsKnown ? assignments : [], endsOn) : body),
        reason: reason.trim(),
      })
      onSaved()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit}>
      {error && <ErrorBanner error={error} />}
      {managedByPeople && (
        <div className="alert info">
          {user.name}&apos;s roles come from their job in People. Change those with a role change; what you add here is
          extra access, for a while: it ends on the date below. Their job access is not shown as editable and stays as it is.
        </div>
      )}
      {initial.changes.length > 0 && (
        <div className="alert info">
          {initial.changes.map(({ preset, codes }) => (
            <div key={preset.key}>
              {rolesById[preset.role_id]?.name || 'A role'} gained {codes.length} permission{codes.length === 1 ? '' : 's'} since it
              was applied; saving gives them to {user.name}: <span className="mono">{codes.join(', ')}</span>
            </div>
          ))}
        </div>
      )}
      <AccessEditor
        catalog={catalog}
        roles={roles}
        units={units}
        value={value}
        onChange={setValue}
        fieldErrors={getFieldErrors(error)}
        presetsEditable={presetsKnown}
      />
      {managedByPeople && (
        <div className="field" style={{ maxWidth: 260 }}>
          <label htmlFor="a-ends">Extra access ends on *</label>
          <input
            id="a-ends"
            type="date"
            value={endsOn}
            min={dayFromToday(1)}
            max={dayFromToday(EXTRA_ACCESS_DAYS.max)}
            onChange={(e) => setEndsOn(e.target.value)}
            required
          />
          <div className="hint">Applies to what you add or change now; within 90 days.</div>
        </div>
      )}
      <div className="field" style={{ maxWidth: 520 }}>
        <label htmlFor="a-reason">Reason for the change *</label>
        <input id="a-reason" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={500} placeholder="Promoted to team lead" />
        <div className="hint">Recorded in the audit trail.</div>
      </div>
      <div className="row-actions">
        <button className="btn" type="submit" disabled={saving || !reason.trim() || (managedByPeople && !endsOn)}>
          {saving ? 'Saving…' : managedByPeople ? 'Save extra access' : 'Save access'}
        </button>
        <button className="btn secondary" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
