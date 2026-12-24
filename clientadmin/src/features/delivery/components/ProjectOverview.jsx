import { useState } from 'react'
import { Link } from 'react-router-dom'
import { projectsApi } from '@/features/delivery/api.js'
import HandOver from '@/features/delivery/components/HandOver.jsx'
import ProjectCategoryCards from '@/features/delivery/components/ProjectCategoryCards.jsx'
import {
  PROJECT_NEXT_STATUSES,
  PROJECT_PRIORITY_LABELS,
  projectStatusLabel,
  projectTypeName,
  SUBJECT_TYPES,
  TASK_STATUS_LABELS,
} from '@/features/delivery/utils.js'
import { periodProgressPct, periodScheduledLeft, periodStatusDisplay } from '@/features/delivery/periods.js'
import { LESSON_CATEGORY_LABELS, LESSON_KIND_LABELS, parseTags } from '@/features/delivery/components/ProjectLessons.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import CustomFieldsSection from '@/features/custom-fields/components/CustomFieldsSection.jsx'
import useFormFields from '@/features/custom-fields/useFormFields.js'
import { changedFields, formatMoney } from '@/features/customers/utils.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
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
  manager_user_id: p.manager?.id || '', // none on a project imported without one
  priority: p.priority,
  planned_end: p.planned_end || '',
  partner_organization_id: p.partner_organization_id || '',
  // Empty for someone who may not see the price: it is then never sent, so saving the form leaves it alone.
  agreed_price: p.agreed_price ?? '',
  agreed_gst_pct: p.agreed_gst_pct ?? '',
})

// The price before GST, the GST on it and the total, in the project's currency (null when none is set).
function priceSummary(project) {
  if (project.agreed_price == null || project.agreed_price === '') return null
  const price = Number(project.agreed_price)
  const pct = Number(project.agreed_gst_pct || 0)
  const gst = Math.round(price * pct) / 100
  const money = (n) => formatMoney({ amount: n, currency: project.currency || 'INR' })
  return pct > 0 ? `${money(price)} + ${pct}% GST = ${money(price + gst)}` : `${money(price)} (no GST)`
}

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
  const finished = ['closed', 'cancelled'].includes(project.status)
  const nextStatuses = PROJECT_NEXT_STATUSES[project.status] || []
  const canHandOver = hasAccess(me, ACCESS.manageHandovers) && Boolean(project.owning_unit) && !finished
  // A customer's project made without its contract may be linked to it once (workstreams follow their project).
  const canLinkContract = canManage && hasAccess(me, ACCESS.contracts) && Boolean(project.client) && !project.contract
    && !project.parent && !finished
  // Inline panel mode: 'view' | 'edit' | 'status' | 'handover' | 'contract'
  const [mode, setMode] = useState('view')
  const [notice, setNotice] = useState(null) // { kind: 'saved' | 'status' | 'handover', text: string }

  const { data: summary, loading: summaryLoading } = useQuery(
    ['project', orgId, project.id, 'summary'],
    ({ signal }) => projectsApi.summary(orgId, project.id, { signal }),
    { enabled: Boolean(orgId) }
  )

  const openMode = (nextMode) => {
    setNotice(null)
    setMode(nextMode)
  }

  const heading = mode === 'edit'
    ? 'Edit project'
    : mode === 'status'
      ? 'Change status'
      : mode === 'handover'
        ? `Hand over from ${names.unitName(project.owning_unit)}`
        : mode === 'contract'
          ? 'Link to contract'
          : 'Project details'

  const subheading = mode === 'edit'
    ? 'Update the project name, objective, manager, priority, due date, or associate partner.'
    : mode === 'status'
      ? 'Move this project to another lifecycle state and record the reason.'
      : mode === 'handover'
        ? 'Ask another team to take ownership of this project and explain what they need to know.'
        : mode === 'contract'
          ? 'Tie this project to the customer’s contract, so its billing, sale and monthly progress show together.'
          : project.objective

  return (
    <>
      <div className="panel">
        <div className="section-head">
          <div>
            <h2 style={{ fontSize: 17 }}>{heading}</h2>
            {subheading && <p className="form-panel-sub">{subheading}</p>}
          </div>
          <div className="row-actions" style={{ margin: 0, flexWrap: 'wrap' }}>
            {mode === 'view' ? (
              <>
                {canManage && (
                  <button type="button" className="btn secondary small-btn" onClick={() => openMode('edit')}>
                    Edit details
                  </button>
                )}
                {canManage && nextStatuses.length > 0 && (
                  <button type="button" className="btn secondary small-btn" onClick={() => openMode('status')}>
                    Change status
                  </button>
                )}
                {canHandOver && (
                  <button type="button" className="btn secondary small-btn" onClick={() => openMode('handover')}>
                    Hand over
                  </button>
                )}
                {canLinkContract && (
                  <button type="button" className="btn secondary small-btn" onClick={() => openMode('contract')}>
                    Link to contract
                  </button>
                )}
              </>
            ) : (
              <button type="button" className="btn secondary small-btn" onClick={() => setMode('view')}>
                Close
              </button>
            )}
          </div>
        </div>

        {mode === 'edit' && (
          <EditProject
            orgId={orgId}
            project={project}
            setProject={setProject}
            names={names}
            onSaved={(changed) => {
              setMode('view')
              if (changed) setNotice({ kind: 'saved', text: 'Project details saved.' })
            }}
            onCancel={() => setMode('view')}
          />
        )}

        {mode === 'status' && (
          <StatusChange
            orgId={orgId}
            project={project}
            setProject={setProject}
            onChanged={() => {
              setMode('view')
              setNotice({ kind: 'status', text: 'Project status updated.' })
            }}
            onCancel={() => setMode('view')}
          />
        )}

        {mode === 'contract' && (
          <LinkContract
            orgId={orgId}
            project={project}
            setProject={setProject}
            onLinked={() => {
              setMode('view')
              setNotice({ kind: 'contract', text: 'Project linked to its contract.' })
            }}
            onCancel={() => setMode('view')}
          />
        )}

        {mode === 'handover' && (
          <HandOver
            orgId={orgId}
            subject={{ type: SUBJECT_TYPES.project, id: project.id }}
            fromUnit={project.owning_unit}
            names={names}
            finished={finished}
            embedded
            onCancel={() => setMode('view')}
            onSuccess={() => {
              setMode('view')
              setNotice({ kind: 'handover', text: 'Handover requested.' })
            }}
          />
        )}

        {mode === 'view' && (
          <>
            {notice && (
              <div className="alert success" role="status" style={{ marginBottom: 14 }}>
                {notice.text}
                {notice.kind === 'handover' && (
                  <>
                    {' '}
                    <Link to="/tasks?view=team&show=handovers">See what was passed over</Link>
                  </>
                )}
              </div>
            )}

            <div className="project-meta-grid">
              <Detail label="Customer">
                {project.client && <Link to={`/customers/${project.client.id}`}>{names.customerName(project.client)}</Link>}
              </Detail>
              <Detail label="Contract">
                {project.contract
                  ? <Link to={`/contracts/${project.contract.id}`}>Open contract</Link>
                  : project.client && !project.parent && <span className="muted">Not linked</span>}
              </Detail>
              <Detail label="Manager">{names.personName(project.manager)}</Detail>
              <Detail label="Delivering team">{names.unitName(project.owning_unit)}</Detail>

              <Detail label="Kind">{projectTypeName(project.type)}</Detail>
              <Detail label="Vertical">{project.vertical && names.verticalName(project.vertical)}</Detail>
              <Detail label="Priority">{PROJECT_PRIORITY_LABELS[project.priority]}</Detail>
              <Detail label="Template">{project.template?.name}</Detail>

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
              {hasAccess(me, ACCESS.projectProfit) && <Detail label="Agreed price">{priceSummary(project)}</Detail>}
            </div>

            {project.partner_organization_id && (
              <div className="form-subsection">
                <PartnerDetail orgId={orgId} partnerId={project.partner_organization_id} />
              </div>
            )}
          </>
        )}
      </div>

      {summaryLoading ? <PanelSkeleton /> : <DeliveryProgress project={project} summary={summary} />}

      <ProjectCategoryCards
        orgId={orgId}
        project={project}
        setProject={setProject}
        names={names}
        canManage={canManage}
      />
    </>
  )
}

function DeliveryProgress({ project, summary }) {
  const milestones = summary?.milestones ?? []
  const finished = milestones.filter((m) => ['accepted', 'completed'].includes(m.status)).length
  if (project.ongoing) {
    const cp = summary?.current_period
    const pct = periodProgressPct(cp)
    const counted = Math.max(0, (cp?.tasks?.total ?? 0) - (cp?.tasks?.cancelled ?? 0))
    const scheduledLeft = periodScheduledLeft(cp)
    const monthTasks = Object.entries(summary?.current_month_tasks_by_status ?? {})
    const badge = cp ? periodStatusDisplay(cp) : null
    return (
      <div className="panel">
        <div className="section-head">
          <div>
            <h2 style={{ fontSize: 17 }}>This month’s delivery</h2>
            <p className="form-panel-sub">
              {cp ? <>{cp.label} · <Link to="?tab=months">All months</Link></> : <Link to="?tab=months">All months</Link>}
            </p>
          </div>
        </div>
        {summary && !cp ? (
          <>
            <p className="muted small" style={{ margin: '0 0 12px' }}>
              {['planned', 'draft'].includes(project.status)
                ? 'Not started yet — change status to Active to open this month.'
                : 'No monthly period opened yet.'}
            </p>
            <div className="project-progress-grid">
              {milestones.length > 0 && (
                <Detail label="Milestones">{`${finished} of ${milestones.length} done`}</Detail>
              )}
              <Detail label="Open risks">{String(summary.risks_open)}</Detail>
              <Detail label="Pending changes">{String(summary.pending_approvals)}</Detail>
            </div>
          </>
        ) : (
          <div className="project-progress-grid">
            <div>
              <div className="detail-label">Progress</div>
              <div className="project-progress-value">
                <span className="detail-value" style={{ fontWeight: 600 }}>{`${pct}%`}</span>
                <div className="progress" aria-label={`This month progress ${pct}%`}>
                  <span style={{ width: `${pct}%` }} />
                </div>
              </div>
              {cp && (
                <div className="muted small" style={{ marginTop: 4 }}>
                  {cp.tasks?.done ?? 0} of {counted} done
                  {scheduledLeft > 0 ? ` · ${scheduledLeft} more scheduled this month` : ''}
                </div>
              )}
            </div>
            <Detail label="Month status">
              {badge ? (
                <>
                  <StatusBadge status={badge.tone} label={badge.label} />
                  {cp.tasks?.carried_over > 0 && <span className="muted small"> · {cp.tasks.carried_over} carried over</span>}
                </>
              ) : null}
            </Detail>
            {milestones.length > 0 && (
              <Detail label="Milestones">{`${finished} of ${milestones.length} done`}</Detail>
            )}
            <Detail label="Tasks">
              {summary ? (
                <>
                  {monthTasks.length
                    ? monthTasks.map(([status, count]) => `${count} ${(TASK_STATUS_LABELS[status] || status).toLowerCase()}`).join(', ')
                    : 'None yet this month'}
                  {' · '}
                  <Link to="?tab=work">View tasks</Link>
                </>
              ) : null}
            </Detail>
            <Detail label="Open risks">{summary ? String(summary.risks_open) : null}</Detail>
            <Detail label="Pending changes">{summary ? String(summary.pending_approvals) : null}</Detail>
          </div>
        )}
      </div>
    )
  }

  const pct = Math.max(0, Math.min(100, Math.round(project.progress_pct ?? 0)))
  const tasks = Object.entries(summary?.tasks_by_status ?? {})
  return (
    <div className="panel">
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17 }}>Delivery progress</h2>
          {summary?.phases?.length > 0 && (
            <p className="form-panel-sub">Phases: {summary.phases.map((p) => p.name).join(' / ')}</p>
          )}
        </div>
      </div>
      <div className="project-progress-grid">
        <div>
          <div className="detail-label">Progress</div>
          <div className="project-progress-value">
            <span className="detail-value" style={{ fontWeight: 600 }}>{`${pct}%`}</span>
            <div className="progress" aria-label={`Project progress ${pct}%`}>
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>
        <Detail label="Milestones">{summary ? (milestones.length ? `${finished} of ${milestones.length} done` : 'None yet') : null}</Detail>
        <Detail label="Tasks">
          {summary ? (tasks.length ? tasks.map(([status, count]) => `${count} ${(TASK_STATUS_LABELS[status] || status).toLowerCase()}`).join(', ') : 'None yet') : null}
        </Detail>
        <Detail label="Open risks">{summary ? String(summary.risks_open) : null}</Detail>
        <Detail label="Pending changes">{summary ? String(summary.pending_approvals) : null}</Detail>
      </div>
    </div>
  )
}

function StatusChange({ orgId, project, setProject, onChanged, onCancel }) {
  const nextStatuses = PROJECT_NEXT_STATUSES[project.status] || []
  const [toStatus, setToStatus] = useState('')
  const [reason, setReason] = useState('')
  const [lessons, setLessons] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (nextStatuses.length === 0) return null

  const emptyLesson = () => ({ title: '', category: 'other', kind: 'went_well', what_happened: '', what_to_do_next_time: '', tagsText: '' })
  const updateLesson = (idx, key, val) => setLessons((list) => list.map((l, i) => (i === idx ? { ...l, [key]: val } : l)))

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    const body = { to_status: toStatus, reason: reason.trim() }
    if (toStatus === 'closed' && lessons.length > 0) {
      body.lessons = lessons.map((l) => ({
        title: l.title.trim(),
        category: l.category,
        kind: l.kind,
        what_happened: l.what_happened.trim(),
        what_to_do_next_time: l.what_to_do_next_time.trim(),
        tags: parseTags(l.tagsText),
      }))
    }
    setBusy(true)
    try {
      setProject(await projectsApi.changeStatus(orgId, project, body))
      if (toStatus === 'closed' && lessons.length > 0) {
        invalidate(['project', orgId, project.id, 'lessons'])
        invalidate(['lessons-library', orgId])
      }
      setToStatus('')
      setReason('')
      setLessons([])
      onChanged?.()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <ErrorBanner error={error} />
      <div className="grid-3">
        <div className="field">
          <label htmlFor="to_status">Move to *</label>
          <select id="to_status" required value={toStatus} onChange={(e) => setToStatus(e.target.value)}>
            <option value="">Choose status…</option>
            {nextStatuses.map((s) => (
              <option key={s} value={s}>{projectStatusLabel(s, project.ongoing)}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ gridColumn: 'span 2' }}>
          <label htmlFor="status_reason">Reason *</label>
          <input
            id="status_reason"
            required
            placeholder="Why this status change is happening"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </div>
      {toStatus === 'on_hold' && project.contract?.id && (
        <div className="alert info" style={{ marginBottom: 14 }}>
          A hold doesn’t stop the customer’s monthly fee. To skip this month’s fee, open the{' '}
          <Link to={`/billing-schedules?contract=${project.contract.id}`}>billing schedule</Link> and choose “Skip this month”.
        </div>
      )}
      {toStatus === 'completed' && project.ongoing && (
        <div className="alert info" style={{ marginBottom: 14 }}>
          All missed tasks from closed months must be finished or cancelled before ending.
        </div>
      )}
      {toStatus === 'closed' && (
        <>
          <div className="alert info" style={{ marginBottom: 14 }}>
            {project.ongoing
              ? 'An ongoing project closes when its tasks (including any missed tasks from past months), risks and change requests are settled.'
              : 'A project closes only when its tasks, risks and change requests are settled and every milestone is done.'}
          </div>
          <div className="inline-panel" style={{ marginBottom: 14 }}>
            <div className="section-head" style={{ marginBottom: 8 }}>
              <div>
                <strong>Lessons learned (optional)</strong>
                <p className="muted small" style={{ margin: '2px 0 0' }}>
                  Capture what went well or what to improve before closing.
                </p>
              </div>
              <button
                type="button"
                className="btn secondary small-btn"
                onClick={() => setLessons((list) => [...list, emptyLesson()])}
              >
                + Add lesson
              </button>
            </div>
            {lessons.map((l, idx) => (
              <div key={idx} style={{ paddingTop: 10, marginTop: 10, borderTop: idx > 0 ? '1px solid var(--border)' : 'none' }}>
                <div className="grid-3">
                  <div className="field">
                    <label htmlFor={`cl-title-${idx}`}>Title *</label>
                    <input id={`cl-title-${idx}`} required value={l.title} onChange={(e) => updateLesson(idx, 'title', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`cl-kind-${idx}`}>Type</label>
                    <select id={`cl-kind-${idx}`} value={l.kind} onChange={(e) => updateLesson(idx, 'kind', e.target.value)}>
                      {Object.entries(LESSON_KIND_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor={`cl-cat-${idx}`}>Category</label>
                    <select id={`cl-cat-${idx}`} value={l.category} onChange={(e) => updateLesson(idx, 'category', e.target.value)}>
                      {Object.entries(LESSON_CATEGORY_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                  </div>
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor={`cl-what-${idx}`}>What happened *</label>
                    <textarea id={`cl-what-${idx}`} required rows={2} value={l.what_happened} onChange={(e) => updateLesson(idx, 'what_happened', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`cl-next-${idx}`}>What to do next time *</label>
                    <textarea id={`cl-next-${idx}`} required rows={2} value={l.what_to_do_next_time} onChange={(e) => updateLesson(idx, 'what_to_do_next_time', e.target.value)} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', justifyContent: 'space-between' }}>
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                    <label htmlFor={`cl-tags-${idx}`}>Tags (comma-separated)</label>
                    <input id={`cl-tags-${idx}`} value={l.tagsText} onChange={(e) => updateLesson(idx, 'tagsText', e.target.value)} placeholder="scope, delivery" />
                  </div>
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={() => setLessons((list) => list.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="form-actions">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Updating…' : 'Change status'}</button>
        <button className="btn secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}

// A customer's contracts without a project, to link this project to one of them (once).
function LinkContract({ orgId, project, setProject, onLinked, onCancel }) {
  const clientId = project.client.id
  const contracts = useQuery(
    ['linkable-contracts', orgId, clientId],
    ({ signal }) => projectsApi.linkableContracts(orgId, clientId, { signal }),
  )
  // The customer's projects (workstreams too) already carrying a contract: those contracts are taken.
  const projects = useQuery(
    ['projects', orgId, { client_id: clientId, all: true }],
    ({ signal }) => projectsApi.allFor(orgId, { client_id: clientId }, { signal }),
  )
  const [contractId, setContractId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  if (contracts.loading || projects.loading) return <PanelSkeleton />
  const loadError = contracts.error || projects.error
  if (loadError) return <ErrorBanner error={loadError} />
  const taken = new Set((projects.data || []).map((p) => p.contract?.id).filter(Boolean))
  const free = (contracts.data || []).filter((c) => !taken.has(c.id))

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      setProject(await projectsApi.linkContract(orgId, project, contractId))
      invalidate(['projects', orgId])
      invalidate(['journey-projects', orgId])
      invalidate(['linkable-contracts', orgId])
      onLinked?.()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (free.length === 0) {
    return (
      <div>
        <p className="center-note">
          This customer has no contract waiting for signature or running that isn’t already some project’s. Make the
          contract from the customer’s accepted quotation (onboarding) first, then link it here.
        </p>
        <div className="form-actions">
          <button className="btn secondary" type="button" onClick={onCancel}>Close</button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit}>
      <ErrorBanner error={error} />
      <div className="field">
        <label htmlFor="link_contract">Contract *</label>
        <select id="link_contract" required value={contractId} onChange={(e) => setContractId(e.target.value)}>
          <option value="">Choose the contract…</option>
          {free.map((c) => (
            <option key={c.id} value={c.id}>
              {c.contract_no} · {c.status === 'active' ? 'Active' : 'Waiting for signature'} · from {formatDate(c.start_date)}
              {c.total_value ? ` · ${formatMoney(c.total_value)}` : ''}
            </option>
          ))}
        </select>
        <div className="hint">
          A project is linked once and can’t be moved to another contract. Its workstreams are linked with it.
        </div>
      </div>
      <div className="form-actions">
        <button className="btn" type="submit" disabled={busy || !contractId} aria-busy={busy}>
          {busy ? 'Linking…' : 'Link to contract'}
        </button>
        <button className="btn secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}

function PartnerDetail({ orgId, partnerId }) {
  const partner = usePartnerOptions(orgId).find((o) => o.id === partnerId)
  return <Detail label="Associate doing the work">{partner?.name || 'Another company'}</Detail>
}

function EditProject({ orgId, project, setProject, names, onSaved, onCancel }) {
  const { user: me } = useAuth()
  const { form, base, setForm, rebase } = useRecordForm(project, toForm)
  const customFields = useProjectFields(orgId, project, form?.priority)
  const [customValues, setCustomValues] = useState(null) // null until a custom field is edited
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const partners = usePartnerOptions(orgId)
  if (!form) return null
  const values = customValues ?? toFormValues(customFields, base.attributes)
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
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
    if (Object.keys(changes).length === 0) {
      onSaved?.(false)
      return
    }
    if ('objective' in changes) changes.objective = changes.objective.trim() // "" clears it; null would be ignored
    if ('partner_organization_id' in changes) changes.partner_organization_id = changes.partner_organization_id || null
    if ('planned_end' in changes) changes.planned_end = changes.planned_end || null // null: no due date (ongoing work only)
    // A blank price takes the price away; only someone who may see it ever has these in `changes`.
    for (const key of ['agreed_price', 'agreed_gst_pct']) {
      if (key in changes) changes[key] = String(changes[key]).trim() === '' ? null : String(changes[key]).trim()
    }
    setError(null)
    setBusy(true)
    try {
      const updated = await projectsApi.update(orgId, base.id, base.version, changes)
      setProject(updated)
      rebase(updated)
      setCustomValues(null)
      onSaved?.(true)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSave}>
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <div className="field">
        <label htmlFor="edit_name">Name *</label>
        <input id="edit_name" required maxLength={255} value={form.name} onChange={(e) => set('name', e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="edit_objective">Objective</label>
        <textarea
          id="edit_objective"
          rows={2}
          placeholder="What success looks like for this project"
          value={form.objective}
          onChange={(e) => set('objective', e.target.value)}
        />
      </div>
      <div className="grid-3">
        <div className="field">
          <label htmlFor="edit_manager">Project manager</label>
          <select id="edit_manager" value={form.manager_user_id} onChange={(e) => set('manager_user_id', e.target.value)}>
            {managers.map((u) => (
              <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>
            ))}
            {!managers.some((u) => u.id === form.manager_user_id) && <option value={form.manager_user_id}>{form.manager_user_id ? names.personName(form.manager_user_id) : 'No manager yet'}</option>}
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
                <button type="button" className="btn secondary small-btn" style={{ marginTop: 6 }} onClick={() => set('planned_end', '')}>Remove due date</button>
                <div className="hint">Ongoing work needs no due date.</div>
              </>
            ) : (
              <div className="hint">None: ongoing work runs month by month.</div>
            )}
            {fieldErrors.planned_end && <div className="field-error">{fieldErrors.planned_end}</div>}
          </div>
        ) : (
          <div className="field">
            <label htmlFor="edit_due">Due date</label>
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
      {hasAccess(me, ACCESS.projectProfit) && (
        <div className="grid-3">
          <div className="field">
            <label htmlFor="edit_price">Agreed price, before GST ({project.currency || 'INR'})</label>
            <input id="edit_price" type="number" min="0" step="0.01" value={form.agreed_price} onChange={(e) => set('agreed_price', e.target.value)} />
            {fieldErrors.agreed_price && <div className="field-error">{fieldErrors.agreed_price}</div>}
          </div>
          <div className="field">
            <label htmlFor="edit_gst">GST on the price (%)</label>
            <input id="edit_gst" type="number" min="0" max="100" step="0.01" value={form.agreed_gst_pct} onChange={(e) => set('agreed_gst_pct', e.target.value)} />
            {fieldErrors.agreed_gst_pct && <div className="field-error">{fieldErrors.agreed_gst_pct}</div>}
          </div>
          <div className="field">
            <div className="detail-label">Total with GST</div>
            <div className="detail-value">{priceSummary({ ...project, agreed_price: form.agreed_price, agreed_gst_pct: form.agreed_gst_pct }) || <span className="muted">—</span>}</div>
          </div>
        </div>
      )}
      {(partners.length > 0 || form.partner_organization_id) && (
        <div className="field">
          <label htmlFor="edit_partner">Associate doing the work</label>
          <select id="edit_partner" value={form.partner_organization_id} onChange={(e) => set('partner_organization_id', e.target.value)}>
            <option value="">None — our own team</option>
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
        onChange={setCustomValues}
        errors={{ ...fieldErrors, ...problems }}
        idPrefix="edit_cf"
      />
      <div className="form-actions">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        <button className="btn secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}
