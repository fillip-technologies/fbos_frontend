import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { setupApi } from '@/features/delivery/api.js'
import TemplatePlanEditor from '@/features/delivery/components/TemplatePlanEditor.jsx'
import { starterTemplate } from '@/features/delivery/starterTemplates.js'
import { planCounts } from '@/features/delivery/templatePlan.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { formatDateTime, isOngoingType, projectTypeName } from '@/features/delivery/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import DeleteRecordDialog from '@/shared/components/DeleteRecordDialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

// A project template: its settings (name, team, retire) and its plan of milestones → stages →
// tasks (TemplatePlanEditor), published as versions. Projects take the version in use when their
// team head sets them up; projects already set up keep theirs.
export default function ProjectTemplateBuilder() {
  const { code } = useParams()
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()
  const { user: me } = useAuth()
  const enabled = Boolean(orgId)
  const names = useDeliveryNames(orgId)
  const templates = useQuery(['project-templates', orgId], ({ signal }) => setupApi.templates(orgId, { signal }), { enabled })
  const versions = useQuery(
    ['project-template-versions', orgId, code],
    ({ signal }) => setupApi.templateVersions(orgId, code, { signal }),
    { enabled }
  )
  const { data: types = [] } = useLookup(['project-types', orgId], ({ signal }) => setupApi.projectTypes(orgId, { signal }), { enabled })
  // Kept here, not in the editor: publishing reloads the versions, which starts a fresh editor.
  const [notice, setNotice] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [search] = useSearchParams()

  const template = (templates.data ?? []).find((t) => t.code === code)
  const loadDeleteImpact = useCallback(
    ({ signal }) => setupApi.templateDeletionImpact(orgId, template.id, { signal }),
    [orgId, template?.id],
  )
  // Just created: the cached list doesn't have it until its refetch lands.
  if (templates.loading || versions.loading || (!template && templates.fetching)) return <PanelSkeleton />
  if (!template) {
    return <ErrorBanner error={templates.error || versions.error || { message: 'This project template doesn’t exist in this company.' }} />
  }
  const all = versions.data ?? []
  // Versions come newest first. Starting from the newest, even a draft, picks up where someone left off.
  const start = all[0] ?? null
  const counts = start ? planCounts(start.structure) : null
  const projectType = types.find((t) => t.code === template.work_unit_type_code)
  const ongoing = isOngoingType(projectType)
  const typeName = projectTypeName(projectType) || template.work_unit_type_code

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {template.name} {template.status === 'retired' && <StatusBadge status="retired" label="Retired" />}
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Project template <span className="mono">{template.code}</span> · for {typeName.toLowerCase()}
            {` · kept by ${template.owning_unit ? names.unitName(template.owning_unit) : 'the whole company'}`}
            {template.published_version_no ? ` · version ${template.published_version_no} is in use` : ' · not published yet'}
            {counts ? ` · ${counts.milestones} milestone${counts.milestones === 1 ? '' : 's'}, ${counts.stages} stage${counts.stages === 1 ? '' : 's'}, ${counts.tasks} task${counts.tasks === 1 ? '' : 's'}` : ''}
          </p>
        </div>
        <div className="row-actions">
          {hasAccess(me, ACCESS.deleteRecords) && (
            <MoreMenu>
              <button type="button" className="more-menu-item danger" onClick={() => setDeleteOpen(true)}>
                Delete template…
              </button>
            </MoreMenu>
          )}
          <Link className="btn secondary" to="/project-templates">Back to templates</Link>
        </div>
      </div>
      <p className="muted small" style={{ margin: '-4px 0 12px' }}>
        How it is used: when a project is handed to this team, its head opens the project and chooses Set up. The milestones, stages and tasks below become that project’s plan.
      </p>
      {notice && <div className="alert success">{notice}</div>}
      <ErrorBanner error={versions.error} onRetry={versions.reload} />

      <details className="tt-more" open={template.status === 'retired'}>
        <summary>Template settings <small>(name, team, retire)</small></summary>
        <TemplateSettings key={`${template.name}|${template.owning_unit?.id ?? ''}`} orgId={orgId} template={template} names={names} />
      </details>
      <TemplatePlanEditor
        key={`${code}-${start?.version_no || 0}`}
        orgId={orgId}
        template={template}
        ongoing={ongoing}
        start={start}
        example={starterTemplate(search.get('example'), ongoing)?.structure}
        names={names}
        onEdit={() => setNotice('')}
        onPublished={(versionNo, published) =>
          setNotice(
            !published
              ? `Version ${versionNo} saved as a draft.`
              : template.status === 'retired'
                ? `Version ${versionNo} published. The template is retired: no project takes it until it’s made active again.`
                : `Version ${versionNo} published. Projects set up from “${template.name}” from now on take it; projects already set up keep theirs.`
          )
        }
      />
      <VersionHistory versions={all} inUse={template.published_version_no} />

      {deleteOpen && (
        <DeleteRecordDialog
          title="Delete project template"
          fallbackName={template.name}
          loadImpact={loadDeleteImpact}
          onDelete={() => setupApi.removeTemplate(orgId, template.id)}
          onDeleted={() => {
            setDeleteOpen(false)
            invalidate(['project-templates', orgId])
            navigate('/project-templates', { replace: true })
          }}
          onClose={() => setDeleteOpen(false)}
        />
      )}
    </div>
  )
}

// The template itself: its name, and whether new projects may start from it.
function TemplateSettings({ orgId, template, names }) {
  const team = template.owning_unit?.id ?? ''
  const [form, setForm] = useState({ name: template.name, owning_unit_id: team })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const retired = template.status === 'retired'
  const changed = form.name.trim() !== template.name || form.owning_unit_id !== team
  useHoldLive(changed)

  async function update(body, which) {
    setBusy(which)
    setError(null)
    try {
      await setupApi.updateTemplate(orgId, template.code, body)
      invalidate(['project-templates', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy('')
    }
  }

  function save(e) {
    e.preventDefault()
    update({ name: form.name.trim(), ...(form.owning_unit_id && form.owning_unit_id !== team ? { owning_unit_id: form.owning_unit_id } : {}) }, 'save')
  }

  return (
    <form className="panel" onSubmit={save}>
      {retired && (
        <div className="alert warn">
          Retired: no project is set up from it. Projects already set up from it keep their milestones and tasks.
        </div>
      )}
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <div className="grid-2">
        <div className="field">
          <label htmlFor="tpl_name">Name *</label>
          <input id="tpl_name" required maxLength={255} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          {fieldErrors.name && <div className="field-error">{fieldErrors.name}</div>}
        </div>
        <div className="field">
          <label htmlFor="tpl_team">Team</label>
          <select id="tpl_team" value={form.owning_unit_id} onChange={(e) => setForm((f) => ({ ...f, owning_unit_id: e.target.value }))}>
            {!team && <option value="">The whole company (choose a team)</option>}
            {team && !(names.units || []).some((u) => u.id === team) && <option value={team}>{names.unitName(template.owning_unit)}</option>}
            {(names.units || []).filter((u) => u.status !== 'inactive').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          {fieldErrors.owning_unit_id && <div className="field-error">{fieldErrors.owning_unit_id}</div>}
        </div>
      </div>
      <div className="row-actions">
        <button className="btn" type="submit" disabled={!changed || !form.name.trim() || Boolean(busy)} aria-busy={busy === 'save'}>Save</button>
        <button
          type="button"
          className={retired ? 'btn secondary' : 'btn danger-outline'}
          disabled={Boolean(busy)}
          aria-busy={busy === 'status'}
          onClick={() => update({ status: retired ? 'active' : 'retired' }, 'status')}
        >
          {retired ? 'Make active again' : 'Retire'}
        </button>
        {!retired && <span className="muted small">Retiring stops new projects from using it; nothing else changes.</span>}
      </div>
    </form>
  )
}

function VersionHistory({ versions, inUse }) {
  if (versions.length === 0) return null
  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 17 }}>Versions</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        Projects take the version in use when they are set up, and keep it whatever happens to the template later.
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Version</th>
              <th>Status</th>
              <th>Published</th>
              <th>Milestones</th>
              <th>Stages</th>
              <th>Tasks</th>
            </tr>
          </thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.id} style={{ cursor: 'default' }}>
                <td>
                  {v.version_no}
                  {v.version_no === inUse && <span className="muted small"> · in use</span>}
                </td>
                <td><StatusBadge status={v.status} label={v.status === 'published' ? 'Published' : v.status === 'draft' ? 'Draft' : 'Retired'} /></td>
                <td>{formatDateTime(v.published_at)}</td>
                <VersionCounts structure={v.structure} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function VersionCounts({ structure }) {
  const counts = planCounts(structure)
  if (!counts) return <td colSpan={3} className="muted small">Older kind: phases and work packages</td>
  return (
    <>
      <td>{counts.milestones}</td>
      <td>{counts.stages}</td>
      <td>{counts.tasks}</td>
    </>
  )
}
