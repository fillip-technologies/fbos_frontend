import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import FileFormatPanel, { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import {
  KEEP,
  SKIP,
  batches,
  checkSummary,
  guessMapping,
  mappingProblems,
  problemsCsv,
  readCsv,
  rowValues,
} from '@/shared/utils/csvImport.js'
import { formatDate } from '@/shared/utils/format.js'

const STEPS = [
  ['file', '1. File'],
  ['columns', '2. Columns'],
  ['check', '3. Check'],
  ['done', '4. Import'],
]
const SHOWN_PROBLEMS = 200

// Reusable check-first CSV import wizard driven by a spec descriptor in shared/api/imports.js.
export default function CsvImportWizard({ spec, embedded = false }) {
  const { orgId } = useActiveOrg()
  const format = useQuery(
    ['import-format', spec.key, orgId],
    (o) => spec.api.format(orgId, o),
    { enabled: Boolean(orgId), staleTime: 300000 },
  )
  const recent = useQuery(
    ['import-list', spec.key, orgId],
    (o) => spec.api.list(orgId, o),
    { enabled: Boolean(orgId) },
  )

  const [step, setStep] = useState('file')
  const [file, setFile] = useState(null)
  const [fileProblem, setFileProblem] = useState(null)
  const [mapping, setMapping] = useState({})
  const [updateExisting, setUpdateExisting] = useState(false)
  const [job, setJob] = useState(null)
  const [checkedBatches, setCheckedBatches] = useState(0)
  const [problemRows, setProblemRows] = useState({})
  const [checking, setChecking] = useState(false)
  const [skipErrors, setSkipErrors] = useState(false)
  const [importing, setImporting] = useState(false)
  const [show, setShow] = useState('errors')
  const [error, setError] = useState(null)

  const columns = format.data?.columns ?? []
  const batchSize = format.data?.max_batch_rows ?? 500
  const maxRows = format.data?.max_rows ?? 10000
  const allBatches = useMemo(
    () => (file ? batches(file.rows.map((row) => rowValues(row, file.headers, mapping)), batchSize) : []),
    [file, mapping, batchSize],
  )
  const matchProblems = file
    ? mappingProblems(mapping, file.headers, spec.extraMappingCheck ? [] : columns, spec.extraMappingCheck)
    : []

  function reset() {
    setStep('file')
    setFile(null)
    setFileProblem(null)
    setJob(null)
    setCheckedBatches(0)
    setProblemRows({})
    setSkipErrors(false)
    setError(null)
  }

  async function chooseFile(e) {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    reset()
    if (!/\.csv$/i.test(chosen.name)) {
      setFileProblem('Choose a .csv file. In Excel: File → Save As → CSV UTF-8, then choose that file.')
      return
    }
    const { headers, rows, problems } = readCsv(await chosen.text())
    if (problems.length) return setFileProblem(`The file can't be read as CSV: ${problems[0]}`)
    if (!headers.some(Boolean)) return setFileProblem('The first row must hold the column names.')
    if (rows.length === 0) return setFileProblem(`The file has column names but no ${spec.plural}.`)
    if (rows.length > maxRows) {
      return setFileProblem(`The file has ${rows.length.toLocaleString('en-IN')} rows; at most ${maxRows.toLocaleString('en-IN')} can be imported at once.`)
    }
    setFile({ name: chosen.name, headers, rows })
    setMapping(guessMapping(headers, columns, { allowExtra: Boolean(spec.allowExtra) }))
    setStep('columns')
  }

  async function check(fromBatch, currentJob) {
    setChecking(true)
    setError(null)
    let started = currentJob
    try {
      if (!started) {
        started = await spec.api.start(orgId, {
          file_name: file.name,
          total_rows: file.rows.length,
          update_existing: updateExisting,
        })
        setJob(started)
      }
      for (let i = fromBatch; i < allBatches.length; i += 1) {
        const result = await spec.api.check(orgId, started.id, allBatches[i])
        setJob(result[spec.responseJobKey] || result)
        setProblemRows((prev) => {
          const next = { ...prev }
          for (const row of result.rows || []) {
            if (row.errors?.length || row.warnings?.length) next[row.row_no] = row
            else delete next[row.row_no]
          }
          return next
        })
        setCheckedBatches(i + 1)
      }
    } catch (err) {
      setError(err)
    } finally {
      setChecking(false)
    }
  }

  function startCheck() {
    setStep('check')
    setJob(null)
    setCheckedBatches(0)
    setProblemRows({})
    setSkipErrors(false)
    check(0, null)
  }

  async function runImport() {
    setImporting(true)
    setError(null)
    try {
      setJob(await spec.api.run(orgId, job.id, skipErrors))
      setStep('done')
      for (const k of spec.invalidateKeys?.(orgId) ?? []) invalidate(k)
    } catch (err) {
      setError(err)
      if (err?.code === spec.failedCode) setJob((j) => (j ? { ...j, status: 'failed' } : j))
    } finally {
      setImporting(false)
      invalidate(['import-list', spec.key, orgId])
      invalidate(['import-history', orgId])
    }
  }

  const problems = Object.values(problemRows).sort((a, b) => a.row_no - b.row_no)
  const shownProblems = problems.filter((r) => (show === 'errors' ? r.errors.length : show === 'warnings' ? r.warnings.length && !r.errors.length : true))
  const fullyChecked = job && job.checked_rows === job.total_rows && checkedBatches === allBatches.length
  const toImport = job ? job.to_create + job.to_update : 0

  return (
    <div>
      {!embedded && (
        <div className="page-head">
          <div>
            <h1>Import {spec.plural}</h1>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Bring in {spec.plural} from a CSV file. Every row is validated before anything is saved.
            </p>
          </div>
          {spec.backTo && (
            <div className="row-actions">
              <Link className="btn secondary" to={spec.backTo}>{spec.backLabel || 'Back'}</Link>
            </div>
          )}
        </div>
      )}

      <div className="version-tabs" role="tablist" aria-label="Import steps">
        {STEPS.map(([key, label]) => (
          <span key={key} role="tab" aria-selected={step === key} className={`version-tab${step === key ? ' active' : ''}`}>
            {label}
          </span>
        ))}
      </div>

      <ErrorBanner error={format.error} onRetry={format.reload} />

      {step === 'file' && (
        <>
          {format.loading ? (
            <PanelSkeleton />
          ) : (
            <FileFormatPanel
              format={format.data}
              templateFileName={spec.templateFileName}
              allowExtra={Boolean(spec.allowExtra)}
              extraNote={spec.keepLabel || 'Kept as imported details.'}
            />
          )}
          <div className="panel">
            <label htmlFor={`csv-file-${spec.key}`} style={{ fontWeight: 600 }}>Choose the CSV file</label>
            <p className="muted small" style={{ marginTop: 4 }}>Excel: File → Save As → CSV UTF-8. The file is read in your browser.</p>
            <input id={`csv-file-${spec.key}`} type="file" accept=".csv,text/csv" onChange={chooseFile} disabled={!format.data} />
            {fileProblem && <div className="alert error" style={{ marginTop: 12 }}>{fileProblem}</div>}
          </div>
        </>
      )}

      {step === 'columns' && file && (
        <div className="panel">
          <p style={{ marginTop: 0 }}>
            <strong>{file.name}</strong>: {file.rows.length.toLocaleString('en-IN')} rows. Check where each column goes.
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Column in your file</th>
                  <th>First row</th>
                  <th>Goes to</th>
                </tr>
              </thead>
              <tbody>
                {file.headers.map((header, index) => (
                  <tr key={index}>
                    <td>{header || <span className="muted">(no name)</span>}</td>
                    <td className="small muted">{String(file.rows[0]?.cells[index] ?? '').slice(0, 60) || '—'}</td>
                    <td>
                      <select
                        aria-label={`Where ${header || 'this column'} goes`}
                        value={mapping[index] ?? SKIP}
                        onChange={(e) => setMapping((m) => ({ ...m, [index]: e.target.value }))}
                      >
                        {columns.map((c) => (
                          <option key={c.key} value={c.key}>{c.key}</option>
                        ))}
                        {spec.allowExtra && <option value={KEEP}>{spec.keepLabel || 'Keep with imported details'}</option>}
                        <option value={SKIP}>Leave out</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {matchProblems.length > 0 && (
            <div className="alert warning" style={{ marginTop: 12 }}>
              {matchProblems.map((p) => <div key={p}>{p}</div>)}
            </div>
          )}
          <label className="inline-check" style={{ marginTop: 12 }}>
            <input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} />
            {spec.updateLabel}
          </label>
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn" disabled={matchProblems.length > 0} onClick={startCheck}>Check the file</button>
            <button type="button" className="btn secondary" onClick={reset}>Choose another file</button>
          </div>
        </div>
      )}

      {step === 'check' && file && (
        <div className="panel">
          <ErrorBanner error={error} />
          <p style={{ marginTop: 0 }}>
            {checking
              ? `Checking ${file.name}: ${Math.min(checkedBatches * batchSize, file.rows.length).toLocaleString('en-IN')} of ${file.rows.length.toLocaleString('en-IN')} rows…`
              : checkSummary(job) || 'Starting…'}
          </p>
          <div className="progress" aria-hidden="true">
            <span style={{ width: `${allBatches.length ? (checkedBatches / allBatches.length) * 100 : 0}%`, animation: 'none' }} />
          </div>

          {!checking && error && job?.status !== 'failed' && !fullyChecked && (
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn" onClick={() => check(checkedBatches, job)}>Carry on checking</button>
              <span className="muted small">Rows already checked are kept; nothing has been imported.</span>
            </div>
          )}

          {problems.length > 0 && (
            <>
              <div className="version-tabs" role="tablist" style={{ marginTop: 16 }}>
                {[['errors', 'Errors'], ['warnings', 'Warnings only'], ['all', 'All with problems']].map(([key, label]) => (
                  <button key={key} type="button" role="tab" aria-selected={show === key} className={`version-tab${show === key ? ' active' : ''}`} onClick={() => setShow(key)}>
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ overflowX: 'auto', maxHeight: '50vh', overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>{spec.label}</th>
                      <th>What to know</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownProblems.length === 0 ? (
                      <tr><td colSpan={3} className="center-note">None.</td></tr>
                    ) : (
                      shownProblems.slice(0, SHOWN_PROBLEMS).map((row) => {
                        const info = spec.labelOf ? spec.labelOf(row) : { title: '', ref: '' }
                        return (
                          <tr key={row.row_no}>
                            <td className="mono">{row.row_no}</td>
                            <td>
                              {info.title || <span className="muted">—</span>}
                              {info.ref && <div className="muted small mono">{info.ref}</div>}
                            </td>
                            <td className="small">
                              {row.errors.map((p, i) => (
                                <div key={`e${i}`} style={{ color: 'var(--danger)' }}>✕ {p.column ? `${p.column}: ` : ''}{p.message}</div>
                              ))}
                              {row.warnings.map((p, i) => (
                                <div key={`w${i}`} className="muted">! {p.column ? `${p.column}: ` : ''}{p.message}</div>
                              ))}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
              {shownProblems.length > SHOWN_PROBLEMS && (
                <p className="muted small">Showing the first {SHOWN_PROBLEMS}; the download has them all.</p>
              )}
              <button
                type="button"
                className="btn secondary"
                style={{ marginTop: 8 }}
                onClick={() => downloadText(`${file.name.replace(/\.csv$/i, '')}-problems.csv`, '\uFEFF' + problemsCsv(problems, { labelOf: spec.labelOf }))}
              >
                Download the rows with problems (CSV)
              </button>
            </>
          )}

          {fullyChecked && !checking && job.status === 'checking' && (
            <div style={{ marginTop: 16 }}>
              {job.error_rows > 0 && (
                <>
                  <div className="alert error">
                    {job.error_rows} row{job.error_rows === 1 ? ' has' : 's have'} errors. Fix them in the file and check it again, or import the other rows and leave these out.
                  </div>
                  <label className="inline-check">
                    <input type="checkbox" checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} />
                    Leave out the {job.error_rows} row{job.error_rows === 1 ? '' : 's'} with errors
                  </label>
                </>
              )}
              <div className="row-actions" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={importing || toImport === 0 || (job.error_rows > 0 && !skipErrors)}
                  aria-busy={importing}
                  onClick={runImport}
                >
                  {importing ? 'Importing…' : `Import ${toImport.toLocaleString('en-IN')} ${toImport === 1 ? spec.singular : spec.plural}`}
                </button>
                <button type="button" className="btn secondary" disabled={importing} onClick={reset}>Start again</button>
              </div>
            </div>
          )}

          {job?.status === 'failed' && (
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn" onClick={startCheck}>Check the file again</button>
              <span className="muted small">Nothing was imported.</span>
            </div>
          )}
        </div>
      )}

      {step === 'done' && job && (
        <div className="panel">
          <div className="alert success">
            {job.created.toLocaleString('en-IN')} {job.created === 1 ? spec.singular : spec.plural} added
            {job.updated > 0 && `, ${job.updated.toLocaleString('en-IN')} updated`}
            {job.skipped > 0 && `, ${job.skipped.toLocaleString('en-IN')} left out`} from {job.file_name}.
          </div>
          {spec.doneNote && <p className="muted small">{spec.doneNote}</p>}
          <div className="row-actions">
            {spec.doneTo && <Link className="btn" to={spec.doneTo}>{spec.doneLabel || 'View records'}</Link>}
            <button type="button" className="btn secondary" onClick={reset}>Import another file</button>
          </div>
        </div>
      )}

      <h3 style={{ margin: '24px 0 8px', fontSize: 15 }}>Recent {spec.label.toLowerCase()} imports</h3>
      <ErrorBanner error={recent.error} onRetry={recent.reload} />
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>File</th>
              <th>Started</th>
              <th>Status</th>
              <th>Rows</th>
              <th>Added</th>
              <th>Updated</th>
              <th>Left out</th>
            </tr>
          </thead>
          <tbody>
            {recent.loading ? (
              <TableSkeleton cols={7} />
            ) : (recent.data ?? []).length === 0 ? (
              <tr><td colSpan={7} className="center-note">No imports yet.</td></tr>
            ) : (
              recent.data.map((j) => (
                <tr key={j.id}>
                  <td>
                    {j.file_name}
                    {j.failure && <div className="small" style={{ color: 'var(--danger)' }}>{j.failure}</div>}
                  </td>
                  <td className="muted small">{j.started_at ? formatDate(j.started_at.slice(0, 10)) : '—'} · {j.started_by?.name || '—'}</td>
                  <td><StatusBadge status={j.status === 'checking' ? 'draft' : j.status === 'imported' ? 'done' : 'failed'} label={j.status === 'checking' ? 'Not imported' : j.status === 'imported' ? 'Imported' : 'Failed'} /></td>
                  <td>{j.total_rows.toLocaleString('en-IN')}</td>
                  <td>{j.created.toLocaleString('en-IN')}</td>
                  <td>{j.updated.toLocaleString('en-IN')}</td>
                  <td>{j.skipped.toLocaleString('en-IN')}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
