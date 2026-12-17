import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { projectsApi } from '@/features/delivery/api.js'
import BoardView from '@/features/delivery/components/BoardView.jsx'
import ProjectChangeRequests from '@/features/delivery/components/ProjectChangeRequests.jsx'
import ProjectMilestones from '@/features/delivery/components/ProjectMilestones.jsx'
import ProjectMonths from '@/features/delivery/components/ProjectMonths.jsx'
import ProjectOverview from '@/features/delivery/components/ProjectOverview.jsx'
import ProjectPlan from '@/features/delivery/components/ProjectPlan.jsx'
import ProjectRisks from '@/features/delivery/components/ProjectRisks.jsx'
import ProjectStakeholders from '@/features/delivery/components/ProjectStakeholders.jsx'
import ProjectLessons from '@/features/delivery/components/ProjectLessons.jsx'
import ProjectTasks from '@/features/delivery/components/ProjectTasks.jsx'
import ProjectTeam from '@/features/delivery/components/ProjectTeam.jsx'
import ProjectWorkPackages from '@/features/delivery/components/ProjectWorkPackages.jsx'
import ProjectWorkstreams from '@/features/delivery/components/ProjectWorkstreams.jsx'
import { projectTabs } from '@/features/delivery/projectTabs.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { HEALTH_LABELS, projectStatusLabel, projectTypeName } from '@/features/delivery/utils.js'
import ProjectHome from '@/features/project-home/ProjectHome.jsx'
import CustomerServices from '@/features/customers/components/CustomerServices.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import DocumentPanel from '@/features/documents/components/DocumentPanel.jsx'
import { DOCUMENT_SUBJECTS } from '@/features/documents/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import DeleteRecordDialog from '@/shared/components/DeleteRecordDialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import JourneyPath from '@/features/journey/components/JourneyPath.jsx'
import { invalidateVault } from '@/features/vault/api.js'
import SecretDrawer from '@/features/vault/components/SecretDrawer.jsx'
import SecretForm from '@/features/vault/components/SecretForm.jsx'
import SecretList from '@/features/vault/components/SecretList.jsx'
import { useCallback, useState } from 'react'
import { ProjectInsights } from '@/features/insights/panels.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { orgId, activeOrg } = useActiveOrg()
  const { user: me } = useAuth()
  const names = useDeliveryNames(orgId)

  const { data: project, error, loading, reload, setData } = useQuery(
    ['project', orgId, id],
    ({ signal }) => projectsApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId) }
  )
  const [deleteOpen, setDeleteOpen] = useState(false)
  const loadDeleteImpact = useCallback(({ signal }) => projectsApi.deletionImpact(orgId, id, { signal }), [orgId, id])

  const canAttach =
    hasAccess(me, ACCESS.manageProjects) &&
    hasAccess(me, ACCESS.uploadDocuments) &&
    !['completed', 'closed', 'cancelled'].includes(project?.status)

  // A changed project: shown at once, and lists and its summary refetch.
  const setProject = (saved) => {
    setData(saved)
    invalidate(['projects', orgId])
    invalidate(['project', orgId, id, 'summary'])
  }

  if (loading) return <div className="project-page"><DetailSkeleton /></div>
  if (!project)
    return (
      <div>
        <ErrorBanner error={error} onRetry={reload} />
        <button className="btn secondary" onClick={() => navigate('/projects')}>← Back</button>
      </div>
    )

  const tabProps = { orgId, project, setProject, names }
  const showServices = Boolean(project.client?.id) && hasAccess(me, ACCESS.clientServices)
  const showCredentials = hasAccess(me, ACCESS.vault)
  const { phases, phase, tab } = projectTabs(params.get('tab'), {
    workstream: Boolean(project.parent),
    services: showServices,
    credentials: showCredentials,
    ongoing: Boolean(project.ongoing),
  })
  const open = (key) => setParams(key === 'overview' ? {} : { tab: key }, { replace: true })
  const tabButton = (key, label, selected, to) => (
    <button key={key} type="button" role="tab" aria-selected={selected} className={selected ? 'active' : undefined} onClick={() => open(to)}>
      {label}
    </button>
  )
  return (
    <div className="project-page">
      <div className="page-head">
        <div>
          <h1>
            {project.name} <StatusBadge status={project.status} label={projectStatusLabel(project.status, project.ongoing)} />{' '}
            <StatusBadge status={project.health} label={HEALTH_LABELS[project.health]} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className="mono">{project.code}</span> · {projectTypeName(project.type)}
            {project.parent && (
              <>
                {' · part of '}
                <Link to={`/projects/${project.parent.id}?tab=workstreams`}>{project.parent.name}</Link>
              </>
            )}
            {project.workstream_count > 0 && ` · ${project.workstream_count} workstream${project.workstream_count === 1 ? '' : 's'}`}
            {activeOrg && ` · ${activeOrg.name}`}
          </p>
        </div>
        <div className="row-actions">
          {hasAccess(me, ACCESS.deleteRecords) && (
            <MoreMenu>
              <button type="button" className="more-menu-item danger" onClick={() => setDeleteOpen(true)}>
                Delete project…
              </button>
            </MoreMenu>
          )}
          <button className="btn secondary" onClick={() => navigate('/projects')}>← Back</button>
        </div>
      </div>

      {project.needs_setup && (
        <div className="alert warn">
          This project is waiting for the head of {names.unitName(project.owning_unit)} to set it up from a template.
          {hasAccess(me, ACCESS.setUpProjects) && (
            <>
              {' '}
              <Link to={`/projects/${project.id}/setup`}>Set it up now →</Link>
            </>
          )}
        </div>
      )}
      {project.contract?.id && <JourneyPath subject="project" id={project.id} contractId={project.contract.id} />}

      {/* The project's phases, then the attached sub-strip of pages for the active phase. */}
      <div className="two-level-nav">
        <div className="tab-bar" role="tablist" aria-label="Project phases">
          {phases.map((p) => tabButton(p.label, p.label, p === phase, p.tabs[0][0]))}
        </div>
        {phase.tabs.length > 1 && (
          <div className="tab-bar sub-tabs" role="tablist" aria-label={`${phase.label} pages`}>
            {phase.tabs.map(([key, label]) => tabButton(key, label, tab === key, key))}
          </div>
        )}
      </div>

      {tab === 'overview' && <ProjectHome key={`${orgId}-${project.id}`} {...tabProps} />}
      {tab === 'details' && <ProjectOverview {...tabProps} />}
      {tab === 'stakeholders' && <ProjectStakeholders {...tabProps} />}
      {tab === 'services' && (
        <CustomerServices
          orgId={orgId}
          customerId={project.client.id}
          canManage={hasAccess(me, ACCESS.manageClientServices)}
          defaultCurrency={activeOrg?.base_currency || 'INR'}
        />
      )}
      {tab === 'plan' && <ProjectPlan {...tabProps} />}
      {tab === 'workstreams' && <ProjectWorkstreams {...tabProps} />}
      {tab === 'months' && <ProjectMonths {...tabProps} />}
      {tab === 'insights' && <ProjectInsights project={project} />}
      {tab === 'tasks' && <ProjectTasks key={`${orgId}-${project.id}`} {...tabProps} />}
      {tab === 'board' && (
        <>
          <p className="muted small" style={{ margin: '0 0 10px' }}>
            Divide the project's work into modules and track them across columns. Drag a module to reorder it or move it on; open
            one to link the tasks it covers.
            {project.client?.id && (
              <>
                {' '}
                <Link to={`/customer-boards/${project.client.id}`}>See all of this customer's projects on one board →</Link>
              </>
            )}
          </p>
          <BoardView key={`${orgId}-${project.id}`} orgId={orgId} workUnitId={project.id} names={names} />
        </>
      )}
      {tab === 'milestones' && (
        <>
          <ProjectMilestones {...tabProps} />
          <ProjectWorkPackages {...tabProps} />
        </>
      )}
      {tab === 'team' && <ProjectTeam {...tabProps} />}
      {tab === 'risks' && <ProjectRisks {...tabProps} />}
      {tab === 'changes' && <ProjectChangeRequests {...tabProps} />}
      {tab === 'lessons' && <ProjectLessons {...tabProps} />}
      {tab === 'documents' && params.get('attach') === 'failed' && (
        <div className="alert warn">The project was made, but the sale’s proposal and quotation couldn’t be attached. Attach them here.</div>
      )}
      {tab === 'documents' && (
        hasAccess(me, ACCESS.documents) ? (
          <DocumentPanel
            orgId={orgId}
            subjectType={DOCUMENT_SUBJECTS.project}
            subjectId={project.id}
            canAttach={canAttach}
            defaultCategory="deliverable"
            title="Project Documents"
            emptyText="No documents attached to this project yet."
          />
        ) : (
          <div className="panel muted">You do not have access to view documents.</div>
        )
      )}
      {tab === 'credentials' && showCredentials && (
        <ProjectCredentials key={`${orgId}-${project.id}`} orgId={orgId} project={project} />
      )}

      {deleteOpen && (
        <DeleteRecordDialog
          title="Delete project"
          fallbackName={project.name}
          loadImpact={loadDeleteImpact}
          onDelete={() => projectsApi.remove(orgId, project.id)}
          onDeleted={() => {
            setDeleteOpen(false)
            invalidate(['projects', orgId])
            invalidate(['tasks', orgId])
            navigate('/projects', { replace: true })
          }}
          onClose={() => setDeleteOpen(false)}
        />
      )}
    </div>
  )
}

function ProjectCredentials({ orgId, project }) {
  const [creating, setCreating] = useState(false)
  const [selectedSecret, setSelectedSecret] = useState(null)

  return (
    <div>
      <SecretList
        orgId={orgId}
        scope="project"
        workUnitId={project.id}
        title="Project credentials"
        subtitle="Credentials scoped to this project. Project team sharing starts off by default on each secret."
        addLabel="+ Add project credential"
        showScopeColumn={false}
        onAdd={() => setCreating(true)}
        onSelect={setSelectedSecret}
      />

      {creating && (
        <SecretForm
          orgId={orgId}
          fixedScope="project"
          fixedWorkUnitId={project.id}
          onClose={() => setCreating(false)}
          onSaved={(saved) => {
            setCreating(false)
            invalidateVault(orgId, saved.id)
            setSelectedSecret(saved)
          }}
        />
      )}

      {selectedSecret && (
        <SecretDrawer
          orgId={orgId}
          secretId={selectedSecret.id}
          initialData={selectedSecret}
          onClose={() => setSelectedSecret(null)}
          onChanged={() => invalidateVault(orgId, selectedSecret.id)}
        />
      )}
    </div>
  )
}
