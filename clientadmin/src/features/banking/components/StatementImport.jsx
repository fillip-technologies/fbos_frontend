import { useMemo, useState } from 'react'
import { bankingApi } from '@/features/banking/api.js'
import {
  extractCsvGrid,
  extractWorkbookGrid,
  guessHeaderRow,
  guessStatementMapping,
  rowsFromGrid,
  statementMappingProblems,
  statementProblemsCsv,
  statementRowValues,
  toBackendMapping,
} from '@/features/banking/statementImport.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/shared/components/csv-import.css'
import { SKIP, batches, decodeCsv } from '@/shared/utils/csvImport.js'
import { money } from '@/features/finance/utils.js'

const SEVERITY_BADGE = { error: 'rejected', warning: 'pending', duplicate: 'closed' }
const SEVERITY_LABEL = { error: 'Error', warning: 'Warning', duplicate: 'Already imported' }

const STEP_ORDER = ['file', 'columns', 'check', 'done']
const PREVIEW_ROWS = 5
const count = (value) => Number(value ?? 0).toLocaleString('en-IN')

// Standalone statement import wizard (CSV, XLS, XLSX) for a single money account.
// Does not use CsvImportWizard because statements need XLS/XLSX support, a header-row picker,
// date-format selection, and pre-filling from the account's saved mapping.
export default function StatementImport(props) {
  const { orgId } = useActiveOrg()
  return <Wizard key={`${orgId || 'none'}:${props.account?.id || 'none'}`} {...props} />
}

function Wizard({ account, onImported, onCancel }) {
  const { orgId } = useActiveOrg()
  const format = useQuery(
    ['banking-import-format', orgId],
    (o) => bankingApi.importFormat(orgId, o),
    { enabled: Boolean(orgId), staleTime: 300000 },
  )

  const [step, setStep] = useState('file')
  const [fileName, setFileName] = useState('')
  const [grid, setGrid] = useState([])
  const [dateCols, setDateCols] = useState([])
  const [headerRowIndex, setHeaderRowIndex] = useState(0)
  const [mapping, setMapping] = useState({})
  const [mappingSource, setMappingSource] = useState('generic')
  const [dateFormat, setDateFormat] = useState('DD/MM/YYYY')
  const [fileProblem, setFileProblem] = useState(null)
  const [job, setJob] = useState(null)
  const [problemRows, setProblemRows] = useState([])
  const [problemFilter, setProblemFilter] = useState('error')
  const [checking, setChecking] = useState(false)
  const [skipErrors, setSkipErrors] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState(null)

  const fields = format.data?.fields ?? []
  const dateFormats = format.data?.date_formats ?? ['DD/MM/YYYY', 'DD-MM-YYYY', 'DD-Mon-YYYY', 'DD/MM/YY', 'YYYY-MM-DD']
  const batchSize = format.data?.max_batch_rows ?? 500

  const { headers, rows } = useMemo(() => rowsFromGrid(grid, headerRowIndex), [grid, headerRowIndex])
  const matchProblems = useMemo(
    () => (headers.length > 0 ? statementMappingProblems(mapping, headers) : []),
    [mapping, headers],
  )
  const allBatches = useMemo(
    () => (rows.length > 0 ? batches(rows.map((r) => statementRowValues(r, headers, mapping)), batchSize) : []),
    [rows, headers, mapping, batchSize],
  )

  function applyHeaderRow(nextGrid, rowIdx, nextDateCols = dateCols) {
    setHeaderRowIndex(rowIdx)
    const sliced = rowsFromGrid(nextGrid, rowIdx)
    const guessed = guessStatementMapping(sliced.headers, fields, account?.statement_mapping)
    setMapping(guessed.mapping)
    setMappingSource(guessed.source)
    const dateColIdx = Object.entries(guessed.mapping).find(([, field]) => field === 'date')?.[0]
    if (dateColIdx != null && nextDateCols.includes(Number(dateColIdx)) && dateFormats.includes('DD/MM/YYYY')) {
      setDateFormat('DD/MM/YYYY')
    } else if (guessed.dateFormat && dateFormats.includes(guessed.dateFormat)) {
      setDateFormat(guessed.dateFormat)
    } else if (account?.statement_mapping?.date_format && dateFormats.includes(account.statement_mapping.date_format)) {
      setDateFormat(account.statement_mapping.date_format)
    }
  }

  function reset() {
    setStep('file')
    setFileName('')
    setGrid([])
    setDateCols([])
    setHeaderRowIndex(0)
    setMapping({})
    setMappingSource('generic')
    setFileProblem(null)
    setJob(null)
    setProblemRows([])
    setSkipErrors(false)
    setError(null)
  }

  async function takeFile(chosen) {
    if (!chosen) return
    reset()
    const lower = chosen.name.toLowerCase()
    if (!lower.endsWith('.csv') && !lower.endsWith('.xls') && !lower.endsWith('.xlsx')) {
      setFileProblem('Choose a .csv, .xls or .xlsx statement file.')
      return
    }
    try {
      let extracted
      if (lower.endsWith('.csv')) {
        const { text } = decodeCsv(await chosen.arrayBuffer())
        extracted = extractCsvGrid(text)
      } else {
        const [buf, XLSX] = await Promise.all([chosen.arrayBuffer(), import('xlsx')])
        extracted = extractWorkbookGrid(buf, XLSX)
      }
      if (extracted.problems.length) {
        setFileProblem(extracted.problems[0])
        return
      }
      if (!extracted.grid.length) {
        setFileProblem('No rows were found in that file.')
        return
      }
      const guessedIdx = guessHeaderRow(extracted.grid)
      const detectedDateCols = extracted.dateCols || []
      setFileName(chosen.name)
      setGrid(extracted.grid)
      setDateCols(detectedDateCols)
      applyHeaderRow(extracted.grid, guessedIdx, detectedDateCols)
      setStep('columns')
    } catch (err) {
      setFileProblem(err?.message || 'Could not read that statement file.')
    }
  }

  async function loadProblemRows(importId, filter = problemFilter) {
    const res = await bankingApi.importRows(orgId, importId, { problem: filter, page: 1, limit: 200 })
    setProblemRows(res.data || [])
  }

  async function runCheck() {
    setChecking(true)
    setError(null)
    try {
      const started = await bankingApi.startImport(orgId, account.id, {
        file_name: fileName,
        mapping: toBackendMapping(mapping, headers),
        date_format: dateFormat,
      })
      let latest = started
      for (const batch of allBatches) {
        const checked = await bankingApi.checkImportRows(orgId, started.id, { rows: batch })
        latest = checked.bank_import
      }
      setJob(latest)
      const initialFilter = latest.rows_error > 0 ? 'error' : latest.rows_warning > 0 ? 'warning' : 'duplicate'
      setProblemFilter(initialFilter)
      await loadProblemRows(latest.id, initialFilter)
      setStep('check')
    } catch (err) {
      setError(err)
    } finally {
      setChecking(false)
    }
  }

  async function switchProblemFilter(nextFilter) {
    setProblemFilter(nextFilter)
    if (!job) return
    try {
      await loadProblemRows(job.id, nextFilter)
    } catch (err) {
      setError(err)
    }
  }

  async function downloadProblems() {
    if (!job) return
    try {
      const [errs, warns, dups] = await Promise.all([
        bankingApi.importRows(orgId, job.id, { problem: 'error', page: 1, limit: 500 }),
        bankingApi.importRows(orgId, job.id, { problem: 'warning', page: 1, limit: 500 }),
        bankingApi.importRows(orgId, job.id, { problem: 'duplicate', page: 1, limit: 500 }),
      ])
      const byRow = new Map()
      for (const r of [...(errs.data || []), ...(warns.data || []), ...(dups.data || [])]) {
        byRow.set(r.row_no, r)
      }
      const csv = statementProblemsCsv(Array.from(byRow.values()).sort((a, b) => a.row_no - b.row_no))
      downloadText(`${fileName.replace(/\.[^.]+$/, '')}-problems.csv`, '\uFEFF' + csv)
    } catch (err) {
      setError(err)
    }
  }

  async function finishImport() {
    if (!job) return
    setImporting(true)
    setError(null)
    try {
      const finished = await bankingApi.runImport(orgId, job.id, { skip_errors: skipErrors })
      setJob(finished)
      setStep('done')
      invalidate(['banking-accounts', orgId])
      invalidate(['banking-transactions', orgId])
      if (onImported) onImported(finished)
    } catch (err) {
      setError(err)
    } finally {
      setImporting(false)
    }
  }

  if (format.loading && !format.data) return <PanelSkeleton />
  if (format.error) return <ErrorBanner error={format.error} onRetry={format.reload} />

  const stepIndex = STEP_ORDER.indexOf(step)
  const canImport = job && job.rows_new > 0 && (job.rows_error === 0 || skipErrors)

  return (
    <div className="panel" style={{ padding: 20 }}>
      <div className="row-between" style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>Import statement: {account?.name}</h3>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            Upload a CSV, XLS or XLSX export from your bank or gateway. Every row is checked before anything is added.
          </p>
        </div>
        {onCancel && (
          <button type="button" className="btn secondary small-btn" onClick={onCancel}>Close</button>
        )}
      </div>

      <div className="csv-steps segmented" role="tablist">
        {[['file', '1. Choose file'], ['columns', '2. Match columns'], ['check', '3. Review'], ['done', '4. Done']].map(([key, label], idx) => (
          <button key={key} type="button" disabled className={idx === stepIndex ? 'active' : ''}>
            {label}
          </button>
        ))}
      </div>

      <ErrorBanner error={error} />

      {step === 'file' && (
        <div className="csv-file-step">
          <label className="csv-drop">
            <input
              type="file"
              accept=".csv,.xls,.xlsx"
              onChange={(e) => {
                takeFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <span className="csv-drop-title">Drop a statement file here, or <span className="csv-drop-action">browse</span></span>
            <span className="csv-drop-note">Supports CSV, XLS and XLSX. Amounts are checked as exact decimals on the server.</span>
            {fileProblem && <div className="alert error">{fileProblem}</div>}
          </label>
          <div className="csv-needs panel" style={{ padding: 16 }}>
            <h3>What the file needs</h3>
            <dl>
              <div>
                <dt>Required columns</dt>
                <dd>
                  <span className="csv-col is-needed">Date</span>
                  <span className="csv-col is-needed">Description</span>
                </dd>
              </div>
              <div>
                <dt>One amount style</dt>
                <dd>
                  <span className="csv-col">Debit + Credit</span>
                  <span className="csv-col">Amount (signed)</span>
                  <span className="csv-col">Amount + Dr/Cr</span>
                </dd>
              </div>
              <div>
                <dt>Optional</dt>
                <dd>
                  <span className="csv-col">Reference / UTR</span>
                  <span className="csv-col">Balance</span>
                  <span className="csv-col">Value date</span>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {step === 'columns' && (
        <div>
          <div className="row-actions" style={{ flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Header row</span>
              <select
                value={headerRowIndex}
                onChange={(e) => applyHeaderRow(grid, Number(e.target.value))}
              >
                {grid.slice(0, Math.min(grid.length, 30)).map((r, idx) => (
                  <option key={idx} value={idx}>
                    Row {idx + 1}: {r.filter(Boolean).slice(0, 4).join(' | ') || '(blank)'}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">Date format</span>
              <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value)}>
                {dateFormats.map((fmt) => (
                  <option key={fmt} value={fmt}>{fmt}</option>
                ))}
              </select>
            </label>
            <div className="muted small" style={{ alignSelf: 'flex-end', paddingBottom: 8 }}>
              {count(rows.length)} statement row{rows.length === 1 ? '' : 's'} found in <strong>{fileName}</strong>
              {mappingSource === 'saved' && ' · Using saved mapping from last import'}
            </div>
          </div>

          {matchProblems.length > 0 && (
            <div className="alert error" style={{ marginBottom: 12 }}>
              {matchProblems.map((p) => <div key={p}>{p}</div>)}
            </div>
          )}

          <div className="table-wrap csv-map" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>File column</th>
                  <th>Sample values</th>
                  <th>Maps to</th>
                </tr>
              </thead>
              <tbody>
                {headers.map((header, idx) => {
                  const chosenField = mapping[idx] || SKIP
                  const samples = rows.slice(0, PREVIEW_ROWS).map((r) => r.cells[idx]).filter(Boolean).slice(0, 3)
                  return (
                    <tr key={idx} className={chosenField === SKIP ? 'is-left-out' : ''}>
                      <td>{header || <span className="muted">(blank)</span>}</td>
                      <td className="muted small">{samples.join(' · ') || '—'}</td>
                      <td>
                        <select
                          value={chosenField}
                          onChange={(e) => setMapping((prev) => ({ ...prev, [idx]: e.target.value }))}
                        >
                          <option value={SKIP}>Ignore column</option>
                          {fields.map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.label}{f.required ? ' *' : ''}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="row-actions">
            <button type="button" className="btn secondary" onClick={reset}>Choose another file</button>
            <button
              type="button"
              className="btn"
              disabled={matchProblems.length > 0 || rows.length === 0 || checking}
              aria-busy={checking}
              onClick={runCheck}
            >
              {checking ? 'Checking…' : 'Check statement'}
            </button>
          </div>
        </div>
      )}

      {step === 'check' && job && (
        <div>
          <div className="kpis csv-counts" style={{ marginBottom: 14 }}>
            <div className="kpi">
              <div className="kpi-label">New lines</div>
              <div className="kpi-value">{count(job.rows_new)}</div>
            </div>
            <div className={`kpi ${job.rows_duplicate === 0 ? 'is-none' : ''}`}>
              <div className="kpi-label">Already imported</div>
              <div className="kpi-value">{count(job.rows_duplicate)}</div>
            </div>
            <div className={`kpi ${job.rows_error > 0 ? 'is-bad' : 'is-none'}`}>
              <div className="kpi-label">Errors</div>
              <div className="kpi-value">{count(job.rows_error)}</div>
            </div>
            <div className={`kpi ${job.rows_warning === 0 ? 'is-none' : ''}`}>
              <div className="kpi-label">Balance warnings</div>
              <div className="kpi-value">{count(job.rows_warning)}</div>
            </div>
          </div>

          {job.warnings?.map((w) => (
            <div key={w} className="alert warning" style={{ marginBottom: 12 }}>{w}</div>
          ))}

          {(job.rows_error > 0 || job.rows_warning > 0 || job.rows_duplicate > 0) && (
            <div style={{ marginBottom: 16 }}>
              <div className="row-between" style={{ marginBottom: 8 }}>
                <div className="version-tabs">
                  {[['error', `Errors (${job.rows_error})`], ['warning', `Warnings (${job.rows_warning})`], ['duplicate', `Already imported (${job.rows_duplicate})`]].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={problemFilter === key ? 'version-tab active' : 'version-tab'}
                      onClick={() => switchProblemFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button type="button" className="btn secondary small-btn" onClick={downloadProblems}>Download problem rows</button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Date</th>
                      <th>Description</th>
                      <th>Issue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {problemRows.length === 0 ? (
                      <tr><td colSpan={4} className="muted small">No rows in this filter.</td></tr>
                    ) : (
                      problemRows.map((row) => (
                        <tr key={row.id}>
                          <td>{row.row_no}</td>
                          <td>{row.values?.date || '—'}</td>
                          <td>{row.values?.description || '—'}</td>
                          <td>
                            {(row.problems || []).map((p, idx) => (
                              <div key={idx} className="small">
                                <StatusBadge status={SEVERITY_BADGE[p.severity] || 'inactive'} label={SEVERITY_LABEL[p.severity] || p.severity} /> {p.issue}
                              </div>
                            ))}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {job.rows_error > 0 && (
            <label className="row-actions small" style={{ marginBottom: 12 }}>
              <input type="checkbox" checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} />
              <span>Skip rows with errors and import the {count(job.rows_new)} valid line{job.rows_new === 1 ? '' : 's'}</span>
            </label>
          )}

          <div className="row-actions">
            <button type="button" className="btn secondary" onClick={() => setStep('columns')}>Back to mapping</button>
            <button
              type="button"
              className="btn"
              disabled={!canImport || importing}
              aria-busy={importing}
              onClick={finishImport}
            >
              {importing ? 'Importing…' : `Import ${count(job.rows_new)} line${job.rows_new === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && job && (
        <div>
          <div className="alert success" style={{ marginBottom: 12 }}>
            Imported {count(job.rows_new)} statement line{job.rows_new === 1 ? '' : 's'} into {account?.name}.
            {job.closing_balance != null && ` Closing balance: ${money(job.closing_balance)}.`}
          </div>
          <div className="row-actions">
            <button type="button" className="btn secondary" onClick={reset}>Import another file</button>
            {onCancel && <button type="button" className="btn" onClick={onCancel}>Done</button>}
          </div>
        </div>
      )}
    </div>
  )
}
