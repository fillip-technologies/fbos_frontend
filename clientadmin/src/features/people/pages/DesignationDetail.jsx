import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import useAccessCatalog from '@/features/access/useAccessCatalog.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton, PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import {
  compareJobDescriptions,
  createJobDescriptionDraft,
  createJobDescriptionTemplate,
  deleteJobDescription,
  getJobDescriptionSettings,
  getJobDescriptionVersions,
  getJobProfile,
  getJobProfileHolders,
  getJobProfiles,
  getPayBands,
  getRoleOptions,
  updateJobProfile,
} from '../api.js'
import Field from '../components/Field.jsx'
import FormDialog from '../components/FormDialog.jsx'
import RolePicker from '../components/RolePicker.jsx'
import JobDescriptionCompare from '../components/jobDescription/JobDescriptionCompare.jsx'
import JobDescriptionEditor from '../components/jobDescription/JobDescriptionEditor.jsx'
import JobDescriptionView from '../components/jobDescription/JobDescriptionView.jsx'
import LinkByTitleDialog from '../components/jobDescription/LinkByTitleDialog.jsx'
import PrintableJobDescription from '../components/jobDescription/PrintableJobDescription.jsx'
import TemplatePicker from '../components/jobDescription/TemplatePicker.jsx'
import '../jobDescriptions.css'
import { jobDescriptionStatus } from '../jobDescriptions.js'
import useUserNames from '../useUserNames.js'
import { formatDate, POST_TYPE_LABELS, toList } from '../utils.js'

const VALID_TABS = new Set(['overview', 'description', 'versions', 'people'])

const normalizeRoleSpecs = (list) =>
  (list || []).map(({ role_code, scope, unit_id }) => ({
    role_code,
    scope: scope || 'organization',
    ...(unit_id ? { unit_id } : {}),
  }))

const roleWithScope = (spec, unitName, roleNames) => {
  const name = spec.name || roleNames[spec.role_code] || spec.role_code
  if (spec.scope === 'department') return `${name} (its department)`
  if (spec.scope === 'unit' && spec.unit_id) return `${name} (${unitName(spec.unit_id)})`
  return `${name} (whole company)`
}

function VersionCompareDialog({ orgId, fromVersion, toVersion, onClose }) {
  const cmp = useQuery(
    ['job-description-compare', orgId, fromVersion.id, toVersion.id],
    ({ signal }) => compareJobDescriptions(fromVersion.id, toVersion.id, { signal }),
    { enabled: Boolean(fromVersion?.id && toVersion?.id) },
  )
  return (
    <Dialog title={`Compare v${fromVersion.version} with v${toVersion.version}`} onClose={onClose} wide>
      <ErrorBanner error={cmp.error} onRetry={cmp.reload} />
      {cmp.loading ? (
        <PanelSkeleton panels={1} lines={5} />
      ) : (
        <JobDescriptionCompare comparison={cmp.data} />
      )}
    </Dialog>
  )
}

function EditDesignationDialog({
  profile,
  bands,
  canSeePayBands,
  roleOptions,
  roleNames,
  unitName,
  onSaved,
  onClose,
}) {
  const initialRoles = useMemo(
    () =>
      (profile.default_role_codes || []).map((spec) => ({
        ...spec,
        name: spec.name || roleNames[spec.role_code] || spec.role_code,
      })),
    [profile.default_role_codes, roleNames],
  )

  const [form, setForm] = useState({
    title: profile.title || '',
    job_family: profile.job_family || '',
    job_level: profile.job_level || '',
    pay_band_id: profile.pay_band_id || '',
    default_role_codes: initialRoles,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const fieldErrors = getFieldErrors(error)
  const titleChanged = form.title.trim() !== (profile.title || '').trim()
  const renameCount = profile.holder_count || 0
  const showRenameWarning = titleChanged && renameCount > 0

  const set = (name) => (e) => setForm((prev) => ({ ...prev, [name]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const patch = {}
    if (form.title.trim() !== (profile.title || '').trim()) patch.title = form.title.trim()
    if (form.job_family.trim() !== (profile.job_family || '').trim()) patch.job_family = form.job_family.trim()
    if (form.job_level.trim() !== (profile.job_level || '').trim()) patch.job_level = form.job_level.trim()

    const initialBand = profile.pay_band_id || ''
    if (form.pay_band_id !== initialBand) {
      if (!form.pay_band_id) patch.clear_pay_band = true
      else patch.pay_band_id = form.pay_band_id
    }

    const nextRoles = normalizeRoleSpecs(form.default_role_codes)
    const prevRoles = normalizeRoleSpecs(profile.default_role_codes)
    if (JSON.stringify(nextRoles) !== JSON.stringify(prevRoles)) {
      patch.default_role_codes = nextRoles
    }

    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }

    setSaving(true)
    setError(null)
    try {
      const saved = await updateJobProfile(profile.id, patch)
      onSaved(saved, patch)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Edit designation"
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
      error={error}
      wide={roleOptions.length > 0}
    >
      <Field
        label="Designation"
        required
        error={fieldErrors.title}
        hint={
          showRenameWarning
            ? `Renames the designation of ${renameCount} ${renameCount === 1 ? 'person' : 'people'}.`
            : undefined
        }
      >
        <input maxLength={255} value={form.title} onChange={set('title')} autoFocus />
      </Field>

      <div className="grid-2">
        <Field label="Job family" required error={fieldErrors.job_family}>
          <input maxLength={100} value={form.job_family} onChange={set('job_family')} />
        </Field>
        <Field label="Level" required error={fieldErrors.job_level}>
          <input maxLength={50} value={form.job_level} onChange={set('job_level')} />
        </Field>
        {(canSeePayBands || profile.pay_band) && (
          <Field label="Pay band" error={fieldErrors.pay_band_id}>
            <select value={form.pay_band_id} onChange={set('pay_band_id')}>
              <option value="">None</option>
              {bands.map((b) => (
                <option key={b.id} value={b.id}>{b.grade_code}</option>
              ))}
              {!canSeePayBands && profile.pay_band && !bands.some((b) => b.id === profile.pay_band.id) && (
                <option value={profile.pay_band.id}>{profile.pay_band.grade_code}</option>
              )}
            </select>
          </Field>
        )}
      </div>

      {roleOptions.length > 0 && (
        <Field
          label="Default access"
          full
          hint="Filled in when someone is given this designation. Still changeable each time."
          error={fieldErrors.default_role_codes}
        >
          <RolePicker
            options={roleOptions}
            value={form.default_role_codes}
            onChange={(default_role_codes) => setForm((prev) => ({ ...prev, default_role_codes }))}
            unitName={unitName}
          />
        </Field>
      )}
    </FormDialog>
  )
}

export default function DesignationDetail() {
  const { id } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()

  const canWrite = hasAccess(user, ACCESS.writeJobDescriptions)
  const canManage = hasAccess(user, ACCESS.manageJobDescriptions)
  const canLink = hasAccess(user, ACCESS.linkDesignations)
  const canSeePayBands = hasAccess(user, ACCESS.compensation) || hasAccess(user, ACCESS.manageRecruitment)
  const canPickRoles = hasAccess(user, ACCESS.roleChanges)

  const requestedTab = searchParams.get('tab')
  const activeTab =
    requestedTab && VALID_TABS.has(requestedTab) && (requestedTab !== 'people' || canManage)
      ? requestedTab
      : 'overview'

  const profileQuery = useQuery(
    ['job-profile', orgId, id],
    ({ signal }) => getJobProfile(id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const versionsQuery = useQuery(
    ['job-description-versions', orgId, id],
    ({ signal }) => getJobDescriptionVersions(id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const profilesQuery = useQuery(
    ['job-profiles', orgId],
    ({ signal }) => getJobProfiles({ signal }),
    { enabled: Boolean(orgId) },
  )
  const settingsQuery = useQuery(
    ['job-description-settings', orgId],
    ({ signal }) => getJobDescriptionSettings({ signal }),
    { enabled: Boolean(orgId) },
  )
  const holdersQuery = useQuery(
    ['job-profile-holders', orgId, id],
    ({ signal }) => getJobProfileHolders(id, { signal }),
    { enabled: Boolean(orgId && id && canManage) },
  )
  const bandsQuery = useLookup(
    ['pay-bands', orgId],
    () => getPayBands(),
    { enabled: Boolean(orgId && canManage && canSeePayBands) },
  )
  const roleOptionsQuery = useLookup(
    ['role-options', orgId],
    ({ signal }) => getRoleOptions({ signal }),
    { enabled: Boolean(orgId && canPickRoles) },
  )
  const { roles: catalogRoles, units } = useAccessCatalog(orgId)
  const { nameOf } = useUserNames(orgId)

  const [dirty, setDirty] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [viewingVersion, setViewingVersion] = useState(null)
  const [comparePair, setComparePair] = useState(null) // [fromVersion, toVersion]
  const [selectedIds, setSelectedIds] = useState([])
  const [publishNotice, setPublishNotice] = useState(null)
  const [busyAction, setBusyAction] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [showLinkByTitle, setShowLinkByTitle] = useState(false)

  useEffect(() => {
    setDirty(false)
    setSelectedIds([])
    setPublishNotice(null)
    setActionError(null)
  }, [id])

  useEffect(() => {
    if (!dirty) return undefined
    const onBeforeUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const profile = profileQuery.data
  const allProfiles = useMemo(() => toList(profilesQuery.data), [profilesQuery.data])
  const profileTitles = useMemo(
    () => Object.fromEntries(allProfiles.map((p) => [p.id, p.title])),
    [allProfiles],
  )

  const versions = useMemo(() => {
    const raw = toList(versionsQuery.data)
    return canWrite ? raw : raw.filter((v) => v.status !== 'draft')
  }, [versionsQuery.data, canWrite])

  const published = useMemo(() => versions.find((v) => v.status === 'published') || null, [versions])
  const draft = useMemo(() => (canWrite ? versions.find((v) => v.status === 'draft') || null : null), [versions, canWrite])

  const roleOptions = useMemo(() => toList(roleOptionsQuery.data), [roleOptionsQuery.data])
  const roleNames = useMemo(() => {
    const map = {}
    for (const r of catalogRoles || []) {
      if (r.code) map[r.code] = r.name
    }
    for (const r of roleOptions) {
      if (r.code) map[r.code] = r.name
    }
    return map
  }, [catalogRoles, roleOptions])

  const unitNames = useMemo(
    () => Object.fromEntries((units || []).map((u) => [u.id, u.name])),
    [units],
  )
  const unitName = (uid) => unitNames[uid] || 'another department'

  const reportsToTitle = (jd) => (jd?.reports_to_job_profile_id ? profileTitles[jd.reports_to_job_profile_id] || null : null)

  const switchTab = (nextTab) => {
    if (nextTab === activeTab) return
    if (dirty && !window.confirm('You have unsaved changes to the draft. Leave without saving?')) return
    setDirty(false)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('tab', nextTab)
        return next
      },
      { replace: true },
    )
  }

  const confirmLeave = (e) => {
    if (dirty && !window.confirm('You have unsaved changes to the draft. Leave without saving?')) {
      e.preventDefault()
    }
  }

  const invalidateJdCaches = ({ withPublish = false } = {}) => {
    setSelectedIds([])
    invalidate(['job-description-versions', orgId, id])
    invalidate(['job-description-compare', orgId])
    invalidate(['job-profiles', orgId])
    invalidate(['job-profile', orgId, id])
    if (withPublish) {
      invalidate(['job-description-published', orgId, id])
      invalidate(['job-profile-holders', orgId, id])
    }
  }

  const startDraft = async () => {
    setBusyAction(true)
    setActionError(null)
    try {
      await createJobDescriptionDraft(id)
      invalidateJdCaches()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyAction(false)
    }
  }

  // A draft left on a designation that was retired afterwards: it cannot be edited or published, only thrown away.
  const discardRetiredDraft = async () => {
    if (!draft || !window.confirm('Throw this draft away? The published version stays as it is.')) return
    setBusyAction(true)
    setActionError(null)
    try {
      await deleteJobDescription(draft.id)
      invalidateJdCaches()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyAction(false)
    }
  }

  // Keep the published job description as a company template, then open it to adjust.
  const saveAsTemplate = async () => {
    if (!published) return
    setBusyAction(true)
    setActionError(null)
    try {
      const made = await createJobDescriptionTemplate({ from_job_description_id: published.id })
      invalidate(['job-description-templates', orgId])
      navigate(`/people/job-description-templates/${made.id}`)
    } catch (err) {
      setActionError(err)
      setBusyAction(false)
    }
  }

  const toggleRetire = async () => {
    if (!profile) return
    const isRetired = profile.status === 'retired'
    if (!isRetired) {
      const n = profile.holder_count || 0
      const ok = window.confirm(
        `Retire ${profile.title}? Nobody new can be given it; the ${n} ${n === 1 ? 'person' : 'people'} holding it keep it.`,
      )
      if (!ok) return
    }
    setBusyAction(true)
    setActionError(null)
    try {
      const saved = await updateJobProfile(id, { status: isRetired ? 'active' : 'retired' })
      profileQuery.setData((prev) => ({ ...(prev || {}), ...saved }))
      invalidate(['job-profile', orgId, id])
      invalidate(['job-profiles', orgId])
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyAction(false)
    }
  }

  const toggleSelectVersion = (versionId) => {
    setSelectedIds((prev) => {
      if (prev.includes(versionId)) return prev.filter((item) => item !== versionId)
      if (prev.length >= 2) return prev
      return [...prev, versionId]
    })
  }

  const openOrderedCompare = (vA, vB) => {
    if (!vA || !vB) return
    const [older, newer] = vA.version <= vB.version ? [vA, vB] : [vB, vA]
    setComparePair([older, newer])
  }

  const compareSelected = () => {
    if (selectedIds.length !== 2) return
    const vA = versions.find((v) => v.id === selectedIds[0])
    const vB = versions.find((v) => v.id === selectedIds[1])
    openOrderedCompare(vA, vB)
  }

  if (profileQuery.error?.code === 'JOB_PROFILE_NOT_FOUND' || (profileQuery.error?.status === 404 && !profile)) {
    return (
      <div>
        <Link to="/people/designations" className="jd-back">← Designations</Link>
        <div className="panel">
          <p className="muted" style={{ margin: 0 }}>This designation does not exist.</p>
        </div>
      </div>
    )
  }

  if (profileQuery.loading && !profile) {
    return (
      <div>
        <Link to="/people/designations" className="jd-back">← Designations</Link>
        <DetailSkeleton lines={6} />
      </div>
    )
  }

  if (!profile) {
    return (
      <div>
        <Link to="/people/designations" className="jd-back">← Designations</Link>
        <ErrorBanner error={profileQuery.error} onRetry={profileQuery.reload} />
      </div>
    )
  }

  const isRetired = profile.status === 'retired'
  const statusInfo = jobDescriptionStatus(canWrite ? profile : { ...profile, draft_version: null })
  const jdEnabled = Boolean(settingsQuery.data?.job_descriptions_enabled)
  const bandList = toList(bandsQuery.data)
  const holders = holdersQuery.data?.data || []
  const holdersPubVersion = holdersQuery.data?.published_version
  const waitingHolders = holders.filter((h) => h.needs_acceptance).length

  const tabs = [
    ['overview', 'Overview'],
    ['description', 'Job description'],
    ['versions', 'Versions'],
    ...(canManage ? [['people', 'People']] : []),
  ]

  return (
    <div>
      <Link to="/people/designations" className="jd-back no-print" onClick={confirmLeave}>
        ← Designations
      </Link>

      <div className="page-head no-print">
        <div>
          <h1>
            {profile.title}{' '}
            {isRetired && <StatusBadge status="retired" label="Retired" />}
          </h1>
          <p className="muted small" style={{ margin: '6px 0 0', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span className="mono">{profile.job_code}</span>
            <span>·</span>
            <span>{profile.job_family}</span>
            <span>·</span>
            <span>{profile.job_level}</span>
            <span>·</span>
            {statusInfo.tone === 'muted' ? (
              <span>No job description</span>
            ) : (
              <StatusBadge status={statusInfo.tone} label={statusInfo.label} />
            )}
          </p>
        </div>
      </div>

      <ErrorBanner
        error={profileQuery.error || versionsQuery.error || actionError}
        onRetry={() => {
          profileQuery.reload()
          versionsQuery.reload()
        }}
      />

      <div className="tab-bar no-print" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            className={activeTab === key ? 'active' : ''}
            onClick={() => switchTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="panel">
          <div className="jd-section-head">
            <h2 style={{ margin: 0, fontSize: 16 }}>Designation details</h2>
            {canManage && (
              <div className="row-actions">
                <button type="button" className="btn secondary" onClick={() => setShowEdit(true)} disabled={busyAction}>
                  Edit
                </button>
                <button
                  type="button"
                  className={isRetired ? 'btn secondary' : 'btn danger-outline'}
                  onClick={toggleRetire}
                  disabled={busyAction}
                  aria-busy={busyAction}
                >
                  {isRetired ? 'Bring back' : 'Retire'}
                </button>
              </div>
            )}
          </div>

          <dl className="detail-list">
            <div>
              <dt>Designation</dt>
              <dd>{profile.title}</dd>
            </div>
            <div>
              <dt>Code</dt>
              <dd className="mono">{profile.job_code}</dd>
            </div>
            <div>
              <dt>Job family</dt>
              <dd>{profile.job_family}</dd>
            </div>
            <div>
              <dt>Level</dt>
              <dd>{profile.job_level}</dd>
            </div>
            <div>
              <dt>Pay band</dt>
              <dd>{profile.pay_band?.grade_code || '—'}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusBadge status={isRetired ? 'retired' : 'active'} label={isRetired ? 'Retired' : 'Active'} />
              </dd>
            </div>
            <div>
              <dt>Reports to</dt>
              <dd>{reportsToTitle(published) || '—'}</dd>
            </div>
            <div>
              <dt>Holders</dt>
              <dd>{profile.holder_count ?? 0}</dd>
            </div>
          </dl>

          <div className="jd-section" style={{ marginTop: 20 }}>
            <h3>Default access</h3>
            {(profile.default_role_codes || []).length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>None</p>
            ) : (
              <div className="jd-chips">
                {profile.default_role_codes.map((spec, idx) => (
                  <span key={`${spec.role_code}-${spec.scope}-${spec.unit_id || idx}`} className="jd-chip">
                    {roleWithScope(spec, unitName, roleNames)}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'description' && (
        <div>
          {publishNotice != null && (
            <div className="alert success no-print" style={{ marginBottom: 12 }}>
              <span>Published version {publishNotice}.</span>
            </div>
          )}

          {versionsQuery.loading && versions.length === 0 ? (
            <PanelSkeleton panels={1} lines={5} />
          ) : isRetired ? (
            <>
              <div className="alert info no-print" style={{ marginBottom: 12 }}>
                <span>Retired designations cannot get a new draft.</span>
              </div>
              {draft && canWrite && (
                <div className="alert warning no-print" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                  <span>
                    There is an unpublished draft (v{draft.version}). Bring the designation back to work on it, or throw it away.
                  </span>
                  <button type="button" className="btn danger-outline small-btn" onClick={discardRetiredDraft} disabled={busyAction} aria-busy={busyAction}>
                    Discard draft
                  </button>
                </div>
              )}
              {published ? (
                <>
                  <div className="toolbar no-print" style={{ justifyContent: 'flex-end', marginBottom: 12 }}>
                    <button type="button" className="btn secondary" onClick={() => window.print()}>
                      Print
                    </button>
                  </div>
                  <PrintableJobDescription
                    jd={published}
                    profile={profile}
                    reportsToTitle={reportsToTitle(published)}
                  />
                </>
              ) : (
                <div className="panel">
                  <p className="muted" style={{ margin: 0 }}>No job description yet.</p>
                </div>
              )}
            </>
          ) : draft && canWrite ? (
            <>
              <div className="alert info no-print" style={{ marginBottom: 14 }}>
                <span>
                  Draft, not published yet.
                  {published ? ` Published v${published.version} stays in force until this is published.` : ''}
                </span>
              </div>
              <JobDescriptionEditor
                orgId={orgId}
                draft={draft}
                published={published}
                designations={allProfiles}
                canPublish={canManage}
                holdersCount={profile.holder_count ?? 0}
                jdEnabled={jdEnabled}
                onDirtyChange={setDirty}
                onSaved={() => invalidateJdCaches()}
                onDiscarded={() => invalidateJdCaches()}
                onPublished={(publishedJd) => {
                  setPublishNotice(publishedJd?.version ?? null)
                  invalidateJdCaches({ withPublish: true })
                }}
              />
            </>
          ) : published ? (
            <>
              <div className="toolbar no-print" style={{ justifyContent: 'flex-end', marginBottom: 12 }}>
                {canWrite && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busyAction}
                    aria-busy={busyAction}
                    onClick={startDraft}
                  >
                    Edit
                  </button>
                )}
                {canWrite && (
                  <button type="button" className="btn secondary" disabled={busyAction} onClick={saveAsTemplate}>
                    Save as template
                  </button>
                )}
                <button type="button" className="btn secondary" onClick={() => window.print()}>
                  Print
                </button>
              </div>
              <PrintableJobDescription
                jd={published}
                profile={profile}
                reportsToTitle={reportsToTitle(published)}
              />
            </>
          ) : (
            <div className="panel">
              <p className="muted" style={{ margin: canWrite ? '0 0 14px' : 0 }}>No job description yet.</p>
              {canWrite && (
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn"
                    disabled={busyAction}
                    onClick={() => setShowTemplates(true)}
                  >
                    Start from a template
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    disabled={busyAction}
                    aria-busy={busyAction}
                    onClick={startDraft}
                  >
                    Start blank
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'versions' && (
        <div>
          <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <span className="muted small">
              {selectedIds.length === 2
                ? 'Ready to compare two versions.'
                : 'Select any two versions to compare what changed.'}
            </span>
            <button
              type="button"
              className="btn secondary"
              disabled={selectedIds.length !== 2}
              onClick={compareSelected}
            >
              Compare
            </button>
          </div>

          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table-plain">
              <thead>
                <tr>
                  <th style={{ width: 38 }} aria-label="Select" />
                  <th>Version</th>
                  <th>Status</th>
                  <th>Published on</th>
                  <th>Published by</th>
                  <th>What changed</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {versionsQuery.loading ? (
                  <TableSkeleton cols={7} rows={3} />
                ) : versions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="center-note">
                      No versions yet.
                    </td>
                  </tr>
                ) : (
                  versions.map((v) => {
                    const checked = selectedIds.includes(v.id)
                    const disableBox = !checked && selectedIds.length >= 2
                    const note = v.change_note
                    const shortNote = note && note.length > 120 ? `${note.slice(0, 120)}…` : note
                    return (
                      <tr key={v.id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Select version ${v.version} to compare`}
                            checked={checked}
                            disabled={disableBox}
                            onChange={() => toggleSelectVersion(v.id)}
                          />
                        </td>
                        <td className="mono">v{v.version}</td>
                        <td>
                          <StatusBadge
                            status={v.status}
                            label={v.status === 'published' ? 'Published' : v.status === 'draft' ? 'Draft' : 'Retired'}
                          />
                        </td>
                        <td>{v.published_at ? formatDate(v.published_at) : <span className="muted">—</span>}</td>
                        <td>{v.published_by ? nameOf(v.published_by, 'Unknown') : <span className="muted">—</span>}</td>
                        <td title={note || undefined}>{shortNote || <span className="muted">—</span>}</td>
                        <td className="right">
                          <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              onClick={() => setViewingVersion(v)}
                            >
                              View
                            </button>
                            {published && v.id !== published.id && (
                              <button
                                type="button"
                                className="btn secondary small-btn"
                                onClick={() => openOrderedCompare(v, published)}
                              >
                                Compare with published
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'people' && canManage && (
        <div>
          <ErrorBanner error={holdersQuery.error} onRetry={holdersQuery.reload} />

          {holdersQuery.loading ? (
            <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="table-plain">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Code</th>
                    <th>Department</th>
                    <th>Kind of post</th>
                    <th>Since</th>
                    <th>Accepted</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  <TableSkeleton cols={7} rows={4} />
                </tbody>
              </table>
            </div>
          ) : holders.length === 0 ? (
            <div className="panel">
              <p className="muted" style={{ margin: canLink ? '0 0 12px' : 0 }}>Nobody holds this designation yet.</p>
              {canLink && (
                <button type="button" className="btn secondary" onClick={() => setShowLinkByTitle(true)}>
                  Link by title
                </button>
              )}
            </div>
          ) : (
            <>
              <p className="muted small" style={{ margin: '0 0 12px' }}>
                {holders.length} {holders.length === 1 ? 'person' : 'people'}
                {holdersPubVersion != null ? ` · ${waitingHolders} waiting to accept version ${holdersPubVersion}` : ''}
              </p>
              <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
                <table className="table-plain">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Code</th>
                      <th>Department</th>
                      <th>Kind of post</th>
                      <th>Since</th>
                      <th>Accepted</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {holders.map((h) => (
                      <tr key={h.post_ref}>
                        <td>
                          <Link to={`/people/employees/${h.worker_id}`} className="jd-cell-link">
                            {h.name}
                          </Link>
                        </td>
                        <td className="mono">{h.worker_code || <span className="muted">—</span>}</td>
                        <td>{h.unit_id ? unitName(h.unit_id) : <span className="muted">—</span>}</td>
                        <td>{POST_TYPE_LABELS[h.post_type] || h.post_type}</td>
                        <td>{formatDate(h.start_date)}</td>
                        <td>
                          {h.accepted_version != null
                            ? `v${h.accepted_version}${h.accepted_at ? ` on ${formatDate(h.accepted_at)}` : ''}`
                            : <span className="muted">—</span>}
                        </td>
                        <td>
                          {!h.has_login ? (
                            <span className="muted small">No login: not asked</span>
                          ) : h.needs_acceptance ? (
                            <StatusBadge status="pending" label="Waiting" />
                          ) : holdersPubVersion != null && h.accepted_version === holdersPubVersion ? (
                            <StatusBadge status="accepted" label="Accepted" />
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {showEdit && (
        <EditDesignationDialog
          profile={profile}
          bands={bandList}
          canSeePayBands={canSeePayBands}
          roleOptions={roleOptions}
          roleNames={roleNames}
          unitName={unitName}
          onClose={() => setShowEdit(false)}
          onSaved={(saved, patch) => {
            profileQuery.setData((prev) => ({ ...(prev || {}), ...saved }))
            invalidate(['job-profile', orgId, id])
            invalidate(['job-profiles', orgId])
            if (patch.title !== undefined) invalidate(['worker-posts', orgId])
            setShowEdit(false)
          }}
        />
      )}

      {showTemplates && (
        <TemplatePicker
          orgId={orgId}
          profileId={id}
          jobFamily={profile.job_family}
          onClose={() => setShowTemplates(false)}
          onCreated={() => {
            setShowTemplates(false)
            invalidateJdCaches()
          }}
        />
      )}

      {viewingVersion && (
        <Dialog
          title={`${profile.title} · v${viewingVersion.version}`}
          onClose={() => setViewingVersion(null)}
          wide
        >
          <JobDescriptionView
            jd={viewingVersion}
            reportsToTitle={reportsToTitle(viewingVersion)}
          />
        </Dialog>
      )}

      {comparePair && (
        <VersionCompareDialog
          orgId={orgId}
          fromVersion={comparePair[0]}
          toVersion={comparePair[1]}
          onClose={() => setComparePair(null)}
        />
      )}

      {showLinkByTitle && (
        <LinkByTitleDialog orgId={orgId} onClose={() => setShowLinkByTitle(false)} />
      )}
    </div>
  )
}
