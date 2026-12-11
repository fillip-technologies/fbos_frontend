import { useMemo, useState } from 'react'
import {
  LEAD_ROLES,
  adCampaigns,
  buildLeadRows,
  decodeBytes,
  guessRoles,
  isMetaLeadExport,
  readLeadSheet,
  realignSheet,
  roleProblems,
} from '@/features/marketing/metaLeads.js'
import { leadImportsApi } from '@/features/sales/api.js'
import { batches, checkSummary } from '@/shared/utils/csvImport.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const BATCH = 500
const ROLE_GROUPS = [...new Set(LEAD_ROLES.map((r) => r.group))]

async function readFile(file) {
  const buf = await file.arrayBuffer()
  if (/\.xlsx?$/i.test(file.name)) {
    const XLSX = await import('xlsx')
    const book = XLSX.read(buf, { type: 'array' })
    return XLSX.utils.sheet_to_csv(book.Sheets[book.SheetNames[0]], { blankrows: false })
  }
  return decodeBytes(buf)
}

// Imports a lead ads export (Meta instant forms; also Google lead forms or a follow-up sheet) as CRM
// leads linked to this campaign, through the check-first lead import (nothing is saved until "Import").
export default function MetaLeadImportPanel({ orgId, campaign, initialFile = null, onImported, onClose }) {
  const [fileName, setFileName] = useState(initialFile?.fileName || '')
  const [read, setRead] = useState(() => (initialFile ? readLeadSheet(initialFile.text) : null))
  const [roles, setRoles] = useState(() => (read ? guessRoles(read.headers) : {}))
  const [realign, setRealign] = useState(true)
  const [onlyAds, setOnlyAds] = useState(null)
  const [nameFromContact, setNameFromContact] = useState(true)
  const [showColumns, setShowColumns] = useState(false)
  const [updateExisting, setUpdateExisting] = useState(true)
  const [skipErrors, setSkipErrors] = useState(true)
  const [job, setJob] = useState(null)
  const [checkedRows, setCheckedRows] = useState([])
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const today = new Date().toISOString().slice(0, 10)
  const aligned = useMemo(
    () => (read ? (realign ? realignSheet(read, roles) : { sheet: read, missingColumn: null, movedRows: 0 }) : null),
    [read, roles, realign],
  )
  const ads = useMemo(() => (aligned ? adCampaigns(aligned.sheet, roles) : []), [aligned, roles])
  const built = useMemo(
    () => (aligned
      ? buildLeadRows(aligned.sheet, roles, { campaignRef: campaign.campaign_no, today, onlyAdCampaigns: onlyAds, nameFromContact })
      : null),
    [aligned, roles, campaign.campaign_no, today, onlyAds, nameFromContact],
  )
  const problems = read ? [...read.problems, ...roleProblems(roles)] : []

  function clearCheck() {
    setJob(null)
    setCheckedRows([])
    setResult(null)
    setError(null)
  }

  async function handleFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    clearCheck()
    setFileName(file.name)
    try {
      const sheet = readLeadSheet(await readFile(file))
      setRead(sheet)
      setRoles(guessRoles(sheet.headers))
      setOnlyAds(null)
    } catch (err) {
      setRead(null)
      setError(err)
    }
  }

  function setRole(index, role) {
    clearCheck()
    setRoles((r) => ({ ...r, [index]: role }))
  }

  function toggleAd(name) {
    clearCheck()
    const all = ads.map((a) => a.name)
    const current = new Set(onlyAds ?? all)
    if (current.has(name)) current.delete(name)
    else current.add(name)
    setOnlyAds(current.size === all.length ? null : [...current])
  }

  async function handleCheck() {
    if (!built?.rows.length || problems.length) return
    setBusy(true)
    clearCheck()
    try {
      let current = await leadImportsApi.start(orgId, {
        file_name: fileName || 'meta-leads.csv',
        total_rows: built.rows.length,
        update_existing: updateExisting,
      })
      const rows = []
      for (const batch of batches(built.rows, BATCH)) {
        const res = await leadImportsApi.check(orgId, current.id, batch)
        current = res.lead_import
        rows.push(...(res.rows || []))
      }
      setJob(current)
      setCheckedRows(rows)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function handleRun() {
    if (!job) return
    setBusy(true)
    setError(null)
    try {
      const ran = await leadImportsApi.run(orgId, job.id, skipErrors)
      setResult(ran)
      onImported?.(ran)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const willImport = job ? job.to_create + job.to_update : 0
  const problemRows = checkedRows.filter((r) => r.errors?.length || r.warnings?.length)
  const sample = aligned?.sheet.rows.find((r) => r.cells.some((c) => String(c ?? '').trim()))

  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div className="section-head" style={{ marginBottom: 10 }}>
        <div>
          <h3 style={{ fontSize: 16, margin: 0 }}>Import leads from a lead form (Meta CSV)</h3>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            The leads file of a Facebook / Instagram instant form (Ads Manager, Leads Center or Meta Business Suite; CSV, tab-separated or Excel),
            or your follow-up sheet built from it. Each lead goes to the CRM with source Campaign, linked to <span className="mono">{campaign.campaign_no}</span>.
            The form&apos;s questions, ad details and follow-up remarks are kept on the lead and in its first history note. Meta test leads are left out.
          </p>
        </div>
        {onClose && <button type="button" className="btn secondary small-btn" onClick={onClose}>Close</button>}
      </div>
      <ErrorBanner error={error} />

      {result ? (
        <div className="alert success">
          Import complete: {result.created} lead(s) created, {result.updated} updated, {result.skipped} skipped.
        </div>
      ) : (
        <>
          <div className="grid-3">
            <div className="field">
              <label htmlFor="meta-lead-file">Leads file{fileName ? `: ${fileName}` : ''}</label>
              <input id="meta-lead-file" type="file" accept=".csv,.tsv,.txt,.xls,.xlsx,text/csv" onChange={handleFile} />
            </div>
            <div className="field" style={{ display: 'flex', alignItems: 'flex-end' }}>
              <label className="inline-check">
                <input type="checkbox" checked={updateExisting} onChange={(e) => { setUpdateExisting(e.target.checked); clearCheck() }} />
                Update leads imported before (same lead id)
              </label>
            </div>
            <div className="field" style={{ display: 'flex', alignItems: 'flex-end' }}>
              <label className="inline-check">
                <input type="checkbox" checked={nameFromContact} onChange={(e) => { setNameFromContact(e.target.checked); clearCheck() }} />
                Name leads without a name after their phone / email
              </label>
            </div>
          </div>

          {read && (
            <div style={{ marginBottom: 10 }}>
              <p className="small" style={{ margin: '0 0 6px' }}>
                {isMetaLeadExport(read.headers) ? 'Meta lead export' : 'Lead sheet'} · {read.headers.length} columns ·{' '}
                <strong>{built?.rows.length ?? 0} lead(s) to check</strong>
                {built?.skippedTest.length > 0 && <> · {built.skippedTest.length} Meta test lead(s) left out</>}
                {built?.skippedOther.length > 0 && <> · {built.skippedOther.length} from other ad campaigns left out</>}
                {built?.unnamed.length > 0 && <> · {built.unnamed.length} without a name (row {built.unnamed.join(', ')})</>}
              </p>

              {(aligned?.missingColumn || !realign) && (
                <div className="alert info" style={{ marginBottom: 8 }}>
                  <label className="inline-check" style={{ margin: 0 }}>
                    <input type="checkbox" checked={realign} onChange={(e) => { setRealign(e.target.checked); clearCheck() }} />
                    Put values back under their headers
                  </label>
                  {aligned?.missingColumn && (
                    <div className="small" style={{ marginTop: 4 }}>
                      The rows have no value for <span className="mono">{aligned.missingColumn}</span>: from there on, each value sat one column to the left
                      in {aligned.movedRows} row(s) (a question in the header that the form didn&apos;t ask). They have been moved back.
                    </div>
                  )}
                </div>
              )}

              {ads.length > 1 && (
                <div className="field" style={{ marginBottom: 8 }}>
                  <label>Ad campaigns in this file: tick those whose leads belong to {campaign.name}</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                    {ads.map((a) => (
                      <label key={a.name || '(none)'} className="inline-check">
                        <input type="checkbox" checked={!onlyAds || onlyAds.includes(a.name)} onChange={() => toggleAd(a.name)} />
                        {a.name || '(no campaign name)'} <span className="muted small">({a.rows})</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <button type="button" className="btn secondary small-btn" onClick={() => setShowColumns((v) => !v)}>
                {showColumns ? 'Hide columns' : 'Check what each column is used for'}
              </button>
              {showColumns && (
                <div style={{ overflowX: 'auto', maxHeight: 360, marginTop: 8 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Column in the file</th>
                        <th>First value</th>
                        <th>Used as</th>
                      </tr>
                    </thead>
                    <tbody>
                      {read.headers.map((header, index) => (
                        <tr key={`${index}-${header}`} style={{ cursor: 'default' }}>
                          <td className="mono small">{header || `Column ${index + 1}`}</td>
                          <td className="small muted" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {String(sample?.cells[index] ?? '')}
                          </td>
                          <td>
                            <select value={roles[index] || 'ignore'} onChange={(e) => setRole(index, e.target.value)}>
                              {ROLE_GROUPS.map((group) => (
                                <optgroup key={group} label={group}>
                                  {LEAD_ROLES.filter((r) => r.group === group).map((r) => (
                                    <option key={r.key} value={r.key}>{r.label}</option>
                                  ))}
                                </optgroup>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {problems.length > 0 && (
            <div className="alert error" style={{ marginBottom: 10 }}>
              {problems.slice(0, 4).map((p) => <div key={p}>{p}</div>)}
            </div>
          )}

          {!job && (
            <div className="row-actions">
              <button
                type="button"
                className="btn secondary"
                disabled={busy || !built?.rows.length || problems.length > 0}
                aria-busy={busy}
                onClick={handleCheck}
              >
                {busy ? 'Checking…' : `Check ${built?.rows.length ?? 0} lead(s)`}
              </button>
            </div>
          )}

          {job && (
            <div style={{ marginTop: 6 }}>
              <div className="alert info" style={{ marginBottom: 10 }}>
                {checkSummary(job)} Nothing is saved yet.
              </div>
              {problemRows.length > 0 && (
                <div style={{ overflowX: 'auto', maxHeight: 280, marginBottom: 10 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Row</th>
                        <th>Lead</th>
                        <th>Action</th>
                        <th>Checks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {problemRows.slice(0, 200).map((r) => (
                        <tr key={r.row_no} style={{ cursor: 'default' }}>
                          <td>{r.row_no}</td>
                          <td>{r.contact_name || '—'}</td>
                          <td>
                            <StatusBadge status={r.action === 'error' ? 'failed' : r.action === 'skip' ? 'inactive' : 'active'} label={r.action} />
                          </td>
                          <td>
                            {r.errors?.map((p, i) => (
                              <div key={`e-${i}`} className="small" style={{ color: 'var(--red-fg)' }}>{p.message}</div>
                            ))}
                            {r.warnings?.map((p, i) => (
                              <div key={`w-${i}`} className="small" style={{ color: 'var(--amber-fg)' }}>{p.message}</div>
                            ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {job.error_rows > 0 && (
                <label className="inline-check" style={{ marginBottom: 10 }}>
                  <input type="checkbox" checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} />
                  Leave out {job.error_rows} row(s) with errors and import the rest
                </label>
              )}
              <div className="row-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={busy || willImport === 0 || (job.error_rows > 0 && !skipErrors)}
                  aria-busy={busy}
                  onClick={handleRun}
                >
                  {busy ? 'Importing…' : `Import ${willImport} lead(s)`}
                </button>
                <button type="button" className="btn secondary" disabled={busy} onClick={clearCheck}>Change and check again</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
