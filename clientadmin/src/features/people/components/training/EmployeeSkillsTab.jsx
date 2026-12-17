import { useMemo, useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import {
  createResourcesFromUsers,
  removeResourceSkill,
  resources as fetchResources,
  setResourceSkill,
  skills as fetchSkills,
} from '@/features/management/api.js'
import {
  buildResourceSkillPayload,
  capacityEmploymentType,
  capacitySetupOutcome,
  jdSkillGapStatus,
  matchingCoursesForSkill,
  SKILL_LEVELS,
  skillGapsForWorker,
  skillLevelLabel,
  trainingSkillHints,
} from '@/features/management/skills.js'
import '@/features/management/skills.css'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import {
  createTrainingNeed,
  getAllTrainingCourses,
  getMyDirectReports,
  getWorkerSkillRequirements,
  getWorkerTraining,
} from '../../api.js'

const EMPTY_FORM = { skillId: '', level: '3', years_experience: '', valid_until: '' }

export default function EmployeeSkillsTab({ worker, workerId }) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()

  const canManageResources = hasAccess(user, ACCESS.manageResources)
  const canReadSkills = hasAccess(user, ACCESS.skills)
  const canReadTraining = hasAccess(user, ACCESS.training)
  const canManageTraining = hasAccess(user, ACCESS.manageTraining)
  const canReadJD = hasAccess(user, ACCESS.readJobDescriptions)

  const userId = worker?.user_id || null

  const resourceQ = useQuery(
    ['mgmt-resources', orgId, 'by-user', userId],
    ({ signal }) => fetchResources(orgId, { user_id: userId }, { signal }),
    { enabled: Boolean(orgId && userId) },
  )
  const skillsQ = useLookup(['management-skills', orgId], ({ signal }) => fetchSkills(orgId, {}, { signal }), {
    enabled: Boolean(orgId && canReadSkills),
  })
  const trainingQ = useQuery(
    ['worker-training', orgId, workerId],
    ({ signal }) => getWorkerTraining(workerId, { signal }),
    { enabled: Boolean(orgId && workerId && canReadTraining) },
  )
  const reqsQ = useQuery(
    ['worker-skill-requirements', orgId, 'worker', workerId],
    ({ signal }) => getWorkerSkillRequirements({ worker_id: workerId }, { signal }),
    { enabled: Boolean(orgId && workerId && canReadJD) },
  )
  const reportsQ = useQuery(
    ['my-direct-reports', orgId, user?.id],
    ({ signal }) => getMyDirectReports({ signal }),
    { enabled: Boolean(orgId && canReadTraining && !canManageTraining) },
  )
  const coursesQ = useQuery(
    ['training-courses', orgId, 'all-active'],
    ({ signal }) => getAllTrainingCourses(orgId, { status: 'active' }, { signal }),
    { enabled: Boolean(orgId && canReadTraining) },
  )

  const [form, setForm] = useState(EMPTY_FORM)
  const [problem, setProblem] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [needNotice, setNeedNotice] = useState('')

  const resourceList = resourceQ.data ?? []
  const resource = resourceList.find((r) => r.status === 'active') || resourceList[0] || null
  const catalogSkills = skillsQ.data ?? []
  const skillsByCode = useMemo(() => Object.fromEntries(catalogSkills.map((s) => [s.code, s])), [catalogSkills])

  const resourceSkills = resource?.skills || []
  const jdRequirements = useMemo(
    () => (reqsQ.data?.data ?? []).map((r) => ({ ...r, kind: 'skill' })),
    [reqsQ.data],
  )
  const [selectedCourseBySkill, setSelectedCourseBySkill] = useState({})

  // `GET /workers/me/direct-reports` answers a plain list.
  const isDirectReport = (reportsQ.data ?? []).some((r) => r.id === workerId)
  const canRaiseNeed = canManageTraining || isDirectReport

  const hints = useMemo(
    () =>
      canReadTraining
        ? trainingSkillHints({
            enrollments: trainingQ.data?.enrollments || [],
            skillsByCode,
            resourceSkills,
          })
        : [],
    [canReadTraining, trainingQ.data, skillsByCode, resourceSkills],
  )

  const gaps = useMemo(
    () => skillGapsForWorker({ requirements: jdRequirements, resourceSkills, skillsByCode }),
    [jdRequirements, resourceSkills, skillsByCode],
  )
  const gapByCode = useMemo(() => Object.fromEntries(gaps.map((g) => [g.skill_code, g])), [gaps])
  const activeCourses = coursesQ.data?.data ?? []

  if (!userId) {
    return (
      <div className="panel">
        <p className="muted" style={{ margin: 0 }}>
          This employee does not have a user login yet, so they cannot be set up for capacity planning or skill levels.
        </p>
      </div>
    )
  }

  if (resourceQ.loading && !resourceQ.data) {
    return <div className="panel"><TableSkeleton rows={3} cols={4} /></div>
  }

  const refreshResource = () => {
    invalidate(['mgmt-resources', orgId])
  }

  const setupResource = async () => {
    setBusy(true)
    setError(null)
    try {
      const today = new Date().toISOString().slice(0, 10)
      const res = await createResourcesFromUsers(orgId, {
        user_ids: [userId],
        effective_from: today,
        employment_type: capacityEmploymentType(worker?.employment_type),
      })
      const outcome = capacitySetupOutcome(res)
      setNeedNotice(outcome.added ? '' : `Not added to capacity planning: ${outcome.reason}.`)
      refreshResource()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const saveSkill = async (e) => {
    e.preventDefault()
    if (!form.skillId) {
      setProblem('Choose a skill.')
      return
    }
    const { body, problem: found } = buildResourceSkillPayload(form)
    setProblem(found || '')
    if (found) return
    setBusy(true)
    setError(null)
    try {
      await setResourceSkill(orgId, resource.id, form.skillId, body)
      setForm(EMPTY_FORM)
      refreshResource()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const removeSkill = async (skillId) => {
    if (!skillId) return
    setBusy(true)
    setError(null)
    try {
      await removeResourceSkill(orgId, resource.id, skillId)
      refreshResource()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const raiseGapNeed = async (gap, course) => {
    setBusy(true)
    setError(null)
    setNeedNotice('')
    try {
      await createTrainingNeed({
        worker_id: workerId,
        course_id: course.id,
        source: 'job_requirement',
        priority: gap.required === false ? 'low' : 'medium',
        note: gap.min_level
          ? `Job description requires ${gap.skill_name} at level ${gap.min_level}.`
          : `Job description requires ${gap.skill_name}.`,
      })
      setNeedNotice(`Raised training need for ${course.title}.`)
      invalidate(['training-needs', orgId])
      invalidate(['worker-training', orgId, workerId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const editExisting = (held) => {
    const meta = skillsByCode[held.code]
    if (!meta) return
    setForm({
      skillId: meta.id,
      level: String(held.level),
      years_experience: held.years_experience == null ? '' : String(held.years_experience),
      valid_until: held.valid_until || '',
    })
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <ErrorBanner error={error || resourceQ.error || skillsQ.error} onRetry={resourceQ.refetch} />
      {needNotice && <div className="alert info">{needNotice}</div>}

      {!resource ? (
        <div className="panel">
          <p className="muted" style={{ margin: '0 0 12px' }}>
            Not set up for capacity planning yet. Skill levels are kept on the person's capacity planning record.
          </p>
          {canManageResources && (
            <button type="button" className="btn" disabled={busy} onClick={setupResource}>
              Set up for capacity planning
            </button>
          )}
        </div>
      ) : (
        <div className="panel">
          <div className="panel-head"><h2>Recorded skill levels</h2></div>
          {resourceSkills.length === 0 ? (
            <p className="muted small">No skills recorded for this employee yet.</p>
          ) : (
            <div className="table-wrap" style={{ marginBottom: canManageResources ? 16 : 0 }}>
              <table>
                <thead>
                  <tr>
                    <th>Skill</th>
                    <th>Level</th>
                    <th>Years</th>
                    <th>Valid until</th>
                    <th>Job requirement</th>
                    {canManageResources && <th />}
                  </tr>
                </thead>
                <tbody>
                  {resourceSkills.map((row) => {
                    const meta = skillsByCode[row.code]
                    const jdReq = jdRequirements.find((r) => r.kind === 'skill' && r.skill_code === row.code)
                    const gapInfo = jdReq ? jdSkillGapStatus(jdReq, row.level) : null
                    return (
                      <tr key={row.code}>
                        <td>
                          <strong>{meta?.name || row.code}</strong>
                          <div className="muted small">{row.code}{meta?.category ? ` · ${meta.category}` : ''}</div>
                        </td>
                        <td><StatusBadge status="active" label={skillLevelLabel(row.level, { short: true })} /></td>
                        <td>{row.years_experience != null ? `${row.years_experience} yr` : '—'}</td>
                        <td>{row.valid_until ? formatDate(row.valid_until) : '—'}</td>
                        <td>
                          {gapInfo ? (
                            <span className={gapInfo.isGap ? 'sk-gap-note' : 'sk-ok-note'}>
                              {gapInfo.label}
                            </span>
                          ) : '—'}
                        </td>
                        {canManageResources && (
                          <td style={{ textAlign: 'right' }}>
                            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                              {meta && (
                                <>
                                  <button type="button" className="btn secondary small-btn" onClick={() => editExisting(row)}>
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="btn secondary small-btn"
                                    disabled={busy}
                                    onClick={() => removeSkill(meta.id)}
                                  >
                                    Remove
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {canManageResources && (
            <form onSubmit={saveSkill} style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <h3 style={{ fontSize: 14, margin: '0 0 10px' }}>Set skill level</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label htmlFor="emp-sk-id">Skill</label>
                  <SearchableSelect
                    id="emp-sk-id"
                    value={form.skillId}
                    onChange={(e) => setForm((f) => ({ ...f, skillId: e.target.value }))}
                    placeholder="Choose a skill…"
                    options={catalogSkills.map((s) => ({ value: s.id, label: `${s.name} (${s.code})` }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="emp-sk-lvl">Level</label>
                  <select id="emp-sk-lvl" value={form.level} onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))}>
                    {SKILL_LEVELS.map(([n, label]) => <option key={n} value={n}>{n} · {label}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="emp-sk-yrs">Years (optional)</label>
                  <input
                    id="emp-sk-yrs"
                    type="number"
                    min="0"
                    max="99"
                    step="0.5"
                    value={form.years_experience}
                    onChange={(e) => setForm((f) => ({ ...f, years_experience: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="emp-sk-valid">Valid until (optional)</label>
                  <input
                    id="emp-sk-valid"
                    type="date"
                    value={form.valid_until}
                    onChange={(e) => setForm((f) => ({ ...f, valid_until: e.target.value }))}
                  />
                </div>
              </div>
              {problem && <div className="field-error" role="alert" style={{ marginBottom: 8 }}>{problem}</div>}
              <button type="submit" className="btn small-btn" disabled={busy}>Save skill level</button>
            </form>
          )}
        </div>
      )}

      {gaps.length > 0 && (
        <div className="panel">
          <div className="panel-head"><h2>Job description skill gaps</h2></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Required skill</th>
                  <th>Requirement</th>
                  <th>Status</th>
                  {canRaiseNeed && <th />}
                </tr>
              </thead>
              <tbody>
                {gaps.map((g) => {
                  const matches = canRaiseNeed ? matchingCoursesForSkill(activeCourses, g.skill_code) : []
                  const chosenId = selectedCourseBySkill[g.skill_code] || matches[0]?.id
                  const chosenCourse = matches.find((c) => c.id === chosenId) || matches[0]
                  return (
                    <tr key={`${g.skill_code}-${g.text}`}>
                      <td>
                        <strong>{g.skill_name}</strong>
                        <div className="muted small">{g.skill_code}</div>
                      </td>
                      <td>
                        {g.text}
                        {g.min_level ? <div className="muted small">At least level {g.min_level}</div> : null}
                      </td>
                      <td><StatusBadge status="expiring" label={g.gap_text} /></td>
                      {canRaiseNeed && (
                        <td style={{ textAlign: 'right' }}>
                          {matches.length > 0 ? (
                            <div className="row-actions" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                              {matches.length > 1 && (
                                <select
                                  aria-label={`Course for ${g.skill_name}`}
                                  value={chosenCourse.id}
                                  onChange={(e) =>
                                    setSelectedCourseBySkill((prev) => ({ ...prev, [g.skill_code]: e.target.value }))
                                  }
                                >
                                  {matches.map((c) => (
                                    <option key={c.id} value={c.id}>{c.code} · {c.title}</option>
                                  ))}
                                </select>
                              )}
                              <button
                                type="button"
                                className="btn secondary small-btn"
                                disabled={busy}
                                onClick={() => raiseGapNeed(g, chosenCourse)}
                              >
                                Raise training need ({chosenCourse.code})
                              </button>
                            </div>
                          ) : (
                            <span className="muted small">No course tagged with this skill</span>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {canReadTraining && hints.length > 0 && (
        <div className="panel">
          <div className="panel-head"><h2>Completed training hints</h2></div>
          <ul className="sk-hint-list">
            {hints.map((h) => (
              <li key={`${h.course_code}-${h.skill_code}`}>
                Completed <strong>{h.course_title}</strong> ({h.course_code}), which builds{' '}
                <strong>{h.skill_name}</strong>
                {h.current_level != null
                  ? ` (currently ${skillLevelLabel(h.current_level, { short: true })})`
                  : gapByCode[h.skill_code]
                    ? ' (not recorded yet)'
                    : ''}
                .
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
