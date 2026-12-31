import { useState } from 'react'
import { Link } from 'react-router-dom'
import { accessApi } from '@/features/access/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import {
  REMOVAL_REASON,
  accountantAssignment,
  accountantAssignments,
  accountantInvite,
  accountantRole,
  sameEmail,
} from '@/features/money/accountantAccess.js'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { usersApi } from '@/features/users/api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'

const EMPTY = { name: '', email: '', onPayroll: false }

function InviteForm({ orgId, roleId, canGive, onDone }) {
  const [form, setForm] = useState(EMPTY)
  // Set when the email already belongs to someone here: they are given access instead of invited.
  const [existing, setExisting] = useState(null)
  const [endsOn, setEndsOn] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const set = (key, value) => {
    setExisting(null)
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function run(action) {
    setSaving(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  function done(message) {
    setForm(EMPTY)
    setExisting(null)
    setEndsOn('')
    onDone(message)
  }

  function invite(e) {
    e.preventDefault()
    run(async () => {
      try {
        const created = await usersApi.invite(orgId, accountantInvite(form, roleId, todayIso()))
        done(`Invitation emailed to ${created.email}.`)
      } catch (err) {
        if (err.code !== 'EMAIL_ALREADY_EXISTS' || !canGive) throw err
        const found = await usersApi.list(orgId, { q: form.email.trim(), limit: 25 })
        const person = sameEmail(found.data, form.email)
        if (!person) throw err
        setExisting(person)
      }
    })
  }

  const give = () =>
    run(async () => {
      await usersApi.assignRole(orgId, accountantAssignment(existing.id, roleId, endsOn))
      done(`${existing.name} now has accountant access.`)
    })

  return (
    <form className="panel form-section" onSubmit={invite}>
      <h2>Invite your accountant</h2>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="acc-name">Full name *</label>
          <input id="acc-name" className={fieldErrors.name ? 'invalid' : ''} value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={255} />
          {fieldErrors.name && <div className="field-error">{fieldErrors.name}</div>}
        </div>
        <div className="field">
          <label htmlFor="acc-email">Email *</label>
          <input id="acc-email" type="email" className={fieldErrors.email ? 'invalid' : ''} value={form.email} onChange={(e) => set('email', e.target.value)} required />
          <div className="hint">They get a link to set a password. It works once, for 72 hours.</div>
          {fieldErrors.email && <div className="field-error">{fieldErrors.email}</div>}
        </div>
      </div>
      <div className="checkbox-field" style={{ marginBottom: 12 }}>
        <label>
          <input type="checkbox" checked={form.onPayroll} onChange={(e) => set('onPayroll', e.target.checked)} />
          They are on our payroll
        </label>
      </div>

      <ErrorBanner error={error} />

      {existing ? (
        <div className="alert info">
          <p style={{ marginTop: 0 }}>{existing.name} already has a login here. Give them accountant access?</p>
          <div className="field">
            <label htmlFor="acc-ends">Access ends on</label>
            <input id="acc-ends" type="date" min={todayIso()} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
            <div className="hint">Leave empty for no end date. People whose role comes from their job need one.</div>
          </div>
          <button type="button" className="btn" onClick={give} disabled={saving}>
            {saving ? 'Saving…' : 'Give access'}
          </button>
        </div>
      ) : (
        <button type="submit" className="btn" disabled={saving}>
          {saving ? 'Sending…' : 'Send invitation'}
        </button>
      )}
    </form>
  )
}

function RemoveDialog({ orgId, roleId, person, onClose, onDone }) {
  const query = useQuery(['role-assignments', orgId, person.id], ({ signal }) => usersApi.roleAssignments(orgId, person.id, { signal }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const { removable, fromJob } = accountantAssignments(query.data, roleId)

  async function remove() {
    setSaving(true)
    setError(null)
    try {
      for (const assignment of removable) await usersApi.revokeRole(orgId, assignment.id, REMOVAL_REASON)
      invalidate(['role-assignments', orgId, person.id])
      onDone(`Accountant access removed from ${person.name}.`)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="Remove accountant access" onClose={onClose}>
      {query.loading ? (
        <PanelSkeleton />
      ) : (
        <>
          <ErrorBanner error={query.error || error} />
          <p>
            {person.name} loses what the Accountant role gave them. Access given to them directly stays; check it on{' '}
            <Link to={`/users/${person.id}`}>their page</Link>.
          </p>
          {fromJob.length > 0 && (
            <p className="muted small">Their job also gives them this role. Change that with a role change in People.</p>
          )}
          <div className="row-actions">
            <button type="button" className="btn secondary" onClick={onClose}>Keep access</button>
            <button type="button" className="btn danger" onClick={remove} disabled={saving || removable.length === 0}>
              {saving ? 'Removing…' : 'Remove access'}
            </button>
          </div>
        </>
      )}
    </Dialog>
  )
}

export default function AccountantAccess() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const canInvite = hasAccess(me, ACCESS.inviteUsers) && hasAccess(me, ACCESS.manageUserAccess)
  const canGive = hasAccess(me, ACCESS.assignRoles)
  const canRemove = hasAccess(me, ACCESS.revokeRoles)
  const [removing, setRemoving] = useState(null)
  const [notice, setNotice] = useState(null)

  const roles = useQuery(['roles', orgId], ({ signal }) => accessApi.roles(orgId, { signal }), { enabled: Boolean(orgId) })
  const people = useQuery(
    ['users', orgId, 'accountants'],
    ({ signal }) => usersApi.list(orgId, { role_code: 'accountant', limit: 100 }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const role = accountantRole(roles.data)

  function done(message) {
    setRemoving(null)
    setNotice(message)
    invalidate(['users', orgId])
    people.reload()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Accountant access</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Who can do your books: the ledger, bank, bills, invoices and tax. No HR, and no payment gateway keys.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
        </div>
      </div>

      {notice && <div className="alert success" role="status">{notice}</div>}
      <ErrorBanner error={roles.error} onRetry={roles.reload} />
      <ErrorBanner error={people.error} onRetry={people.reload} />

      {roles.data && !role && (
        <div className="alert info">
          This company has no Accountant role any more. Create one with the code “accountant” under <Link to="/roles">Roles</Link>.
        </div>
      )}
      {role && canInvite && <InviteForm key={orgId} orgId={orgId} roleId={role.id} canGive={canGive} onDone={done} />}

      <h2 style={{ fontSize: 17 }}>Who has access</h2>
      {people.loading ? (
        <PanelSkeleton />
      ) : !people.data?.data.length ? (
        <p className="muted">Nobody has the Accountant role yet.</p>
      ) : (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Login</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {people.data.data.map((person) => (
                <tr key={person.id}>
                  <td><Link to={`/users/${person.id}`}>{person.name}</Link></td>
                  <td>{person.email}</td>
                  <td><StatusBadge status={person.status} /></td>
                  <td>
                    {role && canRemove && person.id !== me?.id && (
                      <button type="button" className="btn secondary small-btn" onClick={() => setRemoving(person)}>
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {removing && role && (
        <RemoveDialog orgId={orgId} roleId={role.id} person={removing} onClose={() => setRemoving(null)} onDone={done} />
      )}
    </div>
  )
}
