import { useState } from 'react'
import { Link } from 'react-router-dom'
import { projectsApi } from '@/features/delivery/api.js'
import HandOver from '@/features/delivery/components/HandOver.jsx'
import ProjectCategoryCards from '@/features/delivery/components/ProjectCategoryCards.jsx'
import {
  PROJECT_NEXT_STATUSES,
  PROJECT_PRIORITY_LABELS,
  PROJECT_STATUS_LABELS,
  SUBJECT_TYPES,
  TASK_STATUS_LABELS,
} from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import CustomFieldsSection from '@/features/custom-fields/components/CustomFieldsSection.jsx'
import useFormFields from '@/features/custom-fields/useFormFields.js'
import { changedFields, formatMoney } from '@/features/customers/utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { changedAttributes, checkFields, toFormValues } from '@/shared/utils/customFields.js'
import { formatDate } from '@/shared/utils/format.js'
import { useRecordForm } from '@/shared/utils/useRecordForm.js'

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

// The editable part of a project, as the edit form holds it.
const toForm = (p) => ({
  name: p.name,
  objective: p.objective || '',
  manager_user_id: p.manager.id,
  priority: p.priority,
  planned_end: p.planned_end || '',
  partner_organization_id: p.partner_organization_id || '',
})

// The account's other companies, one of which may do a project's work as an associate.
function usePartnerOptions(orgId) {
  const { orgs } = useActiveOrg()
  return (orgs || []).filter((o) => o.id !== orgId && o.status !== 'deleted')
}

// A project's custom fields: those kept for its vertical, else its team's verticals, as its
// values (kind, priority) show them.
function useProjectFields(orgId, project, priority = project.priority) {
  return useFormFields(orgId, 'work.work_unit', {
    verticalId: project.vertical?.id,
    unitId: project.owning_unit?.id,
    values: { work_unit_type_code: project.type?.code, priority, vertical_id: project.vertical?.id },
  })
}

export default function ProjectOverview({ orgId, project, setProject, names }) {
  const { user: me } = useAuth()
  const canManage = hasAccess(me, ACCESS.manageProjects)
  const { data: summary, loading: summaryLoading } = useQuery(
    ['project', orgId, project.id, 'summary'],
    ({ signal }) => projectsApi.summary(orgId, project.id, { signal }),
    { enabled: Boolean(orgId) }
  )

  return (
    <>
      <div className="panel">
        <div className="details-grid">
          <Detail label="Kind">{project.type.name}</Detail>
          <Detail label="Template">{project.template?.name}</Detail>
          <Detail label="Customer">
            {project.client && <Link to={`/customers/${project.client.id}`}>{names.customerName(project.client)}</Link>}
          </Detail>
          <Detail label="Contract">{project.contract && <Link to={`/contracts/${project.contract.id}`}>Open contract</Link>}</Detail>
          <Detail label="Manager">{names.personName(project.manager)}</Detail>
          {project.partner_organization_id && <PartnerDetail orgId={orgId} partnerId={project.partner_organization_id} />}
          <Detail label="Delivering team">{names.unitName(project.owning_unit)}</Detail>
          <Detail label="Vertical">{project.vertical && names.verticalName(project.vertical)}</Detail>
          <Detail label="Priority">{PROJECT_PRIORITY_LABELS[project.priority]}</Detail>
          <Detail label="Planned">
            {project.ongoing && !project.planned_end
              ? `From ${formatDate(project.planned_start)}, ongoing (month by month)`
              : `${formatDate(project.planned_start)} → ${formatDate(project.planned_end)}`}
          </Detail>
          <Detail label="Actual">
            {project.actual_start && `${formatDate(project.actual_start)} → ${project.actual_end ? formatDate(project.actual_end) : 'ongoing'}`}
          </Detail>
          <Detail label="Billable">{project.billable ? 'Yes' : 'No'}</Detail>
          <Detail label="Approved budget">{project.budget?.approved && formatMoney(project.budget.approved)}</Detail>
          <Detail label="Progress">{`${Math.round(project.progress_pct)}%`}</Detail>
        </div>
        {project.objective && <p style={{ marginBottom: 0 }}>{project.objective}</p>}
      </div>

      <ProjectCategoryCards
        orgId={orgId}
        project={project}
        setProject={setProject}
        names={names}
        canManage={canManage}
      />

      {summaryLoading ? <PanelSkeleton /> : summary && <ProjectCounts summary={summary} />}
      <HandOver
        orgId={orgId}
        subject={{ type: SUBJECT_TYPES.project, id: project.id }}
        fromUnit={project.owning_unit}
        names={names}
        finished={['closed', 'cancelled'].includes(project.status)}
      />
      {/* Changing the project is now and then: folded so the overview reads as the project, not as two forms. */}
      {canManage && (
        <details className="td-more" style={{ marginTop: 12 }}>
          <summary>Change this project: status, name, manager, due date</summary>
          <StatusChange orgId={orgId} project={project} setProject={setProject} />
          <EditProject orgId={orgId} project={project} setProject={setProject} names={names} />
        </details>
      )}
    </>
  )
}

function ProjectCounts({ summary }) {
  const milestones = summary.milestones
  const finished = milestones.filter((m) => ['accepted', 'completed'].includes(m.status)).length
  const tasks = Object.entries(summary.tasks_by_status)
  return (
    <div className="panel">
      <div className="details-grid">
        {summary.phases.length > 0 && <Detail label="Phases">{summary.phases.map((p) => p.name).join(' → ')}</Detail>}
        <Detail label="Milestones">{milestones.length ? `${finished} of ${milestones.length} done` : 'None yet'}</Detail>
        <Detail label="Open risks">{String(summary.risks_open)}</Detail>
        <Detail label="Changes waiting for a decision">{String(summary.pending_approvals)}</Detail>
        <Detail label="Tasks">
          {tasks.length ? tasks.map(([status, count]) => `${count} ${(TASK_STATUS_LABELS[status] || status).toLowerCase()}`).join(', ') : 'None yet'}
        </Detail>
      </div>
    </div>
  )
}

function StatusChange({ orgId, project, setProject }) {
  const nextStatuses = PROJECT_NEXT_STATUSES[project.status] || []
  const [toStatus, setToStatus] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (nextStatuses.length === 0) return null

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      setProject(await projectsApi.changeStatus(orgId, project, { to_status: toStatus, reason: reason.trim() }))
      setToStatus('')
      setReason('')
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="panel" onSubmit={handleSubmit}>
      <h2 style={{ marginTop: 0, fontSize: 17 }}>Change status</h2>
      <ErrorBanner error={error} />
      <div className="grid-3">
        <div className="field">
          <label htmlFor="to_status">Move to</label>
          <select id="to_status" required value={toStatus} onChange={(e) => setToStatus(e.target.value)}>
            <option value="">— Choose —</option>
            {nextStatuses.map((s) => (
              <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ gridColumn: 'span 2' }}>
          <label htmlFor="status_reason">Why *</label>
          <input id="status_reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </div>
      {toStatus === 'on_hold' && project.contract?.id && (
        <div className="hint">
          A hold doesn’t stop the customer’s monthly fee. To skip this month’s fee, open the{' '}
          <Link to={`/billing-schedules?contract=${project.contract.id}`}>billing schedule</Link> and choose “Skip this month”.
        </div>
      )}
      {toStatus === 'closed' && (
        <div className="hint">A project closes only when its tasks, risks and change requests are settled and every milestone is done.</div>
      )}
      <button className="btn" type="submit" disabled={busy} aria-busy={busy}>Change status</button>
    </form>
  )
}

function PartnerDetail({ orgId, partnerId }) {
  const partner = usePartnerOptions(orgId).find((o) => o.id === partnerId)
  return <Detail label="Associate doing the work">{partner?.name || 'Another company'}</Detail>
}

function EditProject({ orgId, project, setProject, names }) {
  const { user: me } = useAuth()
  const { form, base, setForm, rebase } = useRecordForm(project, toForm)
  const customFields = useProjectFields(orgId, project, form?.priority)
  const [customValues, setCustomValues] = useState(null) // null until a custom field is edited
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const fieldErrors = getFieldErrors(error)
  const partners = usePartnerOptions(orgId)
  if (!form) return null
  const values = customValues ?? toFormValues(customFields, base.attributes)
  const set = (key, value) => {
    setSaved(false)
    setForm((f) => ({ ...f, [key]: value }))
  }
  // The plan's dates are fixed once work starts; after that they move by change request.
  const canMoveDueDate = ['draft', 'planned'].includes(base.status)
  const managers = names.people || [me].filter(Boolean)

  async function handleSave(e) {
    e.preventDefault()
    const found = checkFields(customFields, values)
    setProblems(found)
    if (Object.keys(found).length > 0) return
    const changes = changedFields(toForm(base), form)
    const attributes = changedAttributes(customFields, values, base.attributes)
    if (Object.keys(attributes).length > 0) changes.attributes = attributes
    if (Object.keys(changes).length === 0) return
    if ('objective' in changes) changes.objective = changes.objective.trim() // "" clears it; null would be ignored
    if ('partner_organization_id' in changes) changes.partner_organization_id = changes.partner_organization_id || null
    if ('planned_end' in changes) changes.planned_end = changes.planned_end || null // null: no due date (ongoing work only)
    setError(null)
    setBusy(true)
    try {
      const updated = await projectsApi.update(orgId, base.id, base.version, changes)
      setProject(updated)
      rebase(updated)
      setCustomValues(null)
      setSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="panel" onSubmit={handleSave}>
      <h2 style={{ marginTop: 0, fontSize: 17 }}>Edit project</h2>
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      {saved && <div className="alert success">Saved.</div>}
      <div className="field">
        <label htmlFor="edit_name">Name</label>
        <input id="edit_name" required maxLength={255} value={form.name} onChange={(e) => set('name', e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="edit_objective">Objective</label>
        <textarea id="edit_objective" rows={2} value={form.objective} onChange={(e) => set('objective', e.target.value)} />
      </div>
      <div className="grid-3">
        <div className="field">
          <label htmlFor="edit_manager">Project manager</label>
          <select id="edit_manager" value={form.manager_user_id} onChange={(e) => set('manager_user_id', e.target.value)}>
            {managers.map((u) => (
              <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>
            ))}
            {!managers.some((u) => u.id === form.manager_user_id) && <option value={form.manager_user_id}>{names.personName(form.manager_user_id)}</option>}
          </select>
        </div>
        <div className="field">
          <label htmlFor="edit_priority">Priority</label>
          <select id="edit_priority" value={form.priority} onChange={(e) => set('priority', e.target.value)}>
            {Object.entries(PROJECT_PRIORITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        {base.ongoing ? (
          <div className="field">
            <div className="detail-label">Due</div>
            {form.planned_end ? (
              <>
                <div className="detail-value">{formatDate(form.planned_end)}</div>
                <button type="button" className="btn secondary small-btn" onClick={() => set('planned_end', '')}>Remove the due date</button>
                <div className="hint">Ongoing work needs no due date.</div>
              </>
            ) : (
              <div className="hint">None: ongoing work runs month by month.</div>
            )}
            {fieldErrors.planned_end && <div className="field-error">{fieldErrors.planned_end}</div>}
          </div>
        ) : (
          <div className="field">
            <label htmlFor="edit_due">Due</label>
            <input
              id="edit_due"
              type="date"
              disabled={!canMoveDueDate}
              value={form.planned_end}
              onChange={(e) => set('planned_end', e.target.value)}
            />
            {!canMoveDueDate && <div className="hint">Work has started: move the date with a change request.</div>}
          </div>
        )}
      </div>
      {(partners.length > 0 || form.partner_organization_id) && (
        <div className="field">
          <label htmlFor="edit_partner">Associate doing the work</label>
          <select id="edit_partner" value={form.partner_organization_id} onChange={(e) => set('partner_organization_id', e.target.value)}>
            <option value="">— None: our own team —</option>
            {partners.map((o) => (
              <option key={o.id} value={o.id}>{o.name}{o.relationship === 'associate' ? ' (associate)' : ''}</option>
            ))}
            {form.partner_organization_id && !partners.some((o) => o.id === form.partner_organization_id) && (
              <option value={form.partner_organization_id}>Another company</option>
            )}
          </select>
          <div className="hint">What you pay them goes on the project as a “subcontract” cost.</div>
        </div>
      )}
      <CustomFieldsSection
        formCode="work.work_unit"
        fields={customFields}
        values={values}
        onChange={(next) => {
          setSaved(false)
          setCustomValues(next)
        }}
        errors={{ ...fieldErrors, ...problems }}
        idPrefix="edit_cf"
      />
      <button className="btn" type="submit" disabled={busy} aria-busy={busy}>Save changes</button>
    </form>
  )
}
