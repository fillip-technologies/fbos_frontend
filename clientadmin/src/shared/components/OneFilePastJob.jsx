import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { friendlyMessage } from '@/shared/api/errors.js'
import { IMPORT_SPEC_BY_KEY, ONE_FILE_API, ONE_FILE_ROWS } from '@/shared/api/imports.js'
import { isAbortError } from '@/shared/api/http.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import '@/shared/components/filter-chips.css'
import '@/shared/components/one-file-import.css'
import { formatDate } from '@/shared/utils/format.js'
import { RESULT_FILTERS, emptyRows, loadRemaining, recordLinkLabel } from '@/shared/utils/importRows.js'
import { KIND_ORDER, KINDS } from '@/shared/utils/oneFile/columns.js'
import { describeRow, describedCounts, describedCsv, fileNote, filterDescribed, mergeRows } from '@/shared/utils/oneFile/history.js'
import { FILE_STATUS_BADGE, FILE_STATUS_LABEL, explainStop, resumeDecision, runImport, stopMessage } from '@/shared/utils/oneFile/run.js'
import useLeaveWarning from '@/shared/utils/useLeaveWarning.js'

const PAGE = 500
const SHOWN = 200
const count = (value) => Number(value ?? 0).toLocaleString('en-IN')
const LIST_KEY = { customers: 'clients', projects: 'projects', payments: 'payments', team: 'team', costs: 'expenses' }

// One file of several kinds, opened from Past jobs: every row of every part it may see, and a way to carry on
// importing the parts that are not saved yet.
export default function OneFilePastJob({ orgId, job, onBack }) {
  const record = useQuery(['data-file-import', orgId, job.id], ({ signal }) => ONE_FILE_API.file.get(orgId, job.id, { signal }), {
    enabled: Boolean(orgId),
    staleTime: 0,
  })
  const file = record.data || job
  const parts = file.parts || []
  const kindsKey = parts.map((p) => `${p.kind}:${p.import_id}`).join(',')

  const [loads, setLoads] = useState({}) // kind -> { rows, after, complete, error }
  const loadsRef = useRef({})
  const live = useRef(true)
  const [kind, setKind] = useState('all')
  const [result, setResult] = useState('all')
  const [shown, setShown] = useState(SHOWN)
  const [wantCsv, setWantCsv] = useState(false)
  const [epoch, setEpoch] = useState(0)

  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])

  const commit = useCallback((k, state) => {
    loadsRef.current = { ...loadsRef.current, [k]: state }
    if (live.current) setLoads(loadsRef.current)
  }, [])

  const loadKind = useCallback(
    async (part) => {
      const current = loadsRef.current[part.kind]
      const start = current && current.importId === part.import_id ? current : { ...emptyRows(), importId: part.import_id }
      commit(part.kind, { ...start, error: null, loading: true })
      try {
        await loadRemaining(start, (after) => ONE_FILE_ROWS[part.kind](orgId, part.import_id, { after_row: after, limit: PAGE }), {
          onState: (s) => commit(part.kind, { ...s, importId: part.import_id, loading: true }),
          shouldStop: () => !live.current,
        })
        commit(part.kind, { ...loadsRef.current[part.kind], loading: false })
      } catch (error) {
        if (!isAbortError(error)) commit(part.kind, { ...loadsRef.current[part.kind], loading: false, error })
      }
    },
    [commit, orgId],
  )

  // Every part's rows are read in full, one part after the other, as soon as the file is open.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      for (const part of parts) {
        if (cancelled || !live.current) return
        if (!loadsRef.current[part.kind]?.complete) await loadKind(part)
      }
    })()
    return () => {
      cancelled = true
    }
    // the parts are read again when the file has other parts, or after parts were saved (epoch)
  }, [kindsKey, loadKind, epoch])

  const rowsByKind = Object.fromEntries(Object.entries(loads).map(([k, s]) => [k, s.rows || []]))
  const described = useMemo(() => mergeRows(rowsByKind).map((row) => describeRow(row, parts)), [loads, parts])
  const everyPartIn = parts.length > 0 && parts.every((p) => loads[p.kind]?.complete)
  const loading = parts.some((p) => loads[p.kind]?.loading)
  const failed = parts.map((p) => loads[p.kind]?.error && { part: p, error: loads[p.kind].error }).filter(Boolean)
  const filtered = filterDescribed(described, { kind, result })
  const counts = describedCounts(described)
  const note = fileNote(file)

  useEffect(() => {
    if (wantCsv && everyPartIn) {
      downloadText(`${file.file_name.replace(/\.csv$/i, '')}-rows.csv`, '﻿' + describedCsv(described))
      setWantCsv(false)
    }
  }, [wantCsv, everyPartIn, described, file.file_name])

  // ---- carrying on
  const decision = resumeDecision(record.data ? file : null)
  const busy = useRef(false)
  const [running, setRunning] = useState(false)
  const [statuses, setStatuses] = useState({})
  const [stop, setStop] = useState(null)

  useLeaveWarning(running, 'The import is still running. If you leave now, it stops. Leave anyway?')

  async function carryOn() {
    if (busy.current || !decision.canContinue) return
    busy.current = true
    setRunning(true)
    setStop(null)
    const now = Object.fromEntries(decision.parts.map((p) => [p.kind, 'waiting']))
    setStatuses(now)
    let outcome = null
    try {
      outcome = await runImport({
        api: ONE_FILE_API,
        orgId,
        fileId: file.id,
        parts: decision.parts,
        explain: (err) => explainStop(err, friendlyMessage),
        shouldStop: () => !live.current,
        onPart: (k, status) => {
          now[k] = status
          if (live.current) setStatuses({ ...now })
        },
      })
    } finally {
      busy.current = false
      for (const k of decision.parts.map((p) => p.kind)) {
        for (const key of IMPORT_SPEC_BY_KEY[LIST_KEY[k]]?.invalidateKeys?.(orgId) ?? []) invalidate(key)
      }
      invalidate(['import-history', orgId])
    }
    if (!live.current) return
    setRunning(false)
    setStop(outcome.outcome === 'done' ? null : outcome)
    loadsRef.current = {}
    setLoads({})
    setEpoch((e) => e + 1)
    record.reload()
  }

  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button type="button" className="btn secondary" disabled={running} onClick={onBack}>Back to past jobs</button>
      </div>
      <h2 style={{ margin: '0 0 4px' }}>Everything in one file: {file.file_name}</h2>
      <div className="ofi-job-meta">
        <StatusBadge status={FILE_STATUS_BADGE[file.status] || 'draft'} label={FILE_STATUS_LABEL[file.status] || file.status} />
        <span className="muted small">
          Started {file.started_at ? formatDate(file.started_at.slice(0, 10)) : '—'}
          {file.started_by?.name ? ` by ${file.started_by.name}` : ''} · {count(file.total_rows)} rows
        </span>
      </div>
      <ErrorBanner error={record.error} onRetry={record.reload} />
      {note && <div className="alert warning" style={{ marginBottom: 12 }}>{note}</div>}

      <PartsTable parts={parts} statuses={statuses} />

      {decision.canContinue ? (
        <div className="panel" style={{ marginTop: 12 }}>
          <p style={{ marginTop: 0 }}>
            {decision.parts.map((p) => KINDS[p.kind].label.toLowerCase()).join(', ')} {decision.parts.length === 1 ? 'is' : 'are'} checked and not saved yet.
            Continuing saves only {decision.parts.length === 1 ? 'that part' : 'those parts'}, in order. What is already saved is not touched.
          </p>
          <button type="button" className="btn" disabled={running} aria-busy={running} onClick={carryOn}>
            {running ? 'Importing…' : 'Continue importing'}
          </button>
          {running && <span className="muted small" role="status" style={{ marginLeft: 12 }}>Keep this page open until it finishes.</span>}
        </div>
      ) : (
        decision.reason && !stop && <p className="muted small" style={{ marginTop: 12 }}>{decision.reason}</p>
      )}
      {stop && <div className="alert error" role="alert" style={{ marginTop: 12 }}>{stopMessage(stop)}</div>}

      <h3 style={{ margin: '24px 0 8px', fontSize: 15 }}>Every row</h3>
      {failed.map(({ part, error }) => (
        <ErrorBanner key={part.kind} error={error} onRetry={() => loadKind(part)} message={`The ${KINDS[part.kind].label.toLowerCase()} rows could not be loaded. ${friendlyMessage(error)}`} />
      ))}
      <div className="ofi-filters">
        <div className="filter-chips" role="group" aria-label="Show rows by type">
          {['all', ...parts.map((p) => p.kind)].map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} className={`filter-chip${kind === k ? ' active' : ''}`} onClick={() => { setKind(k); setShown(SHOWN) }}>
              {k === 'all' ? 'All types' : KINDS[k].label}
            </button>
          ))}
        </div>
        <div className="filter-chips" role="group" aria-label="Show rows by result">
          {RESULT_FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={result === f.key} className={`filter-chip${result === f.key ? ' active' : ''}`} onClick={() => { setResult(f.key); setShown(SHOWN) }}>
              {f.label}{everyPartIn ? ` (${counts[f.key]})` : ''}
            </button>
          ))}
        </div>
        <button type="button" className="btn secondary" disabled={wantCsv && (loading || failed.length === 0)} onClick={() => { setWantCsv(true); parts.forEach((p) => loads[p.kind]?.error && loadKind(p)) }}>
          Download all rows (CSV)
        </button>
      </div>
      {loading && <p className="muted small" role="status">Loading the rows ({count(described.length)} so far)…</p>}
      {!everyPartIn && !loading && described.length > 0 && <p className="muted small">Not every row is loaded, so the counts may be missing some.</p>}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th>Row</th><th>Type</th><th>Name</th><th>Code or reference</th><th>Result</th><th>Reason</th><th><span className="sr-only">Record</span></th></tr>
          </thead>
          <tbody>
            {loading && described.length === 0 ? (
              <TableSkeleton cols={7} />
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="center-note">{everyPartIn ? 'No rows match.' : 'Not every row is loaded yet.'}</td></tr>
            ) : (
              filtered.slice(0, shown).map((r) => (
                <tr key={`${r.kind}-${r.rowNo}`}>
                  <td className="mono">{r.rowNo}</td>
                  <td>{r.kindLabel}</td>
                  <td>{r.title || '—'}</td>
                  <td className="mono small">{r.ref || '—'}</td>
                  <td>{r.resultLabel}</td>
                  <td className="small" style={r.result === 'error' ? { color: 'var(--danger)' } : undefined}>{r.reason || '—'}</td>
                  <td>{r.path ? <Link to={r.path}>{recordLinkLabel(KINDS[r.kind].rowKind)}</Link> : null}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {filtered.length > shown && (
        <div style={{ marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={() => setShown((n) => n + SHOWN)}>Show more rows</button>
        </div>
      )}
    </div>
  )
}

function PartsTable({ parts, statuses }) {
  const words = { imported: 'Saved', checking: 'Not saved yet', failed: 'Failed, not saved', missing: 'Not found' }
  const live = { waiting: 'Waiting', running: 'Saving…', saved: 'Saved', not_saved: 'Not saved', unknown: 'Not known' }
  if (!parts.length) return <p className="muted small">No part of this file was started.</p>
  return (
    <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="ofi-counts">
        <thead>
          <tr><th>Type</th><th>Rows</th><th>Checked</th><th>New</th><th>With errors</th><th>State</th></tr>
        </thead>
        <tbody>
          {KIND_ORDER.map((k) => parts.find((p) => p.kind === k)).filter(Boolean).map((p) => (
            <tr key={p.kind}>
              <td>{KINDS[p.kind].label}</td>
              <td>{count(p.total_rows)}</td>
              <td>{count(p.checked_rows)}</td>
              <td>{p.status === 'imported' ? `${count(p.created)} added` : '—'}</td>
              <td className={p.error_rows > 0 ? 'ofi-bad' : 'muted'}>{count(p.error_rows)}</td>
              <td>
                {statuses[p.kind] ? live[statuses[p.kind]] : words[p.status] || p.status}
                {p.failure && <div className="small" style={{ color: 'var(--danger)' }}>{p.failure}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
