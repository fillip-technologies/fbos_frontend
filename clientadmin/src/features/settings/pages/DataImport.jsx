import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { friendlyMessage } from '@/shared/api/errors.js'
import { isAbortError } from '@/shared/api/http.js'
import { HISTORY_SOURCES, IMPORT_SPECS } from '@/shared/api/imports.js'
import { useQuery } from '@/shared/api/useQuery.js'
import CsvImportWizard from '@/shared/components/CsvImportWizard.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import OneFileImport, { LEAVE_MESSAGE } from '@/shared/components/OneFileImport.jsx'
import OneFilePastJob from '@/shared/components/OneFilePastJob.jsx'
import { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import {
  RESULT_FILTERS,
  applyPage,
  canStartLoad,
  emptyNote,
  emptyRows,
  loadRemaining,
  retryKind,
  filterRows,
  jobWasSaved,
  notSavedNote,
  recordLinkLabel,
  recordPath,
  resultCounts,
  resultLabel,
  rowReason,
  rowResult,
  rowTitle,
  rowsCsv,
} from '@/shared/utils/importRows.js'
import { fileJob, withoutAttached } from '@/shared/utils/oneFile/history.js'
import { FILE_STATUS_BADGE, FILE_STATUS_LABEL } from '@/shared/utils/oneFile/run.js'
import '@/shared/components/filter-chips.css'
import '@/features/settings/pages/dataImport.css'

const ONE_FILE_KEY = 'one_file'

// Settings → Data import: run a check-first CSV import across any allowed domain or review past jobs.
export default function DataImport() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()

  const allowedSpecs = useMemo(() => IMPORT_SPECS.filter((s) => hasAccess(user, s.access)), [user])
  const allowedHistory = useMemo(() => HISTORY_SOURCES.filter((s) => hasAccess(user, s.access)), [user])
  // One row per sidebar section, in the order the kinds are listed (an order that also suits a first import).
  const groups = useMemo(() => {
    const byGroup = new Map()
    for (const spec of allowedSpecs) byGroup.set(spec.group, [...(byGroup.get(spec.group) || []), spec])
    return [...byGroup]
  }, [allowedSpecs])

  const tab = params.get('tab') === 'history' ? 'history' : 'import'
  const requestedType = params.get('type')
  // "Everything in one file" is the first entry, and what opens when no other kind is asked for.
  const oneFileAllowed = hasAccess(user, ACCESS.importOneFile)
  const requestedSpec = allowedSpecs.find((s) => s.key === requestedType)
  const showOneFile = oneFileAllowed && (requestedType === ONE_FILE_KEY || !requestedSpec)
  const activeSpec = showOneFile ? null : requestedSpec || allowedSpecs[0] || null

  // Moving to another tab or kind takes the wizard off the page, which stops what it is doing: ask first.
  const oneFileBusy = useRef(false)
  const onOneFileBusy = useCallback((busy) => {
    oneFileBusy.current = busy
  }, [])
  const mayLeave = () => !oneFileBusy.current || window.confirm(LEAVE_MESSAGE)

  const setTab = (next) => {
    if (next === tab || !mayLeave()) return
    const p = {}
    if (next === 'history') p.tab = 'history'
    else if (showOneFile) p.type = ONE_FILE_KEY
    else if (activeSpec) p.type = activeSpec.key
    setParams(p, { replace: true })
  }

  const selectType = (key) => {
    if ((showOneFile && key === ONE_FILE_KEY) || !mayLeave()) return
    setParams({ type: key }, { replace: true })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Data import</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Bring records in from CSV spreadsheets. Every file is validated row by row before anything is saved.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
        </div>
      </div>

      <div className="two-level-nav">
        <div className="version-tabs" role="tablist" aria-label="Data import views">
          <button type="button" role="tab" aria-selected={tab === 'import'} className={`version-tab${tab === 'import' ? ' active' : ''}`} onClick={() => setTab('import')}>
            Run import
          </button>
          <button type="button" role="tab" aria-selected={tab === 'history'} className={`version-tab${tab === 'history' ? ' active' : ''}`} onClick={() => setTab('history')}>
            Past jobs
          </button>
        </div>
      </div>

      {tab === 'history' ? (
        <PastJobs orgId={orgId} sources={allowedHistory} params={params} setParams={setParams} />
      ) : !activeSpec && !showOneFile ? (
        <div className="panel">No import types are available with your current access.</div>
      ) : (
        <>
          <div className="import-kinds" aria-label="What to import">
            {oneFileAllowed && (
              <div className="import-kind-group" role="group" aria-label="Several kinds at once">
                <span className="import-kind-group-name">Several kinds at once</span>
                <div className="filter-chips">
                  <button
                    type="button"
                    aria-pressed={showOneFile}
                    className={`filter-chip${showOneFile ? ' active' : ''}`}
                    onClick={() => selectType(ONE_FILE_KEY)}
                  >
                    Everything in one file
                  </button>
                </div>
              </div>
            )}
            {groups.map(([group, specs]) => (
              <div key={group} className="import-kind-group" role="group" aria-label={group}>
                <span className="import-kind-group-name">{group}</span>
                <div className="filter-chips">
                  {specs.map((spec) => (
                    <button
                      key={spec.key}
                      type="button"
                      aria-pressed={!showOneFile && spec.key === activeSpec?.key}
                      className={`filter-chip${!showOneFile && spec.key === activeSpec?.key ? ' active' : ''}`}
                      onClick={() => selectType(spec.key)}
                    >
                      {spec.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {showOneFile ? <OneFileImport onBusy={onOneFileBusy} /> : <CsvImportWizard key={activeSpec.key} spec={activeSpec} embedded />}
        </>
      )}
    </div>
  )
}

// The open job lives in the address (?tab=history&job=<source>:<id>), so Back and a refresh bring it back.
const jobParam = (job) => `${job._source}:${job.id}`

function PastJobs({ orgId, sources, params, setParams }) {
  const wanted = params.get('job')
  // The company the job was opened in: if the company changes while it is open, it closes.
  // (Before a company is known, or while no job is open, there is nothing to compare.)
  const openedIn = useRef(null)
  const otherCompany = Boolean(wanted) && Boolean(openedIn.current) && openedIn.current !== orgId
  useEffect(() => {
    if (!wanted) {
      openedIn.current = orgId || null
    } else if (!openedIn.current) {
      openedIn.current = orgId || null
    } else if (openedIn.current !== orgId) {
      openedIn.current = orgId || null
      setParams({ tab: 'history' }, { replace: true })
    }
  }, [wanted, orgId, setParams])

  const history = useQuery(
    ['import-history', orgId, sources.map((s) => s.key).join(',')],
    async ({ signal }) => {
      const settled = await Promise.allSettled(
        sources.map(async (src) => {
          const rows = await src.fetch(orgId, { signal })
          if (src.key === ONE_FILE_KEY) return (rows || []).map(fileJob)
          return (rows || []).map((job) => ({
            ...job,
            _area: src.area,
            _source: src.key,
            _kindLabel: src.kindLabel(job),
          }))
        }),
      )
      let jobs = []
      const errors = []
      let files = null
      settled.forEach((res, i) => {
        if (res.status === 'fulfilled') {
          if (sources[i].key === ONE_FILE_KEY) files = res.value
          else jobs.push(...res.value)
        } else if (sources[i].key === ONE_FILE_KEY) {
          // The other jobs are still listed. Without the files' list, their parts show on their own until it loads.
          errors.push(`${sources[i].area}: ${friendlyMessage(res.reason)} Parts of those files may show on their own below until it loads.`)
        } else {
          errors.push(`${sources[i].area}: ${res.reason?.message || 'Could not load'}`)
        }
      })
      if (files) jobs = [...withoutAttached(jobs, files), ...files]
      jobs.sort((a, b) => String(b.started_at || '').localeCompare(String(a.started_at || '')))
      return { jobs, errors }
    },
    { enabled: Boolean(orgId) && sources.length > 0 },
  )

  const openJob = wanted && !otherCompany ? (history.data?.jobs ?? []).find((j) => jobParam(j) === wanted) : null
  if (openJob) {
    const source = sources.find((s) => s.key === openJob._source)
    if (openJob._source === ONE_FILE_KEY) {
      return <OneFilePastJob key={`${orgId}-${wanted}`} orgId={orgId} job={openJob} onBack={() => setParams({ tab: 'history' })} />
    }
    return (
      <JobRows
        key={`${orgId}-${wanted}`}
        orgId={orgId}
        job={openJob}
        source={source}
        onBack={() => setParams({ tab: 'history' })}
      />
    )
  }
  const missing = wanted && !otherCompany && !history.loading && !history.error

  return (
    <div>
      <ErrorBanner error={history.error} onRetry={history.reload} />
      {missing && (
        <div className="alert warning" style={{ marginBottom: 12 }}>
          That job is not in the list of recent jobs any more, so its rows cannot be opened here.
        </div>
      )}
      {history.data?.errors?.length > 0 && (
        <div className="alert warning" style={{ marginBottom: 12 }}>
          {history.data.errors.map((m) => <div key={m}>{m}</div>)}
        </div>
      )}
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Area</th>
              <th>Kind</th>
              <th>File</th>
              <th>Started</th>
              <th>Status</th>
              <th>Rows</th>
              <th>Added</th>
              <th>Updated</th>
              <th>Left out</th>
              <th><span className="sr-only">Rows</span></th>
            </tr>
          </thead>
          <tbody>
            {history.loading ? (
              <TableSkeleton cols={10} />
            ) : (history.data?.jobs ?? []).length === 0 ? (
              <tr><td colSpan={10} className="center-note">No import jobs recorded yet.</td></tr>
            ) : (
              history.data.jobs.map((j) => (
                <tr key={`${j._area}-${j.id}`}>
                  <td className="small muted">{j._area}</td>
                  <td>{j._kindLabel}</td>
                  <td>
                    {j.file_name}
                    {j.failure && <div className="small" style={{ color: 'var(--danger)' }}>{j.failure}</div>}
                  </td>
                  <td className="muted small">{j.started_at ? formatDate(j.started_at.slice(0, 10)) : '—'} · {j.started_by?.name || '—'}</td>
                  <td>
                    {j._source === ONE_FILE_KEY ? (
                      <StatusBadge status={FILE_STATUS_BADGE[j.status] || 'draft'} label={FILE_STATUS_LABEL[j.status] || j.status} />
                    ) : (
                      <StatusBadge
                        status={j.status === 'checking' ? 'draft' : j.status === 'imported' ? 'done' : 'failed'}
                        label={j.status === 'checking' ? 'Not imported' : j.status === 'imported' ? 'Imported' : 'Failed'}
                      />
                    )}
                  </td>
                  <td>{Number(j.total_rows ?? 0).toLocaleString('en-IN')}</td>
                  <td>{Number(j.created ?? 0).toLocaleString('en-IN')}</td>
                  <td>{Number(j.updated ?? 0).toLocaleString('en-IN')}</td>
                  <td>{Number(j.skipped ?? 0).toLocaleString('en-IN')}</td>
                  <td>
                    <button type="button" className="btn secondary" onClick={() => { openedIn.current = orgId; setParams({ tab: 'history', job: jobParam(j) }) }}>
                      See the rows<span className="sr-only"> of {j.file_name}</span>
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const PAGE_SIZE = 200
const ALL_PAGE_SIZE = 500

// One past job: every row with its result, the reason, and a link to its record.
function JobRows({ orgId, job, source, onBack }) {
  const kind = source.rowKind(job)
  const saved = jobWasSaved(job)
  // rows, the next cursor and "last page seen" change together (see applyPage).
  const [load, setLoad] = useState(emptyRows)
  const loadRef = useRef(load)
  const [filter, setFilter] = useState('all')
  const [busy, setBusy] = useState('') // '' | first | next | all | csv
  const busyRef = useRef('')
  const [error, setError] = useState(null)
  const [failed, setFailed] = useState(null)
  const live = useRef(true)

  const commit = useCallback((next) => {
    loadRef.current = next
    if (live.current) setLoad(next)
  }, [])

  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])

  const fetchPage = useCallback(
    (afterRow, limit) => source.rows(orgId, job.id, { after_row: afterRow, limit }),
    [orgId, job.id, source],
  )

  // What each kind of load does. Only one runs at a time; a failed one is retried as it was, from where it stopped.
  const start = useCallback(async (what) => {
    if (!canStartLoad(busyRef.current)) return
    busyRef.current = what
    setBusy(what)
    setError(null)
    setFailed(null)
    try {
      if (what === 'first') {
        const fresh = emptyRows()
        commit(applyPage(fresh, fresh.after, await fetchPage(fresh.after, PAGE_SIZE)))
      } else if (what === 'next') {
        const here = loadRef.current
        if (!here.complete) commit(applyPage(here, here.after, await fetchPage(here.after, PAGE_SIZE)))
      } else {
        const all = await loadRemaining(loadRef.current, (after) => fetchPage(after, ALL_PAGE_SIZE), {
          onState: commit,
          shouldStop: () => !live.current,
        })
        if (what === 'csv' && live.current) {
          downloadText(`${job.file_name.replace(/\.csv$/i, '')}-rows.csv`, '\ufeff' + rowsCsv(all.rows, { kind, saved }))
        }
      }
    } catch (err) {
      if (!isAbortError(err) && live.current) {
        setError(err)
        setFailed(what)
      }
    } finally {
      busyRef.current = ''
      if (live.current) setBusy('')
    }
  }, [commit, fetchPage, job.file_name, kind, saved])

  useEffect(() => { start('first') }, [start])

  const pickFilter = (next) => {
    if (!canStartLoad(busyRef.current)) return
    setFilter(next)
    if (next !== 'all' && !loadRef.current.complete) start('all')
  }

  const { rows, complete } = load
  const shown = filterRows(rows, filter, saved)
  const counts = resultCounts(rows, saved)
  const note = notSavedNote(job)
  const loadingEverything = busy === 'all' || busy === 'csv'
  const emptyText = emptyNote(load, filter)

  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button type="button" className="btn secondary" onClick={onBack}>Back to past jobs</button>
      </div>
      <h2 style={{ margin: '0 0 4px' }}>{job._kindLabel}: {job.file_name}</h2>
      <p className="muted small" style={{ margin: '0 0 12px' }}>
        What happened to each row of this file, and why. Started {job.started_at ? formatDate(job.started_at.slice(0, 10)) : '—'}
        {job.started_by?.name ? ` by ${job.started_by.name}` : ''}.
      </p>
      {note && <div className="alert warning" style={{ marginBottom: 12 }}>{note}</div>}
      <ErrorBanner error={error} onRetry={() => start(retryKind(failed))} />

      <div className="filter-chips" role="group" aria-label="Show rows by result">
        {RESULT_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            className={`filter-chip${filter === f.key ? ' active' : ''}`}
            disabled={Boolean(busy)}
            onClick={() => pickFilter(f.key)}
          >
            {f.label}
            {complete ? ` (${counts[f.key]})` : ''}
          </button>
        ))}
        <button type="button" className="btn secondary" disabled={Boolean(busy)} onClick={() => start('csv')}>
          Download all rows (CSV)
        </button>
      </div>
      {loadingEverything ? (
        <p className="muted small" role="status">Loading every row ({rows.length.toLocaleString('en-IN')} so far)…</p>
      ) : null}
      {filter !== 'all' && !complete && !busy ? (
        <p className="muted small" role="status">Only {rows.length.toLocaleString('en-IN')} rows are loaded, so this list may be missing some.</p>
      ) : null}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Row</th>
              <th>Name</th>
              <th>Code or reference</th>
              <th>Result</th>
              <th>Reason</th>
              <th><span className="sr-only">Record</span></th>
            </tr>
          </thead>
          <tbody>
            {busy === 'first' && rows.length === 0 ? (
              <TableSkeleton cols={6} />
            ) : shown.length === 0 ? (
              <tr><td colSpan={6} className="center-note">{emptyText}</td></tr>
            ) : (
              shown.map((row) => {
                const { title, ref } = rowTitle(row, kind)
                const result = rowResult(row, saved)
                const path = saved ? recordPath(kind, row) : null
                return (
                  <tr key={row.row_no}>
                    <td className="mono">{row.row_no}</td>
                    <td>{title || '—'}</td>
                    <td className="mono small">{ref || '—'}</td>
                    <td>{resultLabel(result, saved)}</td>
                    <td className="small" style={result === 'error' ? { color: 'var(--danger)' } : undefined}>{rowReason(row) || '—'}</td>
                    <td>{path ? <Link to={path}>{recordLinkLabel(kind)}</Link> : null}</td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      {!complete && rows.length > 0 && filter === 'all' && (
        <div style={{ marginTop: 12 }}>
          <button type="button" className="btn secondary" disabled={Boolean(busy)} onClick={() => start('next')}>
            {busy === 'next' ? 'Loading…' : 'Show more rows'}
          </button>
        </div>
      )}
    </div>
  )
}
