import { useState } from 'react'
import '@/features/people/people.css'
import Papa from 'papaparse'
import { checkAttendanceImport, getAttendanceImportDefaults, runWorkerImport } from '../api.js'
import {
  cleanCodeMap,
  dayCellMeta,
  estimateJsonBytes,
  extractCsvGrid,
  extractWorkbookGrid,
  formatCountsCompact,
  MAX_ATTENDANCE_BYTES,
  MONTH_OPTIONS,
  WEEKDAY_OPTIONS,
} from '../attendanceImport.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const workerOptionLabel = (w) => `${w.worker_code ? `${w.worker_code} · ` : ''}${w.first_name} ${w.last_name}`.trim()

export default function AttendanceImportModal({ workers = [], onClose, onImported }) {
  const [fileName, setFileName] = useState('')
  const [grid, setGrid] = useState(null)
  const [importId, setImportId] = useState(null)
  const [month, setMonth] = useState('')
  const [year, setYear] = useState('')
  const [weeklyOffDays, setWeeklyOffDays] = useState(null) // null -> use company calendar defaults on first check
  const [altSaturday, setAltSaturday] = useState(false)
  const [replaceImported, setReplaceImported] = useState(false)
  const [codeMap, setCodeMap] = useState({})
  const [skipErrors, setSkipErrors] = useState(false)

  const [checking, setChecking] = useState(false)
  const [importing, setImporting] = useState(false)
  const [localError, setLocalError] = useState(null)
  const [error, setError] = useState(null)
  const [checkData, setCheckData] = useState(null)
  const [doneResult, setDoneResult] = useState(null)

  const runCheck = async (overrides = {}) => {
    const activeGrid = overrides.grid ?? grid
    const activeName = overrides.fileName ?? fileName
    if (!activeGrid || !activeName) return

    const nextMonth = overrides.month !== undefined ? overrides.month : month
    const nextYear = overrides.year !== undefined ? overrides.year : year
    const nextWo = overrides.weeklyOffDays !== undefined ? overrides.weeklyOffDays : weeklyOffDays
    const nextAltSat = overrides.altSaturday !== undefined ? overrides.altSaturday : altSaturday
    const nextReplace = overrides.replaceImported !== undefined ? overrides.replaceImported : replaceImported
    const nextMap = cleanCodeMap(overrides.codeMap !== undefined ? overrides.codeMap : codeMap)
    const nextImportId = overrides.importId !== undefined ? overrides.importId : importId

    const payload = {
      import_id: nextImportId || null,
      file_name: activeName,
      month: nextMonth ? Number(nextMonth) : null,
      year: nextYear ? Number(nextYear) : null,
      weekly_off_days: nextWo,
      weekly_off_pattern: nextAltSat ? { SA: [2, 4] } : {},
      replace_imported: Boolean(nextReplace),
      code_map: nextMap,
      grid: activeGrid,
    }

    if (estimateJsonBytes(payload) > MAX_ATTENDANCE_BYTES) {
      setLocalError('The spreadsheet exceeds the 2 MB upload limit.')
      return
    }

    try {
      setChecking(true)
      setLocalError(null)
      setError(null)
      const res = await checkAttendanceImport(payload)
      setCheckData(res)
      setImportId(res.worker_import?.id || null)
      setMonth(String(res.month))
      setYear(String(res.year))
      setWeeklyOffDays(res.weekly_off_days || [])
    } catch (err) {
      setError(err)
    } finally {
      setChecking(false)
    }
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setDoneResult(null)
    setCheckData(null)
    setImportId(null)
    setCodeMap({})
    setLocalError(null)
    setError(null)

    if (file.size > MAX_ATTENDANCE_BYTES) {
      setLocalError('Selected file exceeds 2 MB.')
      return
    }

    try {
      let parsedGrid
      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text()
        parsedGrid = extractCsvGrid(text, Papa)
      } else {
        const [buf, XLSX] = await Promise.all([file.arrayBuffer(), import('xlsx')])
        parsedGrid = extractWorkbookGrid(buf, XLSX)
      }
      if (!parsedGrid || parsedGrid.length === 0) {
        setLocalError('No rows were found in the selected file.')
        return
      }
      setFileName(file.name)
      setGrid(parsedGrid)
      setMonth('')
      setYear('')
      setWeeklyOffDays(null)
      setAltSaturday(false)
      await runCheck({
        grid: parsedGrid,
        fileName: file.name,
        importId: null,
        month: '',
        year: '',
        weeklyOffDays: null,
        altSaturday: false,
        codeMap: {},
      })
    } catch (err) {
      setLocalError(err?.message || 'Could not read spreadsheet file.')
    }
  }

  const unmappedOnlyRows = (checkData?.employees || []).filter(
    (emp) =>
      !emp.worker_id &&
      emp.errors?.length === 1 &&
      emp.errors[0].column === 'emp_code' &&
      emp.errors[0].message.toLowerCase().includes('no employee matches'),
  )
  const unmappedNeeded = unmappedOnlyRows.filter((emp) => !codeMap[emp.emp_code]).length
  const otherErrorRows = Math.max(0, (checkData?.worker_import?.error_rows || 0) - unmappedOnlyRows.length)
  const errorRows = checkData?.worker_import?.error_rows || 0
  const canImport = Boolean(checkData?.worker_import?.id) && !checking && !importing && unmappedNeeded === 0 && (otherErrorRows === 0 || skipErrors)

  const applyCalendarDefaults = async () => {
    if (!month || !year) return
    try {
      const defaults = await getAttendanceImportDefaults({ month: Number(month), year: Number(year) })
      setWeeklyOffDays(defaults.weekly_off_days || [])
      if (grid) await runCheck({ weeklyOffDays: defaults.weekly_off_days || [] })
    } catch (err) {
      setError(err)
    }
  }

  const toggleWeekday = async (dayVal) => {
    const current = weeklyOffDays || []
    const next = current.includes(dayVal) ? current.filter((d) => d !== dayVal) : [...current, dayVal].sort()
    setWeeklyOffDays(next)
    if (grid) await runCheck({ weeklyOffDays: next })
  }

  const toggleAltSaturday = async (checked) => {
    setAltSaturday(checked)
    if (grid) await runCheck({ altSaturday: checked })
  }

  const toggleReplace = async (checked) => {
    setReplaceImported(checked)
    if (grid) await runCheck({ replaceImported: checked })
  }

  const handleImport = async () => {
    if (!checkData?.worker_import?.id) return
    try {
      setImporting(true)
      setError(null)
      const job = await runWorkerImport(checkData.worker_import.id, {
        skip_errors: skipErrors,
        code_map: cleanCodeMap(codeMap),
      })
      setDoneResult(job)
      if (onImported) onImported(job)
    } catch (err) {
      setError(err)
    } finally {
      setImporting(false)
    }
  }

  const activeWo = weeklyOffDays || []

  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget && !importing) onClose() }}>
      <div className="dialog xlarge">
        <div className="dialog-head">
          <h2>Import from attendance machine</h2>
          <button type="button" className="icon-btn" onClick={onClose} disabled={importing} aria-label="Close">×</button>
        </div>
        <div className="dialog-body">
          <ol className="hr-steps" aria-label="Import steps">
            {[['Choose the file', Boolean(grid)], ['Check it', Boolean(checkData)], ['Import', Boolean(doneResult)]].map(([text, done], i, all) => (
              <li key={text} className={done ? 'done' : all.findIndex(([, d]) => !d) === i ? 'here' : ''}>
                <span className="hr-step-no">{done ? '✓' : i + 1}</span>
                {text}
              </li>
            ))}
          </ol>
          {localError && <div className="alert error">{localError}</div>}
          <ErrorBanner error={error} />

          {doneResult ? (
            <div className="alert success">
              <strong>Attendance imported from {doneResult.file_name}.</strong>{' '}
              Employees updated: {doneResult.created + doneResult.updated}, skipped: {doneResult.skipped}.
            </div>
          ) : (
            <>
              <div className="panel" style={{ marginBottom: 14 }}>
                <div className="row-actions wrap" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
                  <div>
                    <label className="small muted" style={{ display: 'block', marginBottom: 4 }}>
                      Select machine export (.xls, .xlsx, or .csv — max 2 MB, 500 employees)
                    </label>
                    <input type="file" accept=".xls,.xlsx,.csv" onChange={handleFileChange} disabled={checking || importing} />
                  </div>
                  {grid && (
                    <button type="button" className="btn secondary" onClick={() => runCheck()} disabled={checking || importing}>
                      {checking ? 'Checking…' : 'Check file'}
                    </button>
                  )}
                </div>

                {checkData && (
                  <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
                    <div className="row-actions wrap">
                      <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        Month
                        <select value={month} onChange={(e) => { setMonth(e.target.value); runCheck({ month: e.target.value }) }}>
                          {MONTH_OPTIONS.map((m) => (
                            <option key={m.value} value={m.value}>{m.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        Year
                        <input
                          type="number"
                          min="2000"
                          max="2100"
                          style={{ width: 88 }}
                          value={year}
                          onChange={(e) => setYear(e.target.value)}
                          onBlur={() => year && runCheck({ year })}
                        />
                      </label>
                      <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input type="checkbox" checked={replaceImported} onChange={(e) => toggleReplace(e.target.checked)} />
                        Replace earlier imported days
                      </label>
                    </div>

                    <div className="row-actions wrap">
                      <span className="small muted">Weekly off days:</span>
                      {WEEKDAY_OPTIONS.map((w) => (
                        <label key={w.value} className="small" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input type="checkbox" checked={activeWo.includes(w.value)} onChange={() => toggleWeekday(w.value)} />
                          {w.label}
                        </label>
                      ))}
                      <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 8 }}>
                        <input type="checkbox" checked={altSaturday} onChange={(e) => toggleAltSaturday(e.target.checked)} />
                        2nd &amp; 4th Saturday off
                      </label>
                      <button type="button" className="btn secondary small" onClick={applyCalendarDefaults} disabled={checking || importing}>
                        Calendar defaults
                      </button>
                    </div>

                    {checkData.holidays?.length > 0 && (
                      <div className="small muted">
                        Holidays in calendar: {checkData.holidays.join(', ')}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {checkData?.unmatched_codes?.length > 0 && (
                <div className="panel" style={{ marginBottom: 14 }}>
                  <h3 className="section-title" style={{ marginBottom: 8 }}>Match unknown machine codes</h3>
                  <p className="muted small" style={{ marginBottom: 10 }}>
                    Choose who each code belongs to. This code will be saved on their employee record when imported.
                  </p>
                  <table className="table-plain">
                    <thead>
                      <tr><th>Machine code</th><th>Name in file</th><th>Employee in company</th><th>Suggested hint</th></tr>
                    </thead>
                    <tbody>
                      {checkData.unmatched_codes.map((u) => (
                        <tr key={u.emp_code}>
                          <td className="mono">{u.emp_code}</td>
                          <td>{u.emp_name || '—'}</td>
                          <td>
                            <select
                              value={codeMap[u.emp_code] || ''}
                              onChange={(e) => setCodeMap((prev) => ({ ...prev, [u.emp_code]: e.target.value }))}
                            >
                              <option value="">— Select employee —</option>
                              {workers.map((w) => (
                                <option key={w.id} value={w.id}>{workerOptionLabel(w)}</option>
                              ))}
                            </select>
                          </td>
                          <td className="small muted">
                            {u.suggested_worker ? (
                              <button
                                type="button"
                                className="link-btn"
                                onClick={() => setCodeMap((prev) => ({ ...prev, [u.emp_code]: u.suggested_worker.worker_id }))}
                              >
                                Use {u.suggested_worker.display_name}
                              </button>
                            ) : (
                              'No close match'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {checkData && (
                <>
                  <div className="row-actions wrap" style={{ marginBottom: 10 }}>
                    <StatusBadge status="present" label={`${checkData.totals.present} Present`} />
                    <StatusBadge status="absent" label={`${checkData.totals.absent} Absent`} />
                    <StatusBadge status="weekly_off" label={`${checkData.totals.weekly_off} Weekly off`} />
                    {checkData.totals.half_day > 0 && <StatusBadge status="half_day" label={`${checkData.totals.half_day} Half day`} />}
                    {checkData.totals.holiday > 0 && <StatusBadge status="holiday" label={`${checkData.totals.holiday} Holiday`} />}
                    {checkData.totals.missing_out_punch > 0 && (
                      <StatusBadge status="amber" label={`${checkData.totals.missing_out_punch} Missing out punch`} />
                    )}
                    {checkData.totals.late > 0 && <StatusBadge status="amber" label={`${checkData.totals.late} Late`} />}
                    {errorRows > 0 && <StatusBadge status="failed" label={`${errorRows} Row error(s)`} />}
                  </div>

                  <div className="att-grid-wrap">
                    <table className="att-grid-table">
                      <thead>
                        <tr>
                          <th className="sticky-col">Employee</th>
                          <th>Summary</th>
                          {(checkData.day_numbers || []).map((d) => <th key={d}>{d}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {(checkData.employees || []).map((emp) => (
                          <tr key={emp.row_no}>
                            <td className="sticky-col">
                              <span className="mono">{emp.emp_code}</span>{' '}
                              {emp.display_name || <span className="muted">{emp.emp_name || 'Unmatched'}</span>}
                              {emp.errors?.length > 0 && (
                                <div className="small" style={{ color: 'var(--danger)' }}>{emp.errors[0].message}</div>
                              )}
                            </td>
                            <td className="small">{formatCountsCompact(emp.counts)}</td>
                            {(emp.days || []).map((day) => {
                              const meta = dayCellMeta(day)
                              return (
                                <td key={day.day} className={meta.className} title={meta.title}>
                                  {meta.short}
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {otherErrorRows > 0 && (
                    <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10 }}>
                      <input type="checkbox" checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} />
                      Skip rows with errors and import valid employees only
                    </label>
                  )}
                </>
              )}
            </>
          )}
        </div>
        <div className="dialog-foot">
          <button type="button" className="btn secondary" onClick={onClose} disabled={importing}>
            {doneResult ? 'Close' : 'Cancel'}
          </button>
          {!doneResult && (
            <button type="button" className="btn" onClick={handleImport} disabled={!canImport}>
              {importing ? 'Importing…' : 'Import'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
