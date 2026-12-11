import { useMemo, useState } from 'react'
import { importJobDescriptions } from '@/features/people/api.js'
import '@/features/people/jobDescriptions.css'
import { IMPORT_COLUMNS, IMPORT_TEMPLATE_CSV } from '@/features/people/jobDescriptions.js'
import { invalidate } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Dialog from '@/shared/components/Dialog.jsx'
import { SKIP, guessMapping, mappingProblems, readCsv, rowValues } from '@/shared/utils/csvImport.js'

const MAX_ROWS = 5000

const COLUMN_LABELS = {
  designation_code: 'Designation code',
  designation: 'Designation',
  job_family: 'Job family',
  level: 'Level',
  area: 'Area',
  responsibility: 'Responsibility',
  frequency: 'How often',
  weight_pct: 'Weight %',
  measure: 'Measured by',
  target: 'Target',
}

const FORMAT_COLUMNS = IMPORT_COLUMNS.map((key) => ({
  key,
  label: COLUMN_LABELS[key] || key,
  required: key === 'responsibility' ? 'yes' : 'no',
}))

const buildPayloadRows = (rows, headers, headerMapping) =>
  rows.map((row) => {
    const { values } = rowValues(row, headers, headerMapping)
    const clean = {}
    for (const [k, v] of Object.entries(values)) {
      const trimmed = v == null ? '' : String(v).trim()
      if (trimmed !== '') clean[k] = trimmed
    }
    return clean
  })

// Import designations and draft responsibilities from one CSV file (check first, then apply).
export default function JobDescriptionImportDialog({ orgId, onClose, onImported }) {
  const [fileState, setFileState] = useState(null) // { name, headers, rows, problems }
  const [fieldToHeader, setFieldToHeader] = useState({})
  const [checkResult, setCheckResult] = useState(null)
  const [checkedRows, setCheckedRows] = useState(null)
  const [busyAction, setBusyAction] = useState(null) // 'check' | 'import' | null
  const [error, setError] = useState(null)

  const downloadTemplate = () => {
    const blob = new Blob([IMPORT_TEMPLATE_CSV], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'job_descriptions_template.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const onFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setCheckResult(null)
    setCheckedRows(null)
    try {
      const text = await file.text()
      const parsed = readCsv(text)
      const guessed = guessMapping(parsed.headers, FORMAT_COLUMNS, { allowExtra: false })
      const byField = Object.fromEntries(IMPORT_COLUMNS.map((col) => [col, '']))
      Object.entries(guessed).forEach(([idx, key]) => {
        if (key && key !== SKIP && byField[key] === '') {
          byField[key] = String(idx)
        }
      })
      setFileState({ name: file.name, ...parsed })
      setFieldToHeader(byField)
    } catch (err) {
      setError(err)
    }
  }

  const { headerMapping, matchProblems } = useMemo(() => {
    if (!fileState) return { headerMapping: {}, matchProblems: [] }
    const mapping = Object.fromEntries(fileState.headers.map((_, idx) => [idx, SKIP]))
    const headerUsers = new Map()
    for (const key of IMPORT_COLUMNS) {
      const rawIdx = fieldToHeader[key]
      if (rawIdx === '' || rawIdx == null) continue
      const idx = Number(rawIdx)
      ;(headerUsers.get(idx) || headerUsers.set(idx, []).get(idx)).push(key)
      mapping[idx] = key
    }
    const problems = mappingProblems(mapping, fileState.headers, FORMAT_COLUMNS, (byKey, list) => {
      if (!byKey.designation_code && !byKey.designation) {
        list.push('Match a column to either Designation code or Designation.')
      }
      for (const [idx, keys] of headerUsers.entries()) {
        if (keys.length > 1) {
          const headerName = fileState.headers[idx] || `Column ${idx + 1}`
          list.push(
            `${headerName} is matched to ${keys.map((k) => COLUMN_LABELS[k] || k).join(' and ')}; match each field to its own column.`,
          )
        }
      }
    })
    return { headerMapping: mapping, matchProblems: problems }
  }, [fileState, fieldToHeader])

  const tooManyRows = Boolean(fileState && fileState.rows.length > MAX_ROWS)
  const noRows = Boolean(fileState && fileState.rows.length === 0)
  const canCheck = Boolean(
    fileState &&
      !tooManyRows &&
      !noRows &&
      matchProblems.length === 0 &&
      fileState.problems.length === 0 &&
      !busyAction,
  )

  const setFieldHeader = (field, headerIdx) => {
    setFieldToHeader((prev) => ({ ...prev, [field]: headerIdx }))
    setCheckResult(null)
    setCheckedRows(null)
  }

  const runCheck = async () => {
    if (!canCheck || !fileState) return
    setBusyAction('check')
    setError(null)
    try {
      const payloadRows = buildPayloadRows(fileState.rows, fileState.headers, headerMapping)
      const res = await importJobDescriptions(payloadRows, false)
      setCheckedRows(payloadRows)
      setCheckResult(res)
    } catch (err) {
      setError(err)
    } finally {
      setBusyAction(null)
    }
  }

  const runImport = async () => {
    if (!checkedRows || !checkResult || checkResult.error_rows !== 0) return
    setBusyAction('import')
    setError(null)
    try {
      const res = await importJobDescriptions(checkedRows, true)
      invalidate(['job-profiles', orgId])
      invalidate(['job-profile', orgId])
      invalidate(['job-description-versions', orgId])
      onImported?.(res)
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setBusyAction(null)
    }
  }

  const problemRows = (checkResult?.rows || []).filter((r) => (r.errors || []).length > 0)

  return (
    <Dialog title="Import designations and responsibilities" onClose={onClose} wide>
      <ErrorBanner error={error} />

      <div className="jd-section">
        <h3>1. Pick a CSV file</h3>
        <div className="toolbar" style={{ marginBottom: 8 }}>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            onChange={onFileChange}
            disabled={Boolean(busyAction)}
          />
          <button type="button" className="link-btn" onClick={downloadTemplate}>
            Download template
          </button>
        </div>

        {fileState && (
          <p className="muted small" style={{ margin: '0 0 8px' }}>
            {fileState.name} · {fileState.rows.length} {fileState.rows.length === 1 ? 'row' : 'rows'}
          </p>
        )}

        {fileState?.problems?.length > 0 && (
          <div className="alert error">
            <span>{fileState.problems.join(' ')}</span>
          </div>
        )}

        {tooManyRows && (
          <div className="alert error">
            <span>At most {MAX_ROWS} rows at once. Split the file.</span>
          </div>
        )}

        {noRows && (
          <div className="alert warning">
            <span>No data rows found in this file.</span>
          </div>
        )}
      </div>

      {fileState && !tooManyRows && !noRows && (
        <div className="jd-section">
          <h3>2. Match columns</h3>
          <div className="grid-2">
            {IMPORT_COLUMNS.map((col) => (
              <div key={col} className="field">
                <label htmlFor={`jd-imp-${col}`}>{COLUMN_LABELS[col] || col}</label>
                <select
                  id={`jd-imp-${col}`}
                  value={fieldToHeader[col] ?? ''}
                  disabled={Boolean(busyAction)}
                  onChange={(e) => setFieldHeader(col, e.target.value)}
                >
                  <option value="">Do not use</option>
                  {fileState.headers.map((header, idx) => (
                    <option key={`${idx}-${header}`} value={String(idx)}>
                      {header || `Column ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {matchProblems.length > 0 && (
            <div className="alert error" style={{ marginTop: 4 }}>
              <div>
                {matchProblems.map((p, idx) => (
                  <div key={idx}>{p}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {checkResult && (
        <div className="jd-section">
          <h3>3. Check results</h3>
          <div className={`alert ${checkResult.error_rows === 0 ? 'success' : 'warning'}`} style={{ marginBottom: 10 }}>
            <span>
              {checkResult.designations_created} new designations, {checkResult.drafts_written} drafts to fill,{' '}
              {checkResult.error_rows} rows with problems
            </span>
          </div>

          {problemRows.length > 0 && (
            <div className="panel" style={{ padding: 0, overflowX: 'auto', maxHeight: 240, marginBottom: 10 }}>
              <table className="table-plain compact">
                <thead>
                  <tr>
                    <th style={{ width: 70 }}>Row</th>
                    <th style={{ width: 170 }}>Designation code</th>
                    <th>Problems</th>
                  </tr>
                </thead>
                <tbody>
                  {problemRows.map((r) => (
                    <tr key={r.row}>
                      {/* The backend counts data rows from 1; show the row number the spreadsheet shows. */}
                      <td>{fileState?.rows[r.row - 1]?.rowNo ?? r.row}</td>
                      <td className="mono">{r.designation_code || '—'}</td>
                      <td>{r.errors.join('; ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="muted small" style={{ margin: 0 }}>
            Importing replaces the draft of each designation in the file. Published versions are not touched.
          </p>
        </div>
      )}

      <div className="dialog-actions">
        <button type="button" className="btn secondary" onClick={onClose} disabled={Boolean(busyAction)}>
          Cancel
        </button>
        {fileState && !tooManyRows && !noRows && (
          <button
            type="button"
            className={checkResult?.error_rows === 0 ? 'btn secondary' : 'btn'}
            onClick={runCheck}
            disabled={!canCheck}
            aria-busy={busyAction === 'check'}
          >
            {busyAction === 'check' ? 'Checking...' : 'Check'}
          </button>
        )}
        {checkResult && checkResult.error_rows === 0 && (
          <button
            type="button"
            className="btn"
            onClick={runImport}
            disabled={Boolean(busyAction)}
            aria-busy={busyAction === 'import'}
          >
            {busyAction === 'import' ? 'Importing...' : 'Import'}
          </button>
        )}
      </div>
    </Dialog>
  )
}
