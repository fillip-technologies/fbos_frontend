import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import '@/features/people/people.css'
import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  getRequisitions,
  createRequisition,
  getPositions,
  getCandidates,
  getJobProfiles,
  getJobDescriptionSettings,
  getPublishedJobDescription,
} from '../api.js'
import { formatDate, statusLabel, toList } from '../utils.js'
import { jobDescriptionText } from '../jobDescriptions.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import FormDialog from '../components/FormDialog.jsx'
import Field from '../components/Field.jsx'
import CandidateDialog from '../components/CandidateDialog.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

const EMPTY_FORM = {
  title: '',
  department: '',
  position_id: '',
  openings_count: 1,
  job_description: '',
}

export default function RecruitmentJobs() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageRecruitment)
  const [tab, setTab] = useState('requisitions')
  const [candidates, setCandidates] = useState([])
  const [search, setSearch] = useState('')
  const [jobStatus, setJobStatus] = useState('')
  const [candidateOpen, setCandidateOpen] = useState(false)
  const [requisitions, setRequisitions] = useState([])
  const [positions, setPositions] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [fillingJd, setFillingJd] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const profilesQuery = useLookup(
    ['job-profiles', orgId],
    ({ signal }) => getJobProfiles({ signal }),
    { enabled: Boolean(orgId && canManage) },
  )
  const jdSettingsQuery = useQuery(
    ['job-description-settings', orgId],
    ({ signal }) => getJobDescriptionSettings({ signal }),
    { enabled: Boolean(orgId && canManage) },
  )
  const profileById = useMemo(
    () => Object.fromEntries(toList(profilesQuery.data).map((p) => [p.id, p])),
    [profilesQuery.data],
  )
  const jdEnabled = Boolean(!jdSettingsQuery.error && jdSettingsQuery.data?.job_descriptions_enabled)
  const selectedSeat = positions.find((p) => p.id === form.position_id) || null
  const seatProfile = selectedSeat?.job_profile_id ? profileById[selectedSeat.job_profile_id] || null : null

  const loadData = async () => {
    try {
      setLoading(true)
      setLoadError(null)
      const [reqRes, posRes, candRes] = await Promise.all([getRequisitions(), getPositions(), getCandidates()])
      setCandidates(toList(candRes))
      setRequisitions(toList(reqRes))
      setPositions(toList(posRes))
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
    setForm(EMPTY_FORM)
    setError(null)
    setModalOpen(true)
  }

  const fillFromDesignation = async () => {
    if (!seatProfile) return
    setFillingJd(true)
    setError(null)
    try {
      const jd = await getPublishedJobDescription(seatProfile.id)
      setForm((prev) => ({ ...prev, job_description: jobDescriptionText(jd, seatProfile.title) }))
    } catch (err) {
      setError(err)
    } finally {
      setFillingJd(false)
    }
  }

  const handleCreate = async (e) => {
    e.preventDefault()
    try {
      setSaving(true)
      setError(null)
      await createRequisition({
        ...form,
        title: form.title.trim(),
        department: form.department.trim() || null,
        position_id: form.position_id || null,
        openings_count: Number(form.openings_count),
        job_description: form.job_description.trim() || null,
      })
      setModalOpen(false)
      loadData()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const openings = requisitions.reduce((sum, r) => sum + Number(r.openings_count || 0), 0)
  const filled = requisitions.reduce((sum, r) => sum + Number(r.filled_count || 0), 0)
  const jobStatuses = [...new Set(requisitions.map((r) => r.status).filter(Boolean))]
  const shownJobs = requisitions.filter((r) => !jobStatus || r.status === jobStatus)
  const pagedShownJobs = usePageSlice(shownJobs)
  const candidateQuery = search.trim().toLowerCase()
  const shownCandidates = candidates.filter((c) =>
    !candidateQuery || `${c.first_name} ${c.last_name} ${c.email} ${(c.tags || []).join(' ')}`.toLowerCase().includes(candidateQuery))
  const pagedCandidates = usePageSlice(shownCandidates)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Recruitment</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Job requisitions, candidates and the hiring pipeline. Open a job to move candidates through interviews and offers.
          </p>
        </div>
        {canManage && (
          tab === 'requisitions' ? (
            <button type="button" className="btn" onClick={openForm}>+ Open requisition</button>
          ) : (
            <button type="button" className="btn" onClick={() => setCandidateOpen(true)}>+ Add candidate</button>
          )
        )}
      </div>

      <ErrorBanner error={loadError} onRetry={loadData} />

      {!loading && (
        <div className="rec-stats">
          <div className="rec-stat"><span className="stat-label">Jobs</span><strong>{requisitions.length}</strong></div>
          <div className="rec-stat"><span className="stat-label">Openings</span><strong>{openings}</strong></div>
          <div className="rec-stat"><span className="stat-label">Filled</span><strong>{filled}</strong></div>
          <div className="rec-stat"><span className="stat-label">Still to hire</span><strong>{Math.max(0, openings - filled)}</strong></div>
          <div className="rec-stat"><span className="stat-label">Candidates</span><strong>{candidates.length}</strong></div>
        </div>
      )}

      <div className="tab-bar" role="tablist">
        {['requisitions', 'candidates'].map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
            {t === 'requisitions' ? `Jobs (${requisitions.length})` : `Candidates (${candidates.length})`}
          </button>
        ))}
      </div>

      {tab === 'candidates' && (
        <>
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <div style={{ padding: 12 }}>
            <input type="search" placeholder="Search by name, email or tag" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <table className="table-plain">
            <thead>
              <tr><th>Name</th><th>Email</th><th>Phone</th><th>Source</th><th>Tags</th><th>Added</th></tr>
            </thead>
            <tbody>
              {(() => {
                const rows = pagedCandidates.rows
                if (loading) return <TableSkeleton cols={6} rows={4} />
                if (shownCandidates.length === 0) return <tr><td colSpan={6} className="center-note">No candidates yet. Use “+ Add candidate” to build your talent pool.</td></tr>
                return rows.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.first_name} {c.last_name}</strong></td>
                    <td>{c.email}</td>
                    <td>{c.phone || <span className="muted">—</span>}</td>
                    <td style={{ textTransform: 'capitalize' }}>{statusLabel(c.source) || <span className="muted">—</span>}</td>
                    <td>{(c.tags || []).join(', ') || <span className="muted">—</span>}</td>
                    <td className="muted small">{formatDate(c.created_at)}</td>
                  </tr>
                ))
              })()}
            </tbody>
          </table>
        </div>
        <Pager {...pagedCandidates.pagerProps} />
        </>
      )}

      {candidateOpen && (
        <CandidateDialog
          onClose={() => setCandidateOpen(false)}
          onCreated={() => { setCandidateOpen(false); loadData() }}
        />
      )}

      {tab === 'requisitions' && jobStatuses.length > 1 && (
        <div className="toolbar">
          <select value={jobStatus} onChange={(e) => setJobStatus(e.target.value)} aria-label="Filter jobs by status">
            <option value="">All jobs</option>
            {jobStatuses.map((st) => <option key={st} value={st}>{statusLabel(st)}</option>)}
          </select>
        </div>
      )}

      {tab === 'requisitions' && <>
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table-plain">
          <thead>
            <tr>
              <th>Code</th>
              <th>Job title</th>
              <th>Department</th>
              <th>Hired so far</th>
              <th>Status</th>
              <th>Opened</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={6} rows={4} />
            ) : requisitions.length === 0 ? (
              <tr><td colSpan={6} className="center-note">{requisitions.length === 0 ? 'No jobs yet. Use “+ Open requisition” to start hiring.' : 'No jobs with this status.'}</td></tr>
            ) : (
              pagedShownJobs.rows.map((req) => (
                <tr key={req.id}>
                  <td className="mono"><Link to={`/people/jobs/${req.id}`}>{req.requisition_code}</Link></td>
                  <td><Link to={`/people/jobs/${req.id}`}><strong>{req.title}</strong></Link></td>
                  <td>{req.department || <span className="muted">—</span>}</td>
                  <td>
                    <div className="rec-progress" title={`${req.filled_count} of ${req.openings_count} filled`}>
                      <span style={{ width: `${Math.min(100, Math.round((Number(req.filled_count || 0) / Math.max(1, Number(req.openings_count || 1))) * 100))}%` }} />
                    </div>
                    <span className="muted small">{req.filled_count} of {req.openings_count}</span>
                  </td>
                  <td><StatusBadge status={req.status} label={statusLabel(req.status)} /></td>
                  <td className="muted small">{formatDate(req.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...pagedShownJobs.pagerProps} />
      </>}

      {modalOpen && (
        <FormDialog
          title="Open a requisition"
          intro="Describe the role you are hiring for. Link it to a position seat so the seat is marked filled when someone is hired."
          onClose={() => setModalOpen(false)}
          onSubmit={handleCreate}
          submitLabel="Open requisition"
          savingLabel="Opening..."
          saving={saving}
          error={error}
          wide
        >
          <Field label="Job title" required error={fieldErrors.title}>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Senior Backend Engineer"
              autoFocus
            />
          </Field>
          <div className="grid-2">
            <Field label="Department" error={fieldErrors.department}>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="e.g. Engineering"
              />
            </Field>
            <Field label="Openings" required error={fieldErrors.openings_count}>
              <input
                type="number"
                min="1"
                value={form.openings_count}
                onChange={(e) => setForm({ ...form, openings_count: e.target.value })}
              />
            </Field>
          </div>
          <Field
            label="Position seat"
            hint="Optional. Leave empty to keep the requisition as a draft without a seat."
            error={fieldErrors.position_id}
          >
            <select value={form.position_id} onChange={(e) => setForm({ ...form, position_id: e.target.value })}>
              <option value="">No position seat</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.position_code} - {p.title} ({statusLabel(p.hiring_status)})
                </option>
              ))}
            </select>
          </Field>
          {seatProfile?.published_version != null && (
            <div style={{ marginBottom: 12 }}>
              <button
                type="button"
                className="btn secondary small-btn"
                onClick={fillFromDesignation}
                disabled={fillingJd || saving}
                aria-busy={fillingJd}
              >
                Fill from the job description of {seatProfile.title}
              </button>
            </div>
          )}
          <Field
            label="Job description"
            hint={
              !form.job_description.trim() && jdEnabled && seatProfile?.published_version != null
                ? `Left empty, it is filled from the job description of ${seatProfile.title} v${seatProfile.published_version} when saved.`
                : undefined
            }
            error={fieldErrors.job_description}
          >
            <textarea
              rows={6}
              value={form.job_description}
              onChange={(e) => setForm({ ...form, job_description: e.target.value })}
              placeholder="Summary, responsibilities, and requirements for candidates"
            />
          </Field>
        </FormDialog>
      )}
    </div>
  )
}
