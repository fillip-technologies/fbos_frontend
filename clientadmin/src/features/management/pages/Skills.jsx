import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { orgUnitsApi } from '@/features/org-units/api.js'
import {
  createTrainingNeed,
  getAllTrainingCourses,
  getAllWorkers,
  getMyDirectReports,
  getWorkerSkillRequirements,
} from '@/features/people/api.js'
import { workerDisplayName } from '@/features/people/utils.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { searchRows } from '@/shared/utils/search.js'
import {
  createResourcesFromUsers,
  createSkill,
  resources as fetchResources,
  skills as fetchSkills,
  updateSkill,
} from '../api.js'
import {
  buildSkillPayload,
  buildSkillsMatrix,
  capacityEmploymentType,
  capacitySetupOutcome,
  matchingCoursesForSkill,
  skillCategories,
  skillLevelLabel,
} from '../skills.js'
import '../skills.css'

const TABS = [
  ['catalogue', 'Catalogue'],
  ['matrix', 'Matrix'],
]

function SkillDialog({ orgId, skill, onClose, onSaved }) {
  const isEdit = Boolean(skill)
  const [form, setForm] = useState({
    code: skill?.code || '',
    name: skill?.name || '',
    category: skill?.category || '',
  })
  const [problem, setProblem] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const { body, problem: found } = buildSkillPayload(form, { isEdit })
    setProblem(found || '')
    if (found) return
    setBusy(true)
    setError(null)
    try {
      const saved = isEdit ? await updateSkill(orgId, skill.id, body) : await createSkill(orgId, body)
      onSaved(saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={isEdit ? `Edit skill · ${skill.code}` : 'New skill'} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field">
          <label htmlFor="sk-code">Code</label>
          <input
            id="sk-code"
            value={form.code}
            maxLength={100}
            disabled={isEdit}
            placeholder="e.g. PY, AWS_SEC"
            onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
          />
        </div>
        <div className="field">
          <label htmlFor="sk-name">Name</label>
          <input
            id="sk-name"
            value={form.name}
            maxLength={255}
            placeholder="e.g. Python backend"
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </div>
        <div className="field">
          <label htmlFor="sk-cat">Category</label>
          <input
            id="sk-cat"
            value={form.category}
            maxLength={100}
            placeholder="e.g. Engineering, Compliance, Soft skills"
            onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
          />
        </div>
        {problem && <div className="field-error" role="alert" style={{ marginBottom: 8 }}>{problem}</div>}
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
            {isEdit ? 'Save changes' : 'Add skill'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export default function Skills() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManageSkills = hasAccess(user, ACCESS.manageSkills)
  const canReadResources = hasAccess(user, ACCESS.resources)
  const canManageResources = hasAccess(user, ACCESS.manageResources)
  const canReadPeople = hasAccess(user, ACCESS.people)
  const canReadUnits = hasAccess(user, ACCESS.orgUnits)
  const canReadJDReqs = hasAccess(user, ACCESS.readJobDescriptions)
  const canReadTraining = hasAccess(user, ACCESS.training)
  const canManageTraining = hasAccess(user, ACCESS.manageTraining)

  const [params, setParams] = useSearchParams()
  const wanted = params.get('tab')
  const tab = TABS.some(([k]) => k === wanted) ? wanted : 'catalogue'
  const setTab = (next) => setParams(next === 'catalogue' ? {} : { tab: next }, { replace: true })

  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [unitId, setUnitId] = useState('')
  const [dialogSkill, setDialogSkill] = useState(null) // null | { skill }
  const [needCell, setNeedCell] = useState(null) // null | { workerId, workerName, skill, minLevel, matchedCourses }
  const [selectedCourseId, setSelectedCourseId] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState('')

  const skillsQ = useQuery(['management-skills', orgId], ({ signal }) => fetchSkills(orgId, {}, { signal }), {
    enabled: Boolean(orgId),
  })
  const unitsQ = useLookup(['org-units', orgId, 'all'], ({ signal }) => orgUnitsApi.listAll(orgId, { signal }), {
    enabled: Boolean(orgId && canReadUnits),
  })
  const resourcesQ = useQuery(
    ['mgmt-resources', orgId, 'skills-matrix', unitId],
    ({ signal }) => fetchResources(orgId, { unit_id: unitId, status: 'active' }, { signal }),
    { enabled: Boolean(orgId && tab === 'matrix' && unitId && canReadResources) },
  )
  const workersQ = useQuery(
    ['workers', orgId, 'skills-matrix', unitId],
    ({ signal }) => getAllWorkers(orgId, { unit_id: unitId, status: 'active' }, { signal }),
    { enabled: Boolean(orgId && tab === 'matrix' && unitId && canReadPeople) },
  )
  const reqsQ = useQuery(
    ['worker-skill-requirements', orgId, unitId],
    ({ signal }) => getWorkerSkillRequirements({ unit_id: unitId }, { signal }),
    { enabled: Boolean(orgId && tab === 'matrix' && unitId && canReadJDReqs) },
  )
  const coursesQ = useQuery(
    ['training-courses', orgId, 'all-active'],
    ({ signal }) => getAllTrainingCourses(orgId, { status: 'active' }, { signal }),
    { enabled: Boolean(orgId && tab === 'matrix' && canReadTraining) },
  )
  const reportsQ = useQuery(
    ['my-direct-reports', orgId, user?.id],
    ({ signal }) => getMyDirectReports({ signal }),
    { enabled: Boolean(orgId && tab === 'matrix' && canReadTraining && !canManageTraining) },
  )

  const allSkills = useMemo(
    () => [...(skillsQ.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [skillsQ.data],
  )
  const categories = useMemo(() => skillCategories(allSkills), [allSkills])
  const activeUnits = useMemo(
    () => (unitsQ.data ?? []).filter((u) => u.status !== 'inactive').sort((a, b) => a.name.localeCompare(b.name)),
    [unitsQ.data],
  )

  const filteredCatalogue = useMemo(() => {
    const byCat = allSkills.filter((s) => !cat || s.category === cat)
    return searchRows(byCat, q, [(s) => s.code, (s) => s.name, (s) => s.category])
  }, [allSkills, cat, q])
  const cataloguePaging = usePageSlice(filteredCatalogue, `${tab}-${cat}-${q}`)

  const matrix = useMemo(
    () =>
      buildSkillsMatrix({
        skills: allSkills,
        resources: resourcesQ.data ?? [],
        workers: workersQ.data?.data ?? [],
        requirements: reqsQ.data?.data ?? [],
        category: cat,
      }),
    [allSkills, resourcesQ.data, workersQ.data, reqsQ.data, cat],
  )

  const activeCourses = coursesQ.data?.data ?? []
  const directReportIds = useMemo(() => new Set((reportsQ.data ?? []).map((r) => r.id)), [reportsQ.data])

  const setupResource = async (worker) => {
    if (!worker?.user_id) return
    setBusyId(worker.id)
    setActionError(null)
    setNotice('')
    try {
      const today = new Date().toISOString().slice(0, 10)
      const res = await createResourcesFromUsers(orgId, {
        user_ids: [worker.user_id],
        effective_from: today,
        employment_type: capacityEmploymentType(worker.employment_type),
      })
      const outcome = capacitySetupOutcome(res)
      setNotice(
        outcome.added
          ? `Added ${workerDisplayName(worker)} to capacity planning.`
          : `${workerDisplayName(worker)} was not added: ${outcome.reason}.`,
      )
      invalidate(['mgmt-resources', orgId])
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  const openRaiseNeed = (row, col, req) => {
    const matches = matchingCoursesForSkill(activeCourses, col.code)
    if (matches.length === 0) return
    setSelectedCourseId(matches[0].id)
    setNeedCell({
      workerId: row.worker?.id || req?.worker_id,
      workerName: row.name,
      skill: col,
      minLevel: req?.min_level,
      matchedCourses: matches,
    })
  }

  const submitNeed = async (e) => {
    e.preventDefault()
    if (!needCell?.workerId || !selectedCourseId) return
    setBusyId('raise-need')
    setActionError(null)
    try {
      await createTrainingNeed({
        worker_id: needCell.workerId,
        course_id: selectedCourseId,
        source: 'job_requirement',
        priority: 'medium',
        note: needCell.minLevel
          ? `Job description requires ${needCell.skill.name} at level ${needCell.minLevel}.`
          : `Job description requires ${needCell.skill.name}.`,
      })
      setNotice(`Raised training need for ${needCell.workerName}.`)
      setNeedCell(null)
      invalidate(['training-needs', orgId])
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Skills</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Company skill catalogue and per-unit skills matrix.
          </p>
        </div>
        {tab === 'catalogue' && canManageSkills && (
          <button type="button" className="btn" onClick={() => setDialogSkill({ skill: null })}>
            Add skill
          </button>
        )}
      </div>

      <div className="version-tabs" role="tablist" aria-label="Skills views" style={{ marginBottom: 16 }}>
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`version-tab${tab === key ? ' active' : ''}`}
            onClick={() => {
              setActionError(null)
              setNotice('')
              setTab(key)
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && <div className="alert info" style={{ marginBottom: 12 }}>{notice}</div>}
      <ErrorBanner error={actionError || skillsQ.error} />

      {tab === 'catalogue' && (
        <div className="panel">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
            <SearchBox value={q} onChange={setQ} placeholder="Search code, name, category…" />
            <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {skillsQ.loading ? (
            <TableSkeleton rows={5} cols={4} />
          ) : cataloguePaging.rows.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No skills match those filters.</p>
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Name</th>
                      <th>Category</th>
                      {canManageSkills && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {cataloguePaging.rows.map((s) => (
                      <tr key={s.id}>
                        <td className="mono small">{s.code}</td>
                        <td><strong>{s.name}</strong></td>
                        <td>{s.category}</td>
                        {canManageSkills && (
                          <td style={{ textAlign: 'right' }}>
                            <button type="button" className="btn secondary small-btn" onClick={() => setDialogSkill({ skill: s })}>
                              Edit
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager {...cataloguePaging.pagerProps} />
            </>
          )}
        </div>
      )}

      {tab === 'matrix' && (
        <>
          <div className="panel" style={{ marginBottom: 16 }}>
            <div className="toolbar" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div className="field" style={{ marginBottom: 0, minWidth: 220 }}>
                <label htmlFor="mat-unit">Unit</label>
                <select id="mat-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">Pick a unit…</option>
                  {activeUnits.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 0, minWidth: 180 }}>
                <label htmlFor="mat-cat">Skill category</label>
                <select id="mat-cat" value={cat} onChange={(e) => setCat(e.target.value)}>
                  <option value="">All categories</option>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <p className="muted small" style={{ margin: '8px 0 0' }}>
              Showing people directly assigned to the selected unit. Sub-units are not included.
            </p>
            {!canReadResources && (
              <div className="alert info" style={{ marginTop: 12 }}>
                You need access to capacity planning to see the skill levels people have.
              </div>
            )}
            <ErrorBanner error={resourcesQ.error || workersQ.error || reqsQ.error} />
          </div>

          {unitId && canReadResources && (
            <>
              <div className="panel" style={{ marginBottom: 16 }}>
                <div className="panel-head"><h2>Skills matrix</h2></div>
                {resourcesQ.loading || skillsQ.loading ? (
                  <TableSkeleton rows={4} cols={5} />
                ) : matrix.columns.length === 0 ? (
                  <p className="muted small" style={{ margin: 0 }}>No skills in this category.</p>
                ) : matrix.rows.length === 0 ? (
                  <p className="muted small" style={{ margin: 0 }}>No capacity-planned people in this unit yet.</p>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Person</th>
                          {matrix.columns.map((col) => (
                            <th key={col.id}>
                              <div>{col.name}</div>
                              <div className="muted small" style={{ fontWeight: 400 }}>{col.code}</div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {matrix.rows.map((row) => (
                          <tr key={row.resource.id}>
                            <td>
                              {row.worker ? (
                                <Link to={`/people/employees/${row.worker.id}?employee_tab=skills`}>
                                  <strong>{row.name}</strong>
                                </Link>
                              ) : (
                                <strong>{row.name}</strong>
                              )}
                              {row.gapCount > 0 && (
                                <div className="sk-gap-note">{row.gapCount} JD {row.gapCount === 1 ? 'gap' : 'gaps'}</div>
                              )}
                            </td>
                            {matrix.columns.map((col) => {
                              const cell = row.cells[col.code]
                              const isGap = Boolean(cell?.gap?.isGap)
                              const targetWorkerId = row.worker?.id || cell.req?.worker_id
                              const canRaiseForWorker =
                                canManageTraining || (canReadTraining && directReportIds.has(targetWorkerId))
                              const canRaise =
                                isGap &&
                                canRaiseForWorker &&
                                Boolean(targetWorkerId) &&
                                matchingCoursesForSkill(activeCourses, col.code).length > 0

                              return (
                                <td key={col.id} className={isGap ? 'sk-cell-gap' : undefined}>
                                  {cell?.level != null ? (
                                    <span title={skillLevelLabel(cell.level)}>
                                      <strong>{cell.level}</strong>{' '}
                                      <span className="muted small">{skillLevelLabel(cell.level)}</span>
                                    </span>
                                  ) : (
                                    <span className="muted">—</span>
                                  )}
                                  {cell?.gap && (
                                    <div className={isGap ? 'sk-gap-note' : 'sk-ok-note'}>
                                      {cell.gap.label}
                                    </div>
                                  )}
                                  {canRaise && (
                                    <button
                                      type="button"
                                      className="btn secondary small-btn"
                                      style={{ marginTop: 4 }}
                                      onClick={() => openRaiseNeed(row, col, cell.req)}
                                    >
                                      + Need
                                    </button>
                                  )}
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {matrix.unplannedWorkers.length > 0 && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Not set up for capacity planning</h2>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Designation</th>
                          <th>Status</th>
                          {canManageResources && <th />}
                        </tr>
                      </thead>
                      <tbody>
                        {matrix.unplannedWorkers.map((w) => (
                          <tr key={w.id}>
                            <td>
                              <Link to={`/people/employees/${w.id}?employee_tab=skills`}>
                                <strong>{workerDisplayName(w)}</strong>
                              </Link>
                              {w.worker_code && <div className="muted small">{w.worker_code}</div>}
                            </td>
                            <td>{w.designation || '—'}</td>
                            <td>
                              {w.user_id ? (
                                <StatusBadge status="pending" label="Not a resource" />
                              ) : (
                                <StatusBadge status="inactive" label="No login" />
                              )}
                            </td>
                            {canManageResources && (
                              <td style={{ textAlign: 'right' }}>
                                {w.user_id ? (
                                  <button
                                    type="button"
                                    className="btn secondary small-btn"
                                    disabled={busyId === w.id}
                                    onClick={() => setupResource(w)}
                                  >
                                    Set up
                                  </button>
                                ) : (
                                  <span className="muted small">Needs login first</span>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {dialogSkill && (
        <SkillDialog
          orgId={orgId}
          skill={dialogSkill.skill}
          onClose={() => setDialogSkill(null)}
          onSaved={() => {
            setDialogSkill(null)
            invalidate(['management-skills', orgId])
          }}
        />
      )}

      {needCell && (
        <Dialog title={`Raise training need · ${needCell.workerName}`} onClose={() => setNeedCell(null)}>
          <form onSubmit={submitNeed}>
            <p className="small muted" style={{ marginTop: 0 }}>
              Skill: <strong>{needCell.skill.name}</strong>
              {needCell.minLevel ? ` (job requires level ${needCell.minLevel})` : ''}
            </p>
            <div className="field">
              <label htmlFor="mat-need-course">Course building this skill</label>
              <select
                id="mat-need-course"
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
              >
                {needCell.matchedCourses.map((c) => (
                  <option key={c.id} value={c.id}>{c.code} · {c.title}</option>
                ))}
              </select>
            </div>
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn secondary" onClick={() => setNeedCell(null)}>Cancel</button>
              <button type="submit" className="btn" disabled={busyId === 'raise-need'}>Create need</button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
