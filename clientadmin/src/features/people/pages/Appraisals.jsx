import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import { searchRows } from '@/shared/utils/search.js'
import { closeAppraisalCycle, getAppraisalCycles, getAppraisalCycleSummary, getAppraisals, openAppraisalCycle } from '../api.js'
import {
  CYCLE_STATUS_LABEL, OPEN_STAGES, openCount, RATING_LABEL, ratingShares, STAGE_BADGE, STAGE_LABEL, standingRating, summaryRows,
} from '../appraisals.js'
import CycleDialog from '../components/appraisal/CycleDialog.jsx'
import useAppraisalNames from '../components/appraisal/useAppraisalNames.js'
import '../appraisals.css'

// Appraisals for those who run or take part in them: what waits for you, your team's, and for HR the
// cycles, everyone's and the department view. An employee's own appraisal is on My appraisal.
export default function Appraisals() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const isHr = hasAccess(user, ACCESS.manageAppraisals)
  const tabs = [
    ['waiting', 'Waiting for you'],
    ...(isHr ? [['all', 'All appraisals'], ['cycles', 'Cycles']] : [['team', 'Your team']]),
    ['department', 'Department view'],
  ]
  const [params, setParams] = useSearchParams()
  const wanted = params.get('tab')
  const tab = tabs.some(([k]) => k === wanted) ? wanted : tabs[0][0]
  const setTab = (next) => setParams(next === tabs[0][0] ? {} : { tab: next }, { replace: true })
  const names = useAppraisalNames(orgId)
  const cycles = useQuery(['appraisal-cycles', orgId], ({ signal }) => getAppraisalCycles({ signal }), { enabled: Boolean(orgId) })
  const cycleList = cycles.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Appraisals</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Reviews of each person&rsquo;s duties and KPI targets: the employee rates themselves, their manager rates them, the head of their unit agrees, then HR finishes it.
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn secondary small-btn" to="/people/my-appraisal">My appraisal</Link>
        </div>
      </div>

      <div className="version-tabs" role="tablist" aria-label="Appraisal views" style={{ marginBottom: 16 }}>
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`version-tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'waiting' && <AppraisalList orgId={orgId} params={{ role: 'to_act' }} names={names} empty="Nothing is waiting for you." />}
      {tab === 'team' && (
        <AppraisalList orgId={orgId} params={{}} exclude={user?.id} names={names} cycles={cycleList}
          empty="You don't rate or review anyone's appraisal yet." />
      )}
      {tab === 'all' && <AppraisalList orgId={orgId} params={{}} names={names} cycles={cycleList} filters empty="No appraisals yet. Open a cycle to make them." />}
      {tab === 'cycles' && <Cycles orgId={orgId} cycles={cycles} names={names} />}
      {tab === 'department' && <DepartmentView orgId={orgId} cycles={cycleList} names={names} isHr={isHr} />}
    </div>
  )
}

function AppraisalList({ orgId, params, exclude, names, cycles = [], filters = false, empty }) {
  const [cycleId, setCycleId] = useState('')
  const [stage, setStage] = useState('')
  const [q, setQ] = useState('')
  const query = { ...params, cycle_id: cycleId || undefined, stage: stage || undefined }
  const list = useQuery(['appraisals', orgId, query], ({ signal }) => getAppraisals(query, { signal }), { enabled: Boolean(orgId), keepPrevious: true })
  const rows = useMemo(() => {
    const all = (list.data?.data ?? []).filter((a) => !exclude || a.employee_user_id !== exclude)
    return searchRows(all, q, (a) => [a.employee.name, a.employee.worker_code, a.job_title, a.cycle_name, names.unitName(a.unit_id, '')])
  }, [list.data, exclude, q, names])
  const paging = usePageSlice(rows)

  return (
    <>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <SearchBox value={q} onChange={setQ} placeholder="Search people" immediate />
        {cycles.length > 1 && (
          <select value={cycleId} onChange={(e) => setCycleId(e.target.value)} aria-label="Cycle">
            <option value="">Every cycle</option>
            {cycles.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        {filters && (
          <select value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Step">
            <option value="">Every step</option>
            {Object.entries(STAGE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        )}
      </div>
      {list.loading && !list.data ? (
        <TableSkeleton rows={5} cols={6} />
      ) : !rows.length ? (
        <div className="panel center-note">{empty}</div>
      ) : (
        <div className={`panel${list.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Person</th><th>Cycle</th><th>Unit</th><th>Step</th><th>Rating</th><th /></tr></thead>
            <tbody>
              {paging.rows.map((a) => {
                const rating = standingRating(a)
                return (
                  <tr key={a.id}>
                    <td>
                      <Link to={`/people/appraisals/${a.id}`}>{a.employee.name}</Link>
                      {a.job_title && <div className="muted small">{a.job_title}</div>}
                    </td>
                    <td>{a.cycle_name}</td>
                    <td>{names.unitName(a.unit_id)}</td>
                    <td><StatusBadge status={STAGE_BADGE[a.stage]} label={STAGE_LABEL[a.stage] || a.stage} /></td>
                    <td>{rating ? `${rating} · ${RATING_LABEL[rating]}` : <span className="muted">Not yet</span>}</td>
                    <td style={{ textAlign: 'right' }}>
                      {a.my_part && <Link className="btn small-btn" to={`/people/appraisals/${a.id}`}>{a.my_part === 'self' ? 'Rate yourself' : 'Your step'}</Link>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager {...paging.pagerProps} />
    </>
  )
}

function Cycles({ orgId, cycles, names }) {
  const [editing, setEditing] = useState(null) // null | 'new' | cycle
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)
  const [opened, setOpened] = useState(null)
  const list = cycles.data?.data ?? []
  const refresh = () => {
    invalidate(['appraisal-cycles', orgId])
    invalidate(['appraisals', orgId])
  }

  const act = async (cycle, action) => {
    if (action === 'open' && !window.confirm(`Open ${cycle.name}? Everyone in it gets their appraisal, and the people and period can no longer change.`)) return
    setBusyId(cycle.id)
    setError(null)
    try {
      if (action === 'open') setOpened(await openAppraisalCycle(cycle.id))
      else await closeAppraisalCycle(cycle.id)
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <ErrorBanner error={cycles.error || error} onRetry={cycles.reload} />
      {opened && <OpenedNote result={opened} onClose={() => setOpened(null)} />}
      <div className="toolbar" style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button className="btn" onClick={() => setEditing('new')}>+ Cycle</button>
      </div>
      {cycles.loading && !cycles.data ? (
        <TableSkeleton rows={3} cols={5} />
      ) : !list.length ? (
        <div className="panel center-note">No cycles yet. A cycle is a period whose work is reviewed, such as a year or a half year.</div>
      ) : (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Cycle</th><th>Work reviewed</th><th>Who</th><th>Status</th><th>Progress</th><th /></tr></thead>
            <tbody>
              {list.map((c) => {
                const total = Object.values(c.counts || {}).reduce((sum, n) => sum + n, 0)
                const stillOpen = openCount(c.counts)
                return (
                  <tr key={c.id}>
                    <td>{c.name}<div className="muted small">Duties {c.duties_weight_pct}% · KPIs {100 - c.duties_weight_pct}%</div></td>
                    <td>{formatDate(c.period_start)} – {formatDate(c.period_end)}</td>
                    <td>{c.unit_ids.length ? c.unit_ids.map((id) => names.unitName(id)).join(', ') : 'Everyone'}</td>
                    <td><StatusBadge status={c.status} label={CYCLE_STATUS_LABEL[c.status]} /></td>
                    <td>{c.status === 'draft' ? <span className="muted">Not opened</span> : `${total - stillOpen} of ${total} finished`}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {c.status !== 'closed' && <button className="btn secondary small-btn" onClick={() => setEditing(c)}>Change</button>}{' '}
                      {c.status === 'draft' && (
                        <button className="btn small-btn" onClick={() => act(c, 'open')} disabled={busyId === c.id} aria-busy={busyId === c.id}>Open</button>
                      )}
                      {c.status === 'open' && (
                        <button className="btn secondary small-btn" onClick={() => act(c, 'close')} disabled={busyId === c.id || stillOpen > 0}
                          title={stillOpen ? 'Every appraisal must be finished or cancelled first' : undefined}>Close</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <CycleDialog cycle={editing === 'new' ? null : editing} units={names.activeUnits} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh() }} />
      )}
    </>
  )
}

function OpenedNote({ result, onClose }) {
  const missingManager = result.without_manager?.length || 0
  const missingLines = result.without_lines?.length || 0
  return (
    <div className={`alert${missingManager || missingLines || !result.kpis_available ? ' warning' : ' success'}`} role="status">
      <div>
        <strong>{result.cycle?.name} is open: {result.created} appraisals made.</strong>
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          {missingManager > 0 && <li>{missingManager} have no manager. Name one on each appraisal (All appraisals → the person → Who rates).</li>}
          {missingLines > 0 && <li>{missingLines} have nothing to be rated on: no job description duties and no approved KPI targets.</li>}
          {!result.kpis_available && <li>KPI targets could not be read just now, so these appraisals have duties only.</li>}
        </ul>
      </div>
      <button type="button" className="btn secondary small-btn" onClick={onClose}>Close</button>
    </div>
  )
}

function DepartmentView({ orgId, cycles, names, isHr }) {
  const opened = cycles.filter((c) => c.status !== 'draft')
  const [cycleId, setCycleId] = useState('')
  const cycle = opened.find((c) => c.id === cycleId) || opened[0]
  const summary = useQuery(['appraisal-summary', orgId, cycle?.id], ({ signal }) => getAppraisalCycleSummary(cycle.id, { signal }), {
    enabled: Boolean(orgId && cycle),
  })
  const calibration = useQuery(['appraisals', orgId, { cycle_id: cycle?.id, calibration: true }],
    ({ signal }) => getAppraisals({ cycle_id: cycle.id }, { signal }), { enabled: Boolean(orgId && cycle && isHr) })

  if (!opened.length) return <div className="panel center-note">No cycle has been opened yet.</div>
  const data = summary.data
  const rows = summaryRows(data, (id) => names.unitName(id))
  const finishedOrRated = (calibration.data?.data ?? [])
    .filter((a) => a.computed_rating && !OPEN_STAGES.slice(0, 2).includes(a.stage) && a.stage !== 'cancelled')
    .sort((a, b) => names.unitName(a.unit_id).localeCompare(names.unitName(b.unit_id)) || a.employee.name.localeCompare(b.employee.name))

  return (
    <>
      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={cycle.id} onChange={(e) => setCycleId(e.target.value)} aria-label="Cycle">
          {opened.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {data && !data.complete && <span className="muted small">The appraisals you rate or review.</span>}
      </div>
      <ErrorBanner error={summary.error} onRetry={summary.reload} />
      {summary.loading && !data ? (
        <TableSkeleton rows={4} cols={6} />
      ) : data ? (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead>
              <tr><th>Unit</th><th>People</th><th>Still in review</th><th>Finished</th><th>Ratings 1 → 5</th><th>Average score</th><th>Changed by HR</th></tr>
            </thead>
            <tbody>
              {[...rows, { ...data.overall, name: 'All', overall: true }].map((row) => (
                <tr key={row.overall ? 'all' : row.unit_id ?? 'none'} style={row.overall ? { fontWeight: 600 } : undefined}>
                  <td>{row.name}</td>
                  <td>{row.total}</td>
                  <td>{openCount(row.stages)}</td>
                  <td>{row.stages.done || 0}</td>
                  <td><RatingBar ratings={row.ratings} /></td>
                  <td>{row.average_score ?? '—'}</td>
                  <td>{row.calibrated}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {isHr && (
        <>
          <h2 style={{ fontSize: 16, margin: '24px 0 4px' }}>Calibration</h2>
          <p className="muted small" style={{ margin: '0 0 12px' }}>
            Everyone the manager has rated, by unit: the rating their score gives and the final one. Open a person at the HR step to set a different final rating, with the reason.
          </p>
          <ErrorBanner error={calibration.error} onRetry={calibration.reload} />
          {!finishedOrRated.length ? (
            <div className="panel center-note">No one has been rated by their manager yet.</div>
          ) : (
            <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Person</th><th>Unit</th><th>Score</th><th>From the score</th><th>Final</th><th>Step</th></tr></thead>
                <tbody>
                  {finishedOrRated.map((a) => (
                    <tr key={a.id}>
                      <td><Link to={`/people/appraisals/${a.id}`}>{a.employee.name}</Link></td>
                      <td>{names.unitName(a.unit_id)}</td>
                      <td>{a.score ?? '—'}</td>
                      <td>{a.computed_rating} · {RATING_LABEL[a.computed_rating]}</td>
                      <td>
                        {a.final_rating ? `${a.final_rating} · ${RATING_LABEL[a.final_rating]}` : <span className="muted">Not yet</span>}
                        {a.calibration_reason && <div className="muted small">{a.calibration_reason}</div>}
                      </td>
                      <td><StatusBadge status={STAGE_BADGE[a.stage]} label={STAGE_LABEL[a.stage]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  )
}

function RatingBar({ ratings }) {
  const shares = ratingShares(ratings)
  const total = shares.reduce((sum, s) => sum + s.count, 0)
  if (!total) return <span className="muted">None yet</span>
  const text = shares.filter((s) => s.count).map((s) => `${s.rating}: ${s.count}`).join(', ')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div className="ap-dist" role="img" aria-label={`Ratings ${text}`}>
        {shares.map((s) => <span key={s.rating} style={{ width: `${s.pct}%` }} title={`${s.rating} ${s.label}: ${s.count}`} />)}
      </div>
      <span className="small muted">{text}</span>
    </div>
  )
}
