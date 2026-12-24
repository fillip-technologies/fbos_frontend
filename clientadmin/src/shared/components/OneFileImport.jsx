import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { friendlyMessage } from '@/shared/api/errors.js'
import { IMPORT_SPEC_BY_KEY, ONE_FILE_ACCESS, ONE_FILE_API, ONE_FILE_FORMATS, booksStartForImport } from '@/shared/api/imports.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import { DropZone } from '@/shared/components/CsvImportWizard.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { downloadText } from '@/shared/components/FileFormatPanel.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import '@/shared/components/csv-import.css'
import '@/shared/components/one-file-import.css'
import { decodeCsv, readCsv } from '@/shared/utils/csvImport.js'
import { COLUMNS, KIND_ORDER, KINDS, LEFT_OUT, guessColumns, mappingProblems, unknownTargetProblems } from '@/shared/utils/oneFile/columns.js'
import {
  KIND_FILTERS,
  LEVEL_FILTERS,
  checkOutcome,
  checkProgress,
  collectProblems,
  countLevel,
  countRows,
  filterProblems,
  problemsCsv,
  savedCounts,
} from '@/shared/utils/oneFile/results.js'
import { explainStop, newCheckState, resumeDecision, runCheck, runImport, statusByKind, stopMessage } from '@/shared/utils/oneFile/run.js'
import { booksStartProblem, buildPlan, limitProblems, permissionProblems, unusedMatches } from '@/shared/utils/oneFile/split.js'
import { TEMPLATE_FILE_NAME, allHelp, templateCsv } from '@/shared/utils/oneFile/template.js'
import useLeaveWarning from '@/shared/utils/useLeaveWarning.js'

const STEP_ORDER = ['file', 'columns', 'check', 'done']
const SHOWN_PROBLEMS = 200
const count = (value) => Number(value ?? 0).toLocaleString('en-IN')
export const LEAVE_MESSAGE = 'The file is still being checked or imported. If you leave now, it stops. Leave anyway?'

const PART_STATUS_WORDS = {
  waiting: 'Waiting',
  running: 'Saving…',
  saved: 'Saved',
  not_saved: 'Not saved',
  not_tried: 'Not tried',
  unknown: 'Not known',
}
const fromRecordStatus = (status) => (status === 'imported' ? 'saved' : 'not_saved')

// Settings → Data import → Everything in one file: customers, projects, payments, team cost and other costs in one CSV.
// A file checked in one company must never be imported into another: switching company starts over.
// `onBusy(true|false)` tells the page that a check or import is running, so it can ask before moving away.
export default function OneFileImport({ onBusy }) {
  const { orgId } = useActiveOrg()
  return <Wizard key={orgId || 'none'} orgId={orgId} onBusy={onBusy} />
}

function Wizard({ orgId, onBusy }) {
  const { user } = useAuth()
  const can = useMemo(() => Object.fromEntries(KIND_ORDER.map((kind) => [kind, hasAccess(user, ONE_FILE_ACCESS[kind])])), [user])
  const allowed = useMemo(() => KIND_ORDER.filter((kind) => can[kind]), [can])
  const canSeeBooks = hasAccess(user, ACCESS.books)

  const formats = useQuery(
    ['one-file-formats', orgId, allowed.join(',')],
    async ({ signal }) => {
      const found = await Promise.all(allowed.map(async (kind) => [kind, await ONE_FILE_FORMATS[kind](orgId, { signal })]))
      return Object.fromEntries(found)
    },
    { enabled: Boolean(orgId) && allowed.length > 0, staleTime: 300000 },
  )

  const [step, setStep] = useState('file')
  const [file, setFile] = useState(null)
  const [fileProblem, setFileProblem] = useState(null)
  const [mapping, setMapping] = useState({})
  const [session, setSession] = useState(null) // { plan, state, fileName }: what is being checked, kept apart from the screen's choices
  const [tick, setTick] = useState(0)
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState(null)
  const [importing, setImporting] = useState(false)
  const [importRun, setImportRun] = useState(null) // { statuses, result, jobs, record, readError }
  const [acknowledged, setAcknowledged] = useState(false)
  const [filterKind, setFilterKind] = useState('all')
  const [filterLevel, setFilterLevel] = useState('all')
  const [shown, setShown] = useState(SHOWN_PROBLEMS)
  const busy = useRef(false)
  const live = useRef(true)
  const bump = () => setTick((t) => t + 1)

  useEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  useLeaveWarning(checking || importing, LEAVE_MESSAGE)
  useEffect(() => {
    onBusy?.(checking || importing)
    return () => onBusy?.(false)
  }, [onBusy, checking, importing])

  const plan = useMemo(() => (file ? buildPlan({ headers: file.headers, rows: file.rows, mapping }) : null), [file, mapping])
  const needsBooks = Boolean(plan && (plan.counts.payments > 0 || plan.counts.costs > 0)) && step === 'columns'
  const books = useQuery(['finance-books-start', orgId], ({ signal }) => booksStartForImport(orgId, { signal }), { enabled: Boolean(orgId) && needsBooks })
  const booksStart = books.data ? (books.data.start_date ?? null) : undefined

  const guards = useMemo(() => {
    if (!plan) return { texts: [], link: null }
    const texts = [
      ...mappingProblems(mapping, file.headers, plan.presentKinds, formats.data),
      ...(formats.data ? unknownTargetProblems(formats.data, plan.presentKinds) : []),
      ...limitProblems(plan),
      ...permissionProblems(plan, can),
    ]
    const books = booksStartProblem(plan, booksStart)
    if (books) texts.push(books.text)
    return { texts, link: books ? books.link : null }
  }, [plan, mapping, file, formats.data, can, booksStart])

  const reset = () => {
    setStep('file')
    setFile(null)
    setFileProblem(null)
    setSession(null)
    setCheckError(null)
    setImportRun(null)
    setAcknowledged(false)
    setFilterKind('all')
    setFilterLevel('all')
    setShown(SHOWN_PROBLEMS)
  }

  async function takeFile(chosen) {
    if (!chosen || busy.current) return
    reset()
    if (!/\.csv$/i.test(chosen.name)) {
      setFileProblem('Choose a .csv file. In Excel: File → Save As → CSV UTF-8, then choose that file.')
      return
    }
    const { text, encoding } = decodeCsv(await chosen.arrayBuffer())
    const { headers, rows, problems } = readCsv(text)
    if (problems.length) return setFileProblem(`The file can't be read as CSV: ${problems[0]}`)
    if (!headers.some(Boolean)) return setFileProblem('The first row must hold the column names.')
    if (rows.length === 0) return setFileProblem('The file has column names but no rows.')
    setFile({ name: chosen.name, headers, rows, encoding })
    setMapping(guessColumns(headers))
    setStep('columns')
  }

  async function startCheck(existing) {
    if (busy.current || !plan) return
    busy.current = true
    setChecking(true)
    setCheckError(null)
    let current = existing
    if (!current) {
      current = { plan, state: newCheckState(), fileName: file.name }
      setSession(current)
      setImportRun(null)
      setAcknowledged(false)
      setShown(SHOWN_PROBLEMS)
      setStep('check')
    }
    try {
      await runCheck({
        api: ONE_FILE_API,
        orgId,
        plan: current.plan,
        state: current.state,
        fileName: current.fileName,
        formats: formats.data,
        onProgress: () => live.current && bump(),
        shouldStop: () => !live.current,
      })
    } catch (err) {
      if (live.current) setCheckError(err)
    } finally {
      busy.current = false
      if (live.current) {
        setChecking(false)
        bump()
      }
    }
  }

  function refreshLists(kinds) {
    for (const kind of kinds) {
      const spec = IMPORT_SPEC_BY_KEY[{ customers: 'clients', projects: 'projects', payments: 'payments', team: 'team', costs: 'expenses' }[kind]]
      for (const key of spec?.invalidateKeys?.(orgId) ?? []) invalidate(key)
    }
    invalidate(['import-history', orgId])
  }

  // Runs the parts that are not saved, in order. `parts` is [{ kind, importId, status }].
  async function runParts(parts, base = {}) {
    if (busy.current) return
    busy.current = true
    setImporting(true)
    const statuses = { ...(base.statuses || {}) }
    for (const part of parts) statuses[part.kind] = 'waiting'
    const jobs = { ...(base.jobs || {}) }
    setImportRun({ statuses, result: null, jobs, record: null, readError: null })
    let result = null
    try {
      result = await runImport({
        api: ONE_FILE_API,
        orgId,
        fileId: session.state.file.id,
        parts,
        explain: (err) => explainStop(err, friendlyMessage),
        shouldStop: () => !live.current,
        onPart: (kind, status, job) => {
          if (!live.current) return
          statuses[kind] = status
          if (job) jobs[kind] = job
          setImportRun({ statuses: { ...statuses }, result: null, jobs: { ...jobs }, record: null, readError: null })
        },
      })
    } finally {
      busy.current = false
      refreshLists(session.plan.presentKinds)
    }
    if (!live.current) return
    setImporting(false)
    for (const kind of result.saved) statuses[kind] = 'saved'
    for (const part of parts) if (statuses[part.kind] === 'waiting') statuses[part.kind] = 'not_tried'
    setImportRun({ statuses, result, jobs: { ...jobs, ...result.results }, record: null, readError: null })
    if (result.outcome === 'done') setStep('done')
  }

  function startImport() {
    if (!session || !outcome?.canImport || busy.current) return
    const parts = session.plan.presentKinds.map((kind) => ({ kind, importId: session.state.parts[kind].importId, status: 'checking' }))
    runParts(parts)
  }

  // After a stop: read what the services say is saved, and offer what is safe to do next.
  async function checkSaved() {
    if (busy.current || !session) return
    busy.current = true
    setImporting(true)
    try {
      const record = await ONE_FILE_API.file.get(orgId, session.state.file.id)
      if (!live.current) return
      const byKind = statusByKind(record)
      const statuses = Object.fromEntries(session.plan.presentKinds.map((kind) => [kind, fromRecordStatus(byKind[kind])]))
      setImportRun((run) => ({ ...run, statuses, record, readError: null }))
      refreshLists(session.plan.presentKinds)
      if (session.plan.presentKinds.every((kind) => byKind[kind] === 'imported')) setStep('done')
    } catch (err) {
      if (live.current) setImportRun((run) => ({ ...run, readError: err }))
    } finally {
      busy.current = false
      if (live.current) setImporting(false)
    }
  }

  function continueImport() {
    const decision = resumeDecision(importRun?.record)
    if (!decision.canContinue) return
    const saved = Object.fromEntries(Object.entries(importRun.statuses).filter(([, s]) => s === 'saved'))
    runParts(decision.parts, { statuses: saved, jobs: importRun.jobs })
  }

  // ---- what the check found
  const parts = session?.state.parts || {}
  const problems = useMemo(
    () => (session ? collectProblems(Object.fromEntries(KIND_ORDER.map((kind) => [kind, session.state.parts[kind]?.problems])), session.plan.problems) : []),
    // the check changes its state in place; the tick says when it moved
    [session, tick],
  )
  const outcome = session ? checkOutcome({ plan: session.plan, parts, problems }) : null
  const finished = Boolean(session?.state.finished)
  const filtered = filterProblems(problems, { kind: filterKind, level: filterLevel })
  const stopped = importRun?.result && importRun.result.outcome !== 'done' ? importRun.result : null
  const decision = resumeDecision(importRun?.record)

  const templateDownload = () => downloadText(TEMPLATE_FILE_NAME, '﻿' + templateCsv())
  const matchedCount = Object.values(mapping).filter((key) => key !== LEFT_OUT).length

  return (
    <div>
      <Steps step={step} file={file} matched={matchedCount} session={session} outcome={outcome} />
      <ErrorBanner error={formats.error} onRetry={formats.reload} />

      {step === 'file' && (
        <>
          <div className="csv-file-step">
            <div>
              <DropZone id="csv-file-one-file" disabled={!formats.data || busy.current} onFile={takeFile} />
              {fileProblem && <div className="alert error" role="alert" style={{ marginTop: 12 }}>{fileProblem}</div>}
            </div>
            <section className="panel csv-needs" aria-label="What the file needs">
              <h3>One file, many kinds of rows</h3>
              <p className="small" style={{ margin: 0 }}>
                One row is one thing. The first column, <span className="csv-col is-needed">type</span>, says what it is: customer, project, payment, team or cost.
                Cells a type does not need stay blank. Rows can be in any order.
              </p>
              <p className="muted small" style={{ margin: 0 }}>
                Customers and projects that are already in Growth Management are left as they are. Their payments and costs are still imported.
                Up to 10,000 rows, of which at most 2,000 payments and 2,000 other costs.
              </p>
              <div className="row-actions">
                <button type="button" className="btn secondary" onClick={templateDownload}>Download template CSV</button>
              </div>
            </section>
          </div>
          {formats.loading ? <PanelSkeleton /> : <FileHelp formats={formats.data} allowed={allowed} />}
        </>
      )}

      {step === 'columns' && file && plan && (
        <div className="panel">
          <p style={{ marginTop: 0 }}>
            <strong>{file.name}</strong> has {count(file.rows.length)} {file.rows.length === 1 ? 'row' : 'rows'}.{' '}
            {rowSummary(plan)}
          </p>
          {file.encoding !== 'utf-8' && (
            <div className="alert warning" style={{ marginBottom: 12 }}>
              This file wasn’t saved as CSV UTF-8, so letters outside English (accents, Hindi and other scripts) may be wrong or shown as “?”.
              Check the first rows below; if they look wrong, in Excel use File → Save As → CSV UTF-8 and choose the file again.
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
                  <tr key={index} className={(mapping[index] ?? LEFT_OUT) === LEFT_OUT ? 'is-left-out' : undefined}>
                    <td>{header || <span className="muted">(no name)</span>}</td>
                    <td className="small muted">{String(file.rows[0]?.cells[index] ?? '').slice(0, 60) || '—'}</td>
                    <td>
                      <select
                        aria-label={`Where ${header || 'this column'} goes`}
                        value={mapping[index] ?? LEFT_OUT}
                        onChange={(e) => setMapping((m) => ({ ...m, [index]: e.target.value }))}
                      >
                        <optgroup label="Columns in the template">
                          {COLUMNS.filter((c) => c.main).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                        </optgroup>
                        <optgroup label="Optional columns">
                          {COLUMNS.filter((c) => !c.main).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                        </optgroup>
                        <option value={LEFT_OUT}>Leave out</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <LeftOut plan={plan} mapping={mapping} />

          {guards.texts.length > 0 && (
            <div className="alert error" role="alert" style={{ marginTop: 12 }}>
              {guards.texts.map((p) => <div key={p}>{p}</div>)}
              {guards.link && canSeeBooks && <div style={{ marginTop: 6 }}><Link to={guards.link.to}>{guards.link.label}</Link></div>}
              {guards.link && !canSeeBooks && <div style={{ marginTop: 6 }}>Ask someone who looks after the books to set it.</div>}
            </div>
          )}
          {guards.texts.length === 0 && plan.problems.some((p) => p.level === 'warning') && (
            <div className="alert warning" style={{ marginTop: 12 }}>
              {count(plan.problems.filter((p) => p.level === 'warning').length)} cells are filled in a column their row’s type does not use. They are left out, and each is listed once the file is checked.
            </div>
          )}
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn"
              disabled={guards.texts.length > 0 || !formats.data || (needsBooks && books.loading) || busy.current}
              onClick={() => startCheck(null)}
            >
              Check the file
            </button>
            <button type="button" className="btn secondary" onClick={reset}>Choose another file</button>
          </div>
        </div>
      )}

      {step === 'check' && session && (
        <div className="panel">
          <CheckHeader session={session} checking={checking} finished={finished} outcome={outcome} />
          {checkError && (
            <>
              <ErrorBanner error={checkError} />
              {checkError.code === 'BOOKS_START_NOT_SET' && canSeeBooks && <p><Link to="/books?tab=months">Set the books start date</Link></p>}
              {!checking && !finished && (
                <div className="row-actions" style={{ marginBottom: 12 }}>
                  <button type="button" className="btn" onClick={() => startCheck(session)}>Carry on checking</button>
                  <span className="muted small">Rows already checked are kept. Nothing has been imported.</span>
                </div>
              )}
            </>
          )}
          <CountsTable session={session} />

          {finished && !importRun && (
            <ReadyBlock
              outcome={outcome}
              session={session}
              acknowledged={acknowledged}
              onAcknowledge={setAcknowledged}
              importing={importing}
              onImport={startImport}
              onAgain={reset}
            />
          )}

          {importRun && (
            <ImportProgress
              session={session}
              run={importRun}
              importing={importing}
              stopped={stopped}
              decision={decision}
              onCheckSaved={checkSaved}
              onContinue={continueImport}
              onRetry={startImport}
              onAgain={() => startCheck(null)}
              onNewFile={reset}
            />
          )}

          {problems.length > 0 && (
            <ProblemList
              problems={problems}
              filtered={filtered}
              kind={filterKind}
              level={filterLevel}
              onKind={(k) => { setFilterKind(k); setShown(SHOWN_PROBLEMS) }}
              onLevel={(l) => { setFilterLevel(l); setShown(SHOWN_PROBLEMS) }}
              shown={shown}
              onMore={() => setShown((n) => n + SHOWN_PROBLEMS)}
              fileName={session.fileName}
            />
          )}
        </div>
      )}

      {step === 'done' && session && importRun && (
        <DonePanel session={session} run={importRun} can={can} onAgain={reset} />
      )}
    </div>
  )
}

function rowSummary(plan) {
  const parts = KIND_ORDER.filter((kind) => plan.counts[kind] > 0).map((kind) => `${count(plan.counts[kind])} ${plan.counts[kind] === 1 ? KINDS[kind].one : KINDS[kind].many}`)
  if (plan.unknownRows > 0) parts.push(`${count(plan.unknownRows)} with no known type`)
  return parts.length ? `${parts.join(', ')}. Check where each column goes.` : 'Check where each column goes.'
}

function LeftOut({ plan, mapping }) {
  const unused = unusedMatches(plan, mapping)
  if (plan.leftOut.length === 0 && unused.length === 0) return null
  return (
    <div className="ofi-leftout">
      {plan.leftOut.length > 0 && (
        <p className="small" style={{ margin: '12px 0 0' }}>
          <strong>Left out, nothing from them is imported:</strong> {plan.leftOut.map((c) => c.header || `column ${c.index + 1}`).join(', ')}.
        </p>
      )}
      {unused.length > 0 && (
        <p className="small" style={{ margin: '6px 0 0' }}>
          <strong>Matched, but no row in this file uses them:</strong> {unused.join(', ')}.
        </p>
      )}
    </div>
  )
}

const DONE_MARK = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.2 4.2L19 7" />
  </svg>
)

function Steps({ step, file, matched, session, outcome }) {
  const at = STEP_ORDER.indexOf(step)
  const finished = step === 'done'
  const progress = session ? checkProgress(session.plan, session.state.parts) : null
  const steps = [
    { label: 'File', sub: file ? file.name : 'Choose a CSV file' },
    { label: 'Columns', sub: file ? `${matched} of ${file.headers.length} matched` : 'Say where each one goes' },
    { label: 'Check', sub: progress ? `${count(progress.done)} of ${count(progress.total)} rows checked` : 'Every row, before saving' },
    { label: 'Import', sub: finished ? 'Saved' : outcome?.canImport ? 'Ready' : 'Part by part, in order' },
  ]
  return (
    <ol className="journey-path csv-steps" aria-label="Import steps">
      {steps.map((s, i) => {
        const state = finished || i < at ? 'done' : i === at ? 'here' : 'todo'
        return (
          <li key={s.label} className={`journey-stage ${state === 'here' ? 'is-current is-here' : `is-${state}`}`} aria-current={state === 'here' ? 'step' : undefined}>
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

// Each type, what it is, and each of its columns. What is needed and what is accepted come from the services.
function FileHelp({ formats, allowed }) {
  const help = allHelp(formats).filter((h) => allowed.includes(h.kind))
  const dates = Object.values(formats || {}).find((f) => f?.date_formats?.length)?.date_formats
  return (
    <details className="panel" style={{ marginBottom: 16 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Every type and its columns</summary>
      <p className="small" style={{ margin: '12px 0 0' }}>
        Put the column names in the first row, in any order. Capitals and spaces in a type do not matter, and neither does a plural: “Customer”, “customers” and “CUSTOMER” are the same.
        {dates ? ` Dates: ${dates.join(' or ')}.` : ''}
      </p>
      {help.map((h) => (
        <div key={h.kind} style={{ marginTop: 16 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: 15 }}>
            <span className="csv-col">{KINDS[h.kind].typeName}</span> {KINDS[h.kind].label}
          </h3>
          <p className="muted small" style={{ margin: '0 0 8px' }}>{h.what}</p>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr><th>Column</th><th>Needed</th><th>What to put</th><th>Accepted values</th></tr>
              </thead>
              <tbody>
                {h.columns.map((c) => (
                  <tr key={c.key}>
                    <td><span className="csv-col">{c.key}</span> <span className="muted small">{c.label}</span></td>
                    <td className={c.needed ? '' : 'muted'}>{c.needed === null ? '—' : c.needed ? 'Needed' : 'Optional'}</td>
                    <td className="small" style={{ minWidth: 220 }}>{c.about}</td>
                    <td className="small">{c.allowed ? c.allowed.join(', ') : c.dates ? c.dates.join(' or ') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </details>
  )
}

function CheckHeader({ session, checking, finished, outcome }) {
  const progress = checkProgress(session.plan, session.state.parts)
  return (
    <>
      <p style={{ marginTop: 0 }}>
        {checking
          ? `Checking ${session.fileName}: ${count(progress.done)} of ${count(progress.total)} rows…`
          : finished
            ? `All ${count(progress.total)} rows are checked. Nothing is saved until you import.`
            : 'The check has not finished.'}
      </p>
      <div className="progress" aria-hidden="true">
        <span style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`, animation: 'none' }} />
      </div>
      {finished && outcome && outcome.errors === 0 && (
        <p className="muted small" style={{ margin: '8px 0 0' }}>
          Customers and projects that are already in Growth Management are skipped and their saved details are not changed. Their payments and costs are still imported.
        </p>
      )}
    </>
  )
}

function CountsTable({ session }) {
  const lines = countRows(session.plan, session.state.parts)
  return (
    <div style={{ overflowX: 'auto', marginTop: 12 }}>
      <table className="ofi-counts">
        <thead>
          <tr><th>Type</th><th>Rows</th><th>Checked</th><th>New</th><th>Already there</th><th>With errors</th></tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.kind || 'none'}>
              <td>{line.label}</td>
              <td>{count(line.inFile)}</td>
              <td>{count(Math.min(line.checked, line.inFile))}</td>
              <td>{line.kind === null ? '—' : count(line.isNew)}</td>
              <td>{line.kind === null ? '—' : count(line.already)}</td>
              <td className={line.wrong > 0 ? 'ofi-bad' : 'muted'}>{count(line.wrong)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ReadyBlock({ outcome, session, acknowledged, onAcknowledge, importing, onImport, onAgain }) {
  const total = session.plan.presentKinds.reduce((sum, kind) => sum + session.plan.counts[kind], 0)
  return (
    <div style={{ marginTop: 16 }}>
      {outcome.errors > 0 ? (
        <div className="alert error" role="alert">
          {count(outcome.errors)} {outcome.errors === 1 ? 'row has an error' : 'rows have errors'}, listed below. Nothing can be imported until they are fixed:
          fix them in the file, choose it again and check it again.
        </div>
      ) : (
        <>
          {outcome.warnings > 0 && (
            <div className="alert warning">
              {count(outcome.warnings)} {outcome.warnings === 1 ? 'warning' : 'warnings'}, listed below. They do not stop the import, but read them first.
            </div>
          )}
          {outcome.warnings > 0 && (
            <label className="inline-check" style={{ marginTop: 8 }}>
              <input type="checkbox" checked={acknowledged} onChange={(e) => onAcknowledge(e.target.checked)} />
              I have read the warnings
            </label>
          )}
        </>
      )}
      <div className="row-actions" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn"
          disabled={!outcome.canImport || importing || (outcome.warnings > 0 && !acknowledged)}
          aria-busy={importing}
          onClick={onImport}
        >
          {importing ? 'Importing…' : `Import ${count(total)} ${total === 1 ? 'row' : 'rows'}`}
        </button>
        <button type="button" className="btn secondary" disabled={importing} onClick={onAgain}>
          {outcome.errors > 0 ? 'Choose a fixed file' : 'Start again'}
        </button>
      </div>
    </div>
  )
}

function ImportProgress({ session, run, importing, stopped, decision, onCheckSaved, onContinue, onRetry, onAgain, onNewFile }) {
  const afterRead = Boolean(run.record)
  // Not known until the record has been read again.
  const unknown = Boolean(stopped?.failure) && !stopped.failure.confirmed && !afterRead
  const canRead = unknown || (Boolean(stopped?.failure?.retry) && stopped.outcome !== 'not_started' && !afterRead)
  return (
    <div style={{ marginTop: 16 }}>
      <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>{importing ? 'Importing, part by part' : 'Import'}</h3>
      <table className="ofi-counts">
        <thead><tr><th>Type</th><th>State</th></tr></thead>
        <tbody>
          {session.plan.presentKinds.map((kind) => {
            const status = run.statuses[kind] || 'waiting'
            return (
              <tr key={kind}>
                <td>{KINDS[kind].label}</td>
                <td className={status === 'not_saved' || status === 'unknown' ? 'ofi-bad' : status === 'saved' ? '' : 'muted'}>{PART_STATUS_WORDS[status]}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {importing && <p className="muted small" role="status">Keep this page open until it finishes.</p>}
      {run.readError && <ErrorBanner error={run.readError} onRetry={onCheckSaved} />}
      {stopped && !afterRead && (
        <div className="alert error" role="alert" style={{ marginTop: 12 }}>
          {stopMessage(stopped)}
        </div>
      )}
      {stopped && afterRead && (
        <p className="small" style={{ marginBottom: 0 }}>{decision.canContinue ? 'What is not saved yet can be saved now, in order.' : decision.reason}</p>
      )}
      {stopped && !importing && (
        <div className="row-actions" style={{ marginTop: 12 }}>
          {stopped.outcome === 'not_started' && <button type="button" className="btn" onClick={onRetry}>Try again</button>}
          {canRead && <button type="button" className="btn" onClick={onCheckSaved}>Check what was saved</button>}
          {afterRead && decision.canContinue && <button type="button" className="btn" onClick={onContinue}>Continue importing</button>}
          {!canRead && stopped.outcome !== 'not_started' && !(afterRead && decision.canContinue) && <button type="button" className="btn" onClick={onAgain}>Check the file again</button>}
          <button type="button" className="btn secondary" onClick={onNewFile}>Choose another file</button>
        </div>
      )}
    </div>
  )
}

function ProblemList({ problems, filtered, kind, level, onKind, onLevel, shown, onMore, fileName }) {
  const kindsPresent = new Set(problems.map((p) => p.kind))
  const kindFilters = KIND_FILTERS.filter((f) => f.key === 'all' || (f.key === 'none' ? kindsPresent.has(null) : kindsPresent.has(f.key)))
  return (
    <>
      <h3 style={{ margin: '24px 0 8px', fontSize: 15 }}>
        Rows to look at ({count(countLevel(problems, 'error'))} {countLevel(problems, 'error') === 1 ? 'error' : 'errors'}, {count(countLevel(problems, 'warning'))} {countLevel(problems, 'warning') === 1 ? 'warning' : 'warnings'})
      </h3>
      <div className="ofi-filters">
        <div className="filter-chips" role="group" aria-label="Show problems by type">
          {kindFilters.map((f) => (
            <button key={f.key} type="button" aria-pressed={kind === f.key} className={`filter-chip${kind === f.key ? ' active' : ''}`} onClick={() => onKind(f.key)}>{f.label}</button>
          ))}
        </div>
        <div className="filter-chips" role="group" aria-label="Show errors or warnings">
          {LEVEL_FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={level === f.key} className={`filter-chip${level === f.key ? ' active' : ''}`} onClick={() => onLevel(f.key)}>{f.label}</button>
          ))}
        </div>
      </div>
      <div style={{ overflowX: 'auto', maxHeight: '50vh', overflowY: 'auto' }}>
        <table>
          <thead>
            <tr><th>Row</th><th>Type</th><th>Name</th><th>What to know</th></tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={4} className="center-note">None.</td></tr>
            ) : (
              filtered.slice(0, shown).map((p, i) => (
                <tr key={`${p.rowNo}-${p.kind}-${p.level}-${i}`}>
                  <td className="mono">{p.rowNo}</td>
                  <td>{p.kind ? KINDS[p.kind].label : 'No type'}</td>
                  <td>
                    {p.title || <span className="muted">—</span>}
                    {p.ref && <div className="muted small mono">{p.ref}</div>}
                  </td>
                  <td className="small" style={p.level === 'error' ? { color: 'var(--danger)' } : undefined}>
                    <strong>{p.level === 'error' ? 'Error' : 'Warning'}</strong>
                    {p.column ? ` · ${p.column}` : ''}: {p.message}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {filtered.length > shown && (
        <p className="muted small">
          Showing the first {count(shown)} of {count(filtered.length)}.{' '}
          <button type="button" className="btn secondary" onClick={onMore}>Show more</button> The download has them all.
        </p>
      )}
      <button
        type="button"
        className="btn secondary"
        style={{ marginTop: 8 }}
        onClick={() => downloadText(`${fileName.replace(/\.csv$/i, '')}-problems.csv`, '﻿' + problemsCsv(filtered))}
      >
        Download these rows (CSV)
      </button>
    </>
  )
}

function DonePanel({ session, run, can, onAgain }) {
  const rows = session.plan.presentKinds.map((kind) => {
    const job = run.jobs[kind]
    const fromRecord = run.record?.parts?.find((p) => p.kind === kind)
    return { kind, ...savedCounts(job || fromRecord) }
  })
  const links = [
    can.customers && session.plan.presentKinds.includes('customers') && { to: '/customers', label: 'See the customers' },
    can.projects && session.plan.presentKinds.includes('projects') && { to: '/projects', label: 'See the projects' },
  ].filter(Boolean)
  return (
    <div className="panel">
      <div className="alert success">Everything in {session.fileName} is saved.</div>
      <table className="ofi-counts">
        <thead><tr><th>Type</th><th>Added</th><th>Already there, left as it was</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.kind}><td>{KINDS[r.kind].label}</td><td>{count(r.added)}</td><td>{count(r.already)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Payments and costs before the books start date are kept as history on their customer and project. The others are posted to the accounts. Nobody was notified.
      </p>
      <div className="row-actions">
        {links.map((l) => <Link key={l.to} className="btn" to={l.to}>{l.label}</Link>)}
        <button type="button" className="btn secondary" onClick={onAgain}>Import another file</button>
      </div>
    </div>
  )
}
