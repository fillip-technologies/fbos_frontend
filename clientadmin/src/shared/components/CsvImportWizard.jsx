import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import FileFormatPanel, { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/shared/components/csv-import.css'
import {
  KEEP,
  SKIP,
  batches,
  checkSummary,
  decodeCsv,
  guessMapping,
  mappingProblems,
  problemsCsv,
  readCsv,
  rowValues,
} from '@/shared/utils/csvImport.js'
import { formatDate } from '@/shared/utils/format.js'

const STEP_ORDER = ['file', 'columns', 'check', 'done']
const SHOWN_PROBLEMS = 200
const count = (value) => Number(value ?? 0).toLocaleString('en-IN')

// Reusable check-first CSV import wizard driven by a spec descriptor in shared/api/imports.js.
// A file checked in one company must never be imported into another: switching company starts over.
export default function CsvImportWizard(props) {
  const { orgId } = useActiveOrg()
  return <Wizard key={orgId || 'none'} {...props} />
}

function Wizard({ spec, embedded = false }) {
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
  const templateCsv = () => downloadText(spec.templateFileName, '﻿' + format.data.template_csv)
  const allBatches = useMemo(
    () => (file ? batches(file.rows.map((row) => rowValues(row, file.headers, mapping)), batchSize) : []),
    [file, mapping, batchSize],
  )
  const matchProblems = file
    ? mappingProblems(mapping, file.headers, spec.extraMappingCheck ? [] : columns, spec.extraMappingCheck)
    : []
  const matched = Object.values(mapping).filter((key) => key !== KEEP && key !== SKIP).length
  const kept = Object.values(mapping).filter((key) => key === KEEP).length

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

  async function takeFile(chosen) {
    if (!chosen) return
    reset()
    if (!/\.csv$/i.test(chosen.name)) {
      setFileProblem('Choose a .csv file. In Excel: File → Save As → CSV UTF-8, then choose that file.')
      return
    }
    const { text, encoding } = decodeCsv(await chosen.arrayBuffer())
    const { headers, rows, problems } = readCsv(text)
    if (problems.length) return setFileProblem(`The file can't be read as CSV: ${problems[0]}`)
    if (!headers.some(Boolean)) return setFileProblem('The first row must hold the column names.')
    if (rows.length === 0) return setFileProblem(`The file has column names but no ${spec.plural}.`)
    if (rows.length > maxRows) {
      return setFileProblem(`The file has ${count(rows.length)} rows; at most ${count(maxRows)} can be imported at once. Split it into smaller files.`)
    }
    setFile({ name: chosen.name, headers, rows, encoding })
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
          ...(spec.noUpdate ? {} : { update_existing: updateExisting }),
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
  const errorsOf = (row) => row.errors || []
  const warningsOf = (row) => row.warnings || []
  const shownProblems = problems.filter((r) =>
    show === 'errors' ? errorsOf(r).length : show === 'warnings' ? warningsOf(r).length && !errorsOf(r).length : true,
  )
  const fullyChecked = job && job.checked_rows === job.total_rows && checkedBatches === allBatches.length
  const toImport = job ? job.to_create + (job.to_update ?? 0) : 0

  return (
    <div>
      {!embedded && (
        <div className="page-head">
          <div>
            <h1>Import {spec.plural}</h1>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              Bring in {spec.plural} from a CSV file. Every row is checked before anything is saved.
            </p>
          </div>
          {spec.backTo && (
            <div className="row-actions">
              <Link className="btn secondary" to={spec.backTo}>{spec.backLabel || 'Back'}</Link>
            </div>
          )}
        </div>
      )}

      <ImportSteps step={step} file={file} matched={matched} job={job} plural={spec.plural} />

      <ErrorBanner error={format.error} onRetry={format.reload} />

      {step === 'file' && (
        <>
          <div className="csv-file-step">
            <div>
              <DropZone id={`csv-file-${spec.key}`} disabled={!format.data} onFile={takeFile} />
              {fileProblem && <div className="alert error" role="alert" style={{ marginTop: 12 }}>{fileProblem}</div>}
            </div>
            {format.loading ? <PanelSkeleton /> : format.data && <FileNeeds format={format.data} fileNote={spec.fileNote} onDownload={templateCsv} />}
          </div>
          {format.data && (
            <FileFormatPanel
              format={format.data}
              open={false}
              summary={`Every column, the rules and examples (${columns.length} columns)`}
              showDownload={false}
              templateFileName={spec.templateFileName}
              allowExtra={Boolean(spec.allowExtra)}
              extraNote={spec.keepLabel || 'Kept as imported details.'}
            />
          )}
        </>
      )}

      {step === 'columns' && file && (
        <div className="panel">
          <p style={{ marginTop: 0 }}>
            <strong>{file.name}</strong> has {count(file.rows.length)} {file.rows.length === 1 ? 'row' : 'rows'}.{' '}
            {matched} of its {file.headers.length} columns are matched{kept > 0 ? ` and ${kept} kept as extra details` : ''}; check where each one goes.
          </p>
          {file.encoding !== 'utf-8' && (
            <div className="alert warning" style={{ marginBottom: 12 }}>
              This file wasn’t saved as CSV UTF-8, so letters outside English (accents, Hindi and other scripts) may be
              wrong or shown as “?”. Check the first rows below; if they look wrong, in Excel use File → Save As → CSV UTF-8
              and choose the file again.
            </div>
          )}
          <div style={{ overflowX: 'auto' }}>
            <table className="csv-map">
              <thead>
                <tr>
                  <th>Column in your file</th>
                  <th>First row</th>
                  <th>Goes to</th>
                </tr>
              </thead>
              <tbody>
                {file.headers.map((header, index) => (
                  <tr key={index} className={(mapping[index] ?? SKIP) === SKIP ? 'is-left-out' : undefined}>
                    <td>{header || <span className="muted">(no name)</span>}</td>
                    <td className="small muted">{String(file.rows[0]?.cells[index] ?? '').slice(0, 60) || '—'}</td>
                    <td>
                      <select
                        aria-label={`Where ${header || 'this column'} goes`}
                        value={mapping[index] ?? SKIP}
                        onChange={(e) => setMapping((m) => ({ ...m, [index]: e.target.value }))}
                      >
                        {columns.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label && c.label !== c.key ? `${c.label} (${c.key})` : c.key}
                            {c.required === 'yes' ? ' · needed' : ''}
                          </option>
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
          {!spec.noUpdate && (
            <label className="inline-check" style={{ marginTop: 12 }}>
              <input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} />
              {spec.updateLabel}
            </label>
          )}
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
              ? `Checking ${file.name}: ${count(Math.min(checkedBatches * batchSize, file.rows.length))} of ${count(file.rows.length)} rows…`
              : fullyChecked
                ? `All ${count(job.total_rows)} rows are checked. No ${spec.plural} are saved until you import them.`
                : checkSummary(job) || 'Starting…'}
          </p>
          <div className="progress" aria-hidden="true">
            <span style={{ width: `${allBatches.length ? (checkedBatches / allBatches.length) * 100 : 0}%`, animation: 'none' }} />
          </div>

          {job && (
            <div className="kpi-row csv-counts">
              <CheckCount label="New" value={job.to_create} sub="To add" />
              {!spec.noUpdate && (
                <CheckCount label="To update" value={job.to_update} sub={(job.update_existing ?? updateExisting) ? 'Already in Growth Management' : 'Updating is off'} />
              )}
              <CheckCount label="Already imported" value={job.to_skip} sub="Skipped" />
              <CheckCount label="With errors" value={job.error_rows} sub="Fix them, or leave them out" bad />
            </div>
          )}

          {!checking && error && job?.status !== 'failed' && !fullyChecked && (
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn" onClick={() => check(checkedBatches, job)}>Carry on checking</button>
              <span className="muted small">Rows already checked are kept; nothing has been imported.</span>
            </div>
          )}

          {fullyChecked && !checking && job.status === 'checking' && (
            <div style={{ marginTop: 4 }}>
              {job.error_rows > 0 && (
                <>
                  <div className="alert error">
                    {count(job.error_rows)} row{job.error_rows === 1 ? ' has' : 's have'} errors, listed below. Fix them in the file and
                    check it again, or import the other rows and leave these out.
                  </div>
                  <label className="inline-check">
                    <input type="checkbox" checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} />
                    Leave out the {count(job.error_rows)} row{job.error_rows === 1 ? '' : 's'} with errors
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
                  {importing ? 'Importing…' : `Import ${count(toImport)} ${toImport === 1 ? spec.singular : spec.plural}`}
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

          {problems.length > 0 && (
            <>
              <h3 style={{ margin: '24px 0 8px', fontSize: 15 }}>Rows to look at</h3>
              <div className="version-tabs" role="tablist">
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
                              {errorsOf(row).map((p, i) => (
                                <div key={`e${i}`} style={{ color: 'var(--danger)' }}>✕ {p.column ? `${p.column}: ` : ''}{p.message}</div>
                              ))}
                              {warningsOf(row).map((p, i) => (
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
                onClick={() => downloadText(`${file.name.replace(/\.csv$/i, '')}-problems.csv`, '﻿' + problemsCsv(problems, { labelOf: spec.labelOf }))}
              >
                Download the rows with problems (CSV)
              </button>
            </>
          )}
        </div>
      )}

      {step === 'done' && job && (
        <div className="panel">
          <div className="alert success">
            {count(job.created)} {job.created === 1 ? spec.singular : spec.plural} added
            {job.updated > 0 && `, ${count(job.updated)} updated`}
            {job.skipped > 0 && `, ${count(job.skipped)} left out`} from {job.file_name}.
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
                  <td>{count(j.total_rows)}</td>
                  <td>{count(j.created)}</td>
                  <td>{count(j.updated)}</td>
                  <td>{count(j.skipped)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const DONE_MARK = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.2 4.2L19 7" />
  </svg>
)

// Where the import is, on the same path as a sale's journey: done steps green, this one blue.
function ImportSteps({ step, file, matched, job, plural }) {
  const at = STEP_ORDER.indexOf(step)
  const finished = step === 'done'
  const steps = [
    { label: 'File', sub: file ? file.name : 'Choose a CSV file' },
    { label: 'Columns', sub: file ? `${matched} of ${file.headers.length} matched` : 'Say where each one goes' },
    { label: 'Check', sub: job ? `${count(job.checked_rows)} of ${count(job.total_rows)} rows checked` : 'Every row, before saving' },
    { label: 'Import', sub: finished && job ? `${count(job.created)} ${plural} added` : 'All rows saved together' },
  ]
  return (
    <ol className="journey-path csv-steps" aria-label="Import steps">
      {steps.map((s, i) => {
        const state = finished || i < at ? 'done' : i === at ? 'here' : 'todo'
        return (
          <li
            key={s.label}
            className={`journey-stage ${state === 'here' ? 'is-current is-here' : `is-${state}`}`}
            aria-current={state === 'here' ? 'step' : undefined}
          >
            <span>
              <span className="journey-mark" aria-hidden="true">{state === 'done' ? DONE_MARK : i + 1}</span>
              <span className="journey-text">
                <span className="journey-label">
                  {s.label}
                  <span className="visually-hidden">: {state === 'done' ? 'done' : state === 'here' ? 'you are here' : 'not yet'}</span>
                </span>
                <span className="journey-sub" title={s.sub}>{s.sub}</span>
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

// The file goes here: dropped on it, or chosen with the file picker it opens.
export function DropZone({ id, disabled, onFile }) {
  const [over, setOver] = useState(false)
  return (
    <label
      htmlFor={id}
      className={`csv-drop${over ? ' is-over' : ''}${disabled ? ' is-disabled' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (!disabled) onFile(e.dataTransfer.files?.[0])
      }}
    >
      <svg className="csv-drop-icon" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5" />
        <path d="M12 18v-6" />
        <path d="M9.5 14.5 12 12l2.5 2.5" />
      </svg>
      <span className="csv-drop-title">
        Drop the CSV file here, or <span className="csv-drop-action">choose it</span>
      </span>
      <span className="csv-drop-note">
        In Excel: File → Save As → CSV UTF-8. The file is read in your browser, and no records are saved until you import.
      </span>
      <input
        id={id}
        type="file"
        accept=".csv,text/csv"
        disabled={disabled}
        onChange={(e) => {
          const chosen = e.target.files?.[0]
          e.target.value = ''
          onFile(chosen)
        }}
      />
    </label>
  )
}

const NEEDS = [
  ['yes', 'Needed in every row', true],
  ['email_or_phone', 'Needed: one of these', true],
  ['recommended', 'Recommended', false],
]

// The columns that matter most, from the format the service sends, and its template.
function FileNeeds({ format, fileNote, onDownload }) {
  const columns = format.columns || []
  const groups = NEEDS.map(([need, label, needed]) => ({ label, needed, cols: columns.filter((c) => c.required === need) })).filter((g) => g.cols.length)
  const optional = columns.length - groups.reduce((sum, g) => sum + g.cols.length, 0)
  return (
    <section className="panel csv-needs" aria-label="What the file needs">
      <h3>What the file needs</h3>
      <dl>
        {groups.map((g) => (
          <div key={g.label}>
            <dt>{g.label}</dt>
            <dd>
              {g.cols.map((c) => (
                <span key={c.key} className={`csv-col${g.needed ? ' is-needed' : ''}`} title={c.description || c.label}>{c.key}</span>
              ))}
            </dd>
          </div>
        ))}
        {optional > 0 && (
          <div>
            <dt>Optional</dt>
            <dd className="muted small">{optional} more column{optional === 1 ? '' : 's'}, listed below.</dd>
          </div>
        )}
      </dl>
      <p className="muted small" style={{ margin: 0 }}>
        The first row holds the column names, in any order. Up to {count(format.max_rows ?? 10000)} rows per file.
        {format.date_formats?.length ? ` Dates: ${format.date_formats.join(' or ')}.` : ''}
      </p>
      {fileNote && <p className="muted small" style={{ margin: 0 }}>{fileNote}</p>}
      <div className="row-actions">
        <button type="button" className="btn secondary" onClick={onDownload}>Download template CSV</button>
      </div>
    </section>
  )
}

function CheckCount({ label, value, sub, bad = false }) {
  const n = Number(value ?? 0)
  return (
    <div className={`kpi${bad && n > 0 ? ' is-bad' : ''}${n === 0 ? ' is-none' : ''}`}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{count(n)}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  )
}
