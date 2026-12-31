import MoreMenu from '@/shared/components/MoreMenu.jsx'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, prefetch, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { followName, nextSequenceCode, suggestCode } from '@/shared/utils/codes.js'
import {
  createJobProfile,
  createPayBand,
  getJobDescriptionSettings,
  getJobProfile,
  getJobProfiles,
  getPayBands,
  getRoleOptions,
  updateJobDescriptionSettings,
} from '../api.js'
import Field from '../components/Field.jsx'
import FormDialog from '../components/FormDialog.jsx'
import RolePicker from '../components/RolePicker.jsx'
import LinkByTitleDialog from '../components/jobDescription/LinkByTitleDialog.jsx'
import JobDescriptionImportDialog from '../components/jobDescription/JobDescriptionImportDialog.jsx'
import '../jobDescriptions.css'
import { jobDescriptionStatus } from '../jobDescriptions.js'
import { formatCurrency, toList } from '../utils.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { searchRows } from '@/shared/utils/search.js'

const EMPTY_PROFILE = {
  title: '',
  job_code: '',
  job_family: '',
  job_level: '',
  pay_band_id: '',
  default_role_codes: [],
}
const EMPTY_BAND = { grade_code: '', minimum_annual: '', midpoint_annual: '', maximum_annual: '' }

// Designations (job profiles), their job descriptions, and salary pay bands.
export default function Designations() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()

  const canManageJD = hasAccess(user, ACCESS.manageJobDescriptions)
  const canWriteJD = hasAccess(user, ACCESS.writeJobDescriptions)
  const canSeePayBands = hasAccess(user, ACCESS.compensation) || hasAccess(user, ACCESS.manageRecruitment)
  const canCreate = hasAccess(user, ACCESS.manageEmployees) || hasAccess(user, ACCESS.manageRecruitment)
  const canLink = hasAccess(user, ACCESS.linkDesignations)
  const canPickRoles = hasAccess(user, ACCESS.roleChanges)

  const profiles = useQuery(['job-profiles', orgId], ({ signal }) => getJobProfiles({ signal }), {
    enabled: Boolean(orgId),
  })
  const bands = useQuery(['pay-bands', orgId], ({ signal }) => getPayBands({ signal }), {
    enabled: Boolean(orgId) && canSeePayBands,
  })
  const settings = useQuery(
    ['job-description-settings', orgId],
    ({ signal }) => getJobDescriptionSettings({ signal }),
    { enabled: Boolean(orgId) && canManageJD },
  )
  const roleOptionsQuery = useLookup(
    ['role-options', orgId],
    ({ signal }) => getRoleOptions({ signal }),
    { enabled: Boolean(orgId) && canCreate && canPickRoles },
  )

  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [dialog, setDialog] = useState(null) // { kind: 'profile' | 'band', form }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [savingSwitch, setSavingSwitch] = useState(false)
  const [switchError, setSwitchError] = useState(null)
  const [showLinkByTitle, setShowLinkByTitle] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importNotice, setImportNotice] = useState('')

  const profileList = useMemo(() => toList(profiles.data), [profiles.data])
  const bandList = useMemo(() => toList(bands.data), [bands.data])
  const roleOptions = useMemo(() => toList(roleOptionsQuery.data), [roleOptionsQuery.data])

  const fieldErrors = getFieldErrors(error)
  const form = dialog?.form

  // A designation's code follows its title ("Senior Developer" -> "SENIOR_DEVELOPER") until typed by
  // hand; a new pay band starts at the next free grade (G1, G2, ...). Both unique, both editable.
  const jobCodeFor = (title) => suggestCode(title, profileList.map((p) => p.job_code), { style: 'upperSnake', maxLength: 50 })
  const set = (name) => (e) => {
    const value = e.target.value
    const next = { ...form, [name]: value }
    if (dialog.kind === 'profile' && name === 'title') {
      next.job_code = followName(form.job_code, form.title, value, jobCodeFor)
    }
    setDialog({ ...dialog, form: next })
  }
  const open = (kind) => {
    setError(null)
    const band = { ...EMPTY_BAND, grade_code: nextSequenceCode('G', bandList.map((b) => b.grade_code)) }
    setDialog({ kind, form: kind === 'profile' ? EMPTY_PROFILE : band })
  }

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (dialog.kind === 'profile') {
        const defaultRoleCodes = (form.default_role_codes || []).map(({ role_code, scope, unit_id }) => ({
          role_code,
          scope: scope || 'organization',
          ...(unit_id ? { unit_id } : {}),
        }))
        await createJobProfile({
          title: form.title,
          job_code: form.job_code.trim().toUpperCase(),
          job_family: form.job_family,
          job_level: form.job_level,
          pay_band_id: form.pay_band_id || null,
          ...(defaultRoleCodes.length > 0 ? { default_role_codes: defaultRoleCodes } : {}),
        })
        invalidate(['job-profiles', orgId])
      } else {
        await createPayBand({ ...form, grade_code: form.grade_code.trim().toUpperCase() })
        invalidate(['pay-bands', orgId])
      }
      setDialog(null)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const toggleSetting = async (field, nextValue) => {
    if (field === 'job_descriptions_enabled' && nextValue) {
      const n = profileList
        .filter((p) => p.published_version != null)
        .reduce((sum, p) => sum + (Number(p.holder_count) || 0), 0)
      const confirmed = window.confirm(
        `Employees will see their job description under My job. About ${n} ${n === 1 ? 'person holds' : 'people hold'} a designation with a published job description; those with a login get a task to accept it. Switch on?`,
      )
      if (!confirmed) return
    }
    setSavingSwitch(true)
    setSwitchError(null)
    try {
      const saved = await updateJobDescriptionSettings({ [field]: nextValue })
      settings.setData(saved)
      invalidate(['my-job-descriptions', orgId])
      invalidate(['job-profile-holders', orgId])
    } catch (err) {
      setSwitchError(err)
    } finally {
      setSavingSwitch(false)
    }
  }

  const activeFilter = !canWriteJD && filter === 'draft' ? 'all' : filter
  const filterChips = [
    ['all', 'All'],
    ['none', 'No job description'],
    ...(canWriteJD ? [['draft', 'Draft waiting']] : []),
    ['retired', 'Retired'],
  ]

  const filteredProfiles = useMemo(() => {
    return profileList.filter((p) => {
      const retired = p.status === 'retired'
      if (activeFilter === 'retired') return retired
      if (retired) return false
      if (activeFilter === 'none') {
        return p.published_version == null && (!canWriteJD || p.draft_version == null)
      }
      if (activeFilter === 'draft') {
        return p.draft_version != null
      }
      return true
    })
  }, [profileList, activeFilter, canWriteJD])
  const shownProfiles = searchRows(filteredProfiles, q, (p) => [p.title, p.job_code, p.job_family, p.job_level, p.pay_band?.grade_code])
  const pagedProfiles = usePageSlice(shownProfiles)

  const jdSettings = settings.data || { job_descriptions_enabled: false, job_description_acceptance: true }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Designations &amp; Pay Bands</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            The designations people can hold, their job descriptions, and the yearly salary range of each grade.
          </p>
        </div>
        {(canCreate || canLink || canWriteJD) && (
          <div className="row-actions">
            {(canWriteJD || canManageJD || canLink) && (
              <MoreMenu>
                {canWriteJD && (
                  <Link className="more-menu-item" to="/people/job-description-templates">
                    Templates
                  </Link>
                )}
                {canManageJD && (
                  <button type="button" className="more-menu-item" onClick={() => setShowImport(true)}>
                    Import
                  </button>
                )}
                {canLink && (
                  <button type="button" className="more-menu-item" onClick={() => setShowLinkByTitle(true)}>
                    Link by title
                  </button>
                )}
              </MoreMenu>
            )}
            {canCreate && (
              <>
                <button type="button" className="btn secondary" onClick={() => open('band')}>
                  + Add pay band
                </button>
                <button type="button" className="btn" onClick={() => open('profile')}>
                  + Add designation
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {importNotice && (
        <div className="alert success" style={{ marginBottom: 14 }}>
          <span>{importNotice}</span>
        </div>
      )}

      <ErrorBanner
        error={profiles.error || bands.error}
        onRetry={() => {
          profiles.reload()
          if (canSeePayBands) bands.reload()
        }}
      />

      {canManageJD && (
        <div className="panel jd-switch-card">
          <div className="jd-switch-head">
            <div>
              <h2>Job descriptions across the company</h2>
              {!settings.loading && !jdSettings.job_descriptions_enabled && (
                <p className="muted small" style={{ margin: '4px 0 0' }}>
                  Job descriptions are off. You can write and publish them now; employees see nothing until you switch this on.
                </p>
              )}
            </div>
          </div>

          <ErrorBanner error={settings.error || switchError} onRetry={settings.reload} />

          {settings.loading ? (
            <PanelSkeleton panels={1} lines={2} />
          ) : (
            <div className="jd-switch-list">
              <label className={`jd-switch-item${savingSwitch ? ' disabled' : ''}`}>
                <input
                  type="checkbox"
                  checked={Boolean(jdSettings.job_descriptions_enabled)}
                  disabled={savingSwitch}
                  onChange={(e) => toggleSetting('job_descriptions_enabled', e.target.checked)}
                />
                Show job descriptions to employees
              </label>

              <label
                className={`jd-switch-item${savingSwitch || !jdSettings.job_descriptions_enabled ? ' disabled' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={Boolean(jdSettings.job_description_acceptance)}
                  disabled={savingSwitch || !jdSettings.job_descriptions_enabled}
                  onChange={(e) => toggleSetting('job_description_acceptance', e.target.checked)}
                />
                Ask employees to accept theirs
              </label>
            </div>
          )}
        </div>
      )}

      <div className="people-section">
        <h2>Designations</h2>

        <div className="jd-filters" role="group" aria-label="Filter designations">
          {filterChips.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`jd-filter-chip${activeFilter === key ? ' active' : ''}`}
              aria-pressed={activeFilter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {profileList.length > 0 && (
          <div className="toolbar">
            <SearchBox value={q} placeholder="Search designation, code, family, level or grade" immediate onChange={setQ} />
          </div>
        )}

        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Designation</th>
                <th>Code</th>
                <th>Job family</th>
                <th>Level</th>
                <th>Pay band</th>
                <th>Job description</th>
                <th className="right">Holders</th>
              </tr>
            </thead>
            <tbody>
              {profiles.loading ? (
                <TableSkeleton cols={7} />
              ) : shownProfiles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="center-note">
                    {profileList.length === 0 ? 'No designations yet.' : q ? `No designations match “${q}”.` : 'No designations match this filter.'}
                  </td>
                </tr>
              ) : (
                pagedProfiles.rows.map((p) => {
                  const statusInfo = jobDescriptionStatus(canWriteJD ? p : { ...p, draft_version: null })
                  return (
                    <tr
                      key={p.id}
                      className="clickable"
                      onClick={() => navigate(`/people/designations/${p.id}`)}
                      onMouseEnter={() => prefetch(['job-profile', orgId, p.id], ({ signal }) => getJobProfile(p.id, { signal }))}
                    >
                      <td>
                        <Link
                          to={`/people/designations/${p.id}`}
                          className="jd-cell-link"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {p.title}
                        </Link>
                        {p.status === 'retired' && (
                          <>
                            {' '}
                            <StatusBadge status="retired" label="Retired" />
                          </>
                        )}
                      </td>
                      <td className="mono">{p.job_code}</td>
                      <td>{p.job_family}</td>
                      <td>{p.job_level}</td>
                      <td>{p.pay_band?.grade_code || <span className="muted">—</span>}</td>
                      <td>
                        {statusInfo.tone === 'muted' ? (
                          <span className="muted">{statusInfo.label}</span>
                        ) : (
                          <StatusBadge status={statusInfo.tone} label={statusInfo.label} />
                        )}
                      </td>
                      <td className="right">{p.holder_count ?? 0}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        <Pager {...pagedProfiles.pagerProps} />
      </div>

      {canSeePayBands && (
        <div className="people-section">
          <h2>Pay bands</h2>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table-plain">
              <thead>
                <tr>
                  <th>Grade</th>
                  <th>Minimum (a year)</th>
                  <th>Midpoint</th>
                  <th>Maximum</th>
                </tr>
              </thead>
              <tbody>
                {bands.loading ? (
                  <TableSkeleton cols={4} />
                ) : bandList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="center-note">
                      No pay bands yet.
                    </td>
                  </tr>
                ) : (
                  bandList.map((b) => (
                    <tr key={b.id}>
                      <td className="mono">{b.grade_code}</td>
                      <td>{formatCurrency(b.minimum_annual, b.currency)}</td>
                      <td>{formatCurrency(b.midpoint_annual, b.currency)}</td>
                      <td>{formatCurrency(b.maximum_annual, b.currency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {dialog?.kind === 'profile' && (
        <FormDialog
          title="Add designation"
          onClose={() => setDialog(null)}
          onSubmit={submit}
          submitLabel="Add designation"
          saving={saving}
          error={error}
          wide={roleOptions.length > 0}
        >
          <Field label="Designation" required error={fieldErrors.title}>
            <input
              maxLength={255}
              value={form.title}
              onChange={set('title')}
              placeholder="e.g. Senior Developer"
              autoFocus
            />
          </Field>
          <div className="grid-2">
            <Field
              label="Code"
              required
              error={fieldErrors.job_code}
              hint="Filled in from the designation. You can change it."
            >
              <input className="upper" maxLength={50} value={form.job_code} onChange={set('job_code')} placeholder="SR_DEV" />
            </Field>
            <Field label="Job family" required error={fieldErrors.job_family}>
              <input maxLength={100} value={form.job_family} onChange={set('job_family')} placeholder="e.g. Engineering" />
            </Field>
            <Field label="Level" required error={fieldErrors.job_level}>
              <input maxLength={50} value={form.job_level} onChange={set('job_level')} placeholder="e.g. L3" />
            </Field>
            {canSeePayBands && (
              <Field label="Pay band" error={fieldErrors.pay_band_id}>
                <select value={form.pay_band_id} onChange={set('pay_band_id')}>
                  <option value="">None</option>
                  {bandList.map((b) => (
                    <option key={b.id} value={b.id}>{b.grade_code}</option>
                  ))}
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
                onChange={(default_role_codes) => setDialog({ ...dialog, form: { ...form, default_role_codes } })}
              />
            </Field>
          )}
        </FormDialog>
      )}

      {dialog?.kind === 'band' && (
        <FormDialog
          title="Add pay band"
          intro="Yearly salary in rupees."
          onClose={() => setDialog(null)}
          onSubmit={submit}
          submitLabel="Add pay band"
          saving={saving}
          error={error}
        >
          <Field
            label="Grade code"
            required
            error={fieldErrors.grade_code}
            hint="The next free grade. You can change it."
          >
            <input className="upper" maxLength={50} value={form.grade_code} onChange={set('grade_code')} placeholder="G3" autoFocus />
          </Field>
          <div className="grid-3">
            <Field label="Minimum" required error={fieldErrors.minimum_annual}>
              <input type="number" min="0" value={form.minimum_annual} onChange={set('minimum_annual')} />
            </Field>
            <Field label="Midpoint" required error={fieldErrors.midpoint_annual}>
              <input type="number" min="0" value={form.midpoint_annual} onChange={set('midpoint_annual')} />
            </Field>
            <Field label="Maximum" required error={fieldErrors.maximum_annual}>
              <input
                type="number"
                min={form.minimum_annual || 0}
                value={form.maximum_annual}
                onChange={set('maximum_annual')}
              />
            </Field>
          </div>
        </FormDialog>
      )}

      {showLinkByTitle && (
        <LinkByTitleDialog orgId={orgId} onClose={() => setShowLinkByTitle(false)} />
      )}

      {showImport && (
        <JobDescriptionImportDialog
          orgId={orgId}
          onClose={() => setShowImport(false)}
          onImported={() => setImportNotice('Imported.')}
        />
      )}
    </div>
  )
}
