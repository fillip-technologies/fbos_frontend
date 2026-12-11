import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import '@/features/people/people.css'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  applyCandidate,
  getApplications,
  getCandidates,
  getJobDescription,
  getJobProfiles,
  getRequisition,
  updateRequisition,
} from '../api.js'
import { formatDate, statusLabel, toItem, toList } from '../utils.js'
import '../jobDescriptions.css'
import { requirementKindLabel } from '../jobDescriptions.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import RecordTasks from '@/features/sales/components/RecordTasks.jsx'
import ApplicationDialog, { STAGES } from '../components/ApplicationDialog.jsx'
import CandidateDialog from '../components/CandidateDialog.jsx'
import FormDialog from '../components/FormDialog.jsx'
import Field from '../components/Field.jsx'

// One job: its hiring pipeline, one column per stage.
export default function RequisitionDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageRecruitment)
  const [requisition, setRequisition] = useState(null)
  const [applications, setApplications] = useState([])
  const [candidates, setCandidates] = useState([])
  const [loadError, setLoadError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null) // application being viewed
  const [applyOpen, setApplyOpen] = useState(false)
  const [newCandidateOpen, setNewCandidateOpen] = useState(false)
  const [candidateId, setCandidateId] = useState('')
  const [saving, setSaving] = useState(false)
  const [applyError, setApplyError] = useState(null)
  const [editJdOpen, setEditJdOpen] = useState(false)
  const [editJdText, setEditJdText] = useState('')
  const [savingJd, setSavingJd] = useState(false)
  const [jdError, setJdError] = useState(null)
  const fieldErrors = getFieldErrors(applyError)
  const jdFieldErrors = getFieldErrors(jdError)

  const profilesQuery = useLookup(
    ['job-profiles', orgId],
    ({ signal }) => getJobProfiles({ signal }),
    { enabled: Boolean(orgId) },
  )
  const profileById = useMemo(
    () => Object.fromEntries(toList(profilesQuery.data).map((p) => [p.id, p])),
    [profilesQuery.data],
  )
  const jdQuery = useQuery(
    ['job-description', orgId, requisition?.job_description_id],
    ({ signal }) => getJobDescription(requisition.job_description_id, { signal }),
    { enabled: Boolean(orgId && requisition?.job_description_id) },
  )
  const canOpenDesignations = hasAccess(user, ACCESS.designations)

  const load = async () => {
    try {
      setLoadError(null)
      const [req, apps, cands] = await Promise.all([
        getRequisition(id),
        getApplications({ requisition_id: id }),
        getCandidates(),
      ])
      setRequisition(toItem(req))
      setApplications(toList(apps))
      setCandidates(toList(cands))
    } catch (err) {
      setLoadError(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [id])

  const byId = useMemo(() => new Map(candidates.map((c) => [c.id, c])), [candidates])
  const applied = useMemo(() => new Set(applications.map((a) => a.candidate_id)), [applications])
  const available = candidates.filter((c) => !applied.has(c.id))
  const nameOf = (cid) => {
    const c = byId.get(cid)
    return c ? `${c.first_name} ${c.last_name}` : 'Unknown candidate'
  }
  const initials = (cid) => nameOf(cid).split(' ').map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  const daysAgo = (when) => {
    const d = Math.floor((Date.now() - new Date(when).getTime()) / 86400000)
    return Number.isFinite(d) && d >= 0 ? (d === 0 ? 'today' : `${d}d ago`) : ''
  }
  // Keep the open dialog pointing at fresh data after a stage change.
  const current = selected && applications.find((a) => a.id === selected)

  const apply = async (e) => {
    e.preventDefault()
    try {
      setSaving(true)
      setApplyError(null)
      await applyCandidate({ candidate_id: candidateId, requisition_id: id })
      setApplyOpen(false)
      setCandidateId('')
      load()
    } catch (err) {
      setApplyError(err)
    } finally {
      setSaving(false)
    }
  }

  const openEditJd = () => {
    setEditJdText(requisition?.job_description || '')
    setJdError(null)
    setEditJdOpen(true)
  }

  const saveEditJd = async (e) => {
    e.preventDefault()
    try {
      setSavingJd(true)
      setJdError(null)
      await updateRequisition(id, { job_description: editJdText.trim() || null })
      setEditJdOpen(false)
      load()
    } catch (err) {
      setJdError(err)
    } finally {
      setSavingJd(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <p className="muted small" style={{ margin: 0 }}><Link to="/people/jobs">← Recruitment</Link></p>
          <h1>{requisition?.title || 'Job'}</h1>
          {requisition && (
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              <span className="mono">{requisition.requisition_code}</span>
              {requisition.department && <> · {requisition.department}</>}
              {' · '}{requisition.filled_count} of {requisition.openings_count} filled · opened {formatDate(requisition.created_at)}{' '}
              <StatusBadge status={requisition.status} label={statusLabel(requisition.status)} />
            </p>
          )}
        </div>
        {canManage && (
          <button type="button" className="btn" onClick={() => { setApplyError(null); setApplyOpen(true) }}>
            + Add candidate
          </button>
        )}
      </div>

      <ErrorBanner error={loadError} onRetry={load} />
      {loading && <PanelSkeleton panels={1} lines={4} />}

      {!loading && requisition && (
        <ol className="rec-funnel" aria-label="Candidates at each stage">
          {STAGES.map((stage) => (
            <li key={stage} data-stage={stage}>
              <strong>{applications.filter((a) => a.current_stage === stage).length}</strong>
              <span>{stage}</span>
            </li>
          ))}
        </ol>
      )}

      {!loading && requisition && (
        <div className="board rec-board">
          {STAGES.map((stage) => {
            const cards = applications.filter((a) => a.current_stage === stage)
            return (
              <div className="board-column" data-stage={stage} key={stage}>
                <div className="board-column-head">
                  <span style={{ textTransform: 'capitalize' }}>{stage}</span>
                  <span className="count">{cards.length}</span>
                </div>
                <div className="board-cards">
                  {cards.length === 0 && <div className="board-empty muted small">No one at this stage</div>}
                  {cards.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="panel rec-card"
                      onClick={() => setSelected(a.id)}
                    >
                      <span className="rec-avatar" aria-hidden="true">{initials(a.candidate_id)}</span>
                      <span className="rec-card-text">
                        <strong>{nameOf(a.candidate_id)}</strong>
                        <span className="muted small">{byId.get(a.candidate_id)?.email}</span>
                        <span className="muted small">Applied {formatDate(a.applied_at)} {daysAgo(a.applied_at) && <>· {daysAgo(a.applied_at)}</>}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {!loading && requisition && (
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="jd-section-head">
            <h2 style={{ margin: 0, fontSize: 16 }}>Job description</h2>
            {canManage && (
              <button type="button" className="btn secondary small-btn" onClick={openEditJd}>
                Edit
              </button>
            )}
          </div>

          {requisition.job_description ? (
            <p className="jd-purpose">{requisition.job_description}</p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>No job description written.</p>
          )}

          {requisition.job_description_id && jdQuery.data && (() => {
            const jd = jdQuery.data
            const sourceProfile = profileById[jd.job_profile_id]
            const reqs = jd.requirements || []
            return (
              <div className="jd-section" style={{ marginTop: 16 }}>
                <p className="muted small" style={{ margin: '0 0 10px' }}>
                  From the job description of{' '}
                  {canOpenDesignations ? (
                    <Link to={`/people/designations/${jd.job_profile_id}`}>
                      {sourceProfile?.title || 'designation'}
                    </Link>
                  ) : (
                    sourceProfile?.title || 'designation'
                  )}{' '}
                  v{jd.version}
                </p>
                {reqs.length > 0 && (
                  <>
                    <h3>Requirements</h3>
                    <ul className="jd-list">
                      {reqs.map((q, idx) => {
                        const years = q.years != null ? `${q.years} ${Number(q.years) === 1 ? 'year' : 'years'}` : null
                        const meta = [
                          requirementKindLabel(q.kind),
                          years,
                          q.required === false ? 'Nice to have' : 'Required',
                        ].filter(Boolean).join(' · ')
                        return (
                          <li key={`${q.kind}-${idx}`} className="jd-req">
                            <p className="jd-req-text">{q.text}</p>
                            <div className="muted small">{meta}</div>
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
              </div>
            )
          })()}
        </div>
      )}

      {!loading && requisition && hasAccess(user, ACCESS.tasks) && orgId && (
        <div style={{ marginTop: 16 }}>
          <RecordTasks
            orgId={orgId}
            subjectType="people.requisition"
            subjectId={requisition.id}
            openOnly
            title="Open tasks"
            emptyText="No open tasks linked to this job opening."
          />
        </div>
      )}

      {current && (
        <ApplicationDialog
          application={current}
          candidate={byId.get(current.candidate_id)}
          requisition={requisition}
          canManage={canManage}
          onClose={() => setSelected(null)}
          onChanged={load}
        />
      )}

      {applyOpen && (
        <FormDialog
          title="Add candidate to this job"
          intro="Pick someone from the talent pool, or add a new candidate."
          onClose={() => setApplyOpen(false)}
          onSubmit={apply}
          submitLabel="Add to pipeline"
          savingLabel="Adding..."
          saving={saving}
          error={applyError}
        >
          <Field label="Candidate" required error={fieldErrors.candidate_id}>
            <select value={candidateId} onChange={(e) => setCandidateId(e.target.value)}>
              <option value="">Choose a candidate</option>
              {available.map((c) => (
                <option key={c.id} value={c.id}>{c.first_name} {c.last_name} ({c.email})</option>
              ))}
            </select>
          </Field>
          <button type="button" className="link-btn" onClick={() => setNewCandidateOpen(true)}>
            Candidate not listed? Add a new one
          </button>
        </FormDialog>
      )}

      {newCandidateOpen && (
        <CandidateDialog
          onClose={() => setNewCandidateOpen(false)}
          onCreated={async (candidate) => {
            setNewCandidateOpen(false)
            await load()
            setCandidateId(candidate.id)
          }}
        />
      )}

      {editJdOpen && (
        <FormDialog
          title="Edit job description"
          onClose={() => setEditJdOpen(false)}
          onSubmit={saveEditJd}
          saving={savingJd}
          error={jdError}
          wide
        >
          <Field label="Job description" error={jdFieldErrors.job_description}>
            <textarea
              rows={8}
              value={editJdText}
              onChange={(e) => setEditJdText(e.target.value)}
              placeholder="Summary, responsibilities, and requirements for candidates"
              autoFocus
            />
          </Field>
        </FormDialog>
      )}
    </div>
  )
}
