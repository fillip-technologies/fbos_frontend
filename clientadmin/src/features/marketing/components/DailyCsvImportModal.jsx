import { useState } from 'react'
import { campaignImportsApi } from '@/features/marketing/api.js'
import { CAMPAIGN_OBJECTIVES, formatMoney } from '@/features/marketing/campaigns.js'
import { decodeBytes, looksLikeLeadFile } from '@/features/marketing/metaLeads.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function DailyCsvImportModal({
  orgId,
  campaignId = null,
  objective = null,
  currency = 'INR',
  onLeadFile = null,
  onImported,
  onClose,
}) {
  const [fileName, setFileName] = useState('campaign_daily.csv')
  const [platformHint, setPlatformHint] = useState('auto')
  const [overwrite, setOverwrite] = useState(true)
  const [skipErrors, setSkipErrors] = useState(false)
  const [csvText, setCsvText] = useState('')
  const [checked, setChecked] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [leadFile, setLeadFile] = useState(false)
  const [result, setResult] = useState(null)

  async function handleFileSelect(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    setLeadFile(false)
    const buf = await file.arrayBuffer()
    if (/\.xlsx?$/i.test(file.name)) {
      const XLSX = await import('xlsx')
      const book = XLSX.read(buf, { type: 'array' })
      setCsvText(XLSX.utils.sheet_to_csv(book.Sheets[book.SheetNames[0]], { blankrows: false }))
    } else {
      // Meta's downloads may be UTF-16 and tab separated; the server detects the delimiter.
      setCsvText(decodeBytes(buf))
    }
    setChecked(null)
    setResult(null)
    setError(null)
  }

  async function handleCheck(e) {
    e.preventDefault()
    if (!csvText.trim()) return
    // A leads export (one person per row) is not a results report: send it to the lead import instead.
    if (looksLikeLeadFile(csvText)) {
      setLeadFile(true)
      setChecked(null)
      return
    }
    setLeadFile(false)
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const res = await campaignImportsApi.checkCsv(orgId, {
        campaign_id: campaignId || null,
        file_name: fileName || 'campaign_daily.csv',
        platform_hint: platformHint,
        overwrite_existing: overwrite,
        csv_text: csvText,
      })
      setChecked(res)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function handleRun() {
    if (!checked?.campaign_import?.id) return
    setBusy(true)
    setError(null)
    try {
      const ran = await campaignImportsApi.run(orgId, checked.campaign_import.id, skipErrors)
      setResult(ran)
      onImported?.(ran)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const imp = checked?.campaign_import

  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div className="section-head" style={{ marginBottom: 10 }}>
        <div>
          <h3 style={{ fontSize: 16, margin: 0 }}>Import daily results CSV (Google Ads or Meta)</h3>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Upload a Google Ads or Meta Ads Manager report (CSV, tab-separated or Excel), broken down by day. Every row is checked first before saving anything.
          </p>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Meta&apos;s <strong>Results</strong> column counts what the campaign is optimised for. Add the <strong>Result indicator</strong> column to the report to be exact;
            otherwise it follows this campaign&apos;s objective{objective ? ` (${CAMPAIGN_OBJECTIVES[objective] || objective})` : ''}: lead generation → leads,
            sales and app promotion → conversions, traffic → clicks; awareness and engagement results (reach, ThruPlays) are not stored.
          </p>
        </div>
        {onClose && <button type="button" className="btn secondary small-btn" onClick={onClose}>Close</button>}
      </div>
      <ErrorBanner error={error} />
      {leadFile && (
        <div className="alert info" style={{ marginBottom: 12 }}>
          <strong>This is a leads file</strong> (one person per row with name, phone and email), not a daily results report.
          Daily results need a report from Ads Manager with Day, Amount spent, Impressions and Results.
          {onLeadFile ? (
            <div className="row-actions" style={{ marginTop: 8 }}>
              <button type="button" className="btn" onClick={() => onLeadFile({ text: csvText, fileName })}>
                Import these leads into this campaign
              </button>
            </div>
          ) : (
            <> Import it from a campaign&apos;s Leads tab: Import leads from Meta lead form CSV.</>
          )}
        </div>
      )}

      {result && (
        <div className="alert success" style={{ marginBottom: 12 }}>
          Import complete: {result.created} created, {result.updated} updated, {result.skipped} skipped.
        </div>
      )}

      {!result && (
        <form onSubmit={handleCheck}>
          <div className="grid-3">
            <div className="field">
              <label htmlFor="csv-file">Choose CSV file</label>
              <input id="csv-file" type="file" accept=".csv,.tsv,.txt,.xls,.xlsx,text/csv" onChange={handleFileSelect} />
            </div>
            <div className="field">
              <label htmlFor="csv-platform">CSV export format</label>
              <select id="csv-platform" value={platformHint} onChange={(e) => { setPlatformHint(e.target.value); setChecked(null) }}>
                <option value="auto">Auto-detect (Google / Meta)</option>
                <option value="google_ads">Google Ads export</option>
                <option value="meta">Meta Ads Manager export</option>
              </select>
            </div>
            <div className="field" style={{ display: 'flex', alignItems: 'flex-end' }}>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={overwrite}
                  onChange={(e) => { setOverwrite(e.target.checked); setChecked(null) }}
                />
                Overwrite existing dates
              </label>
            </div>
          </div>

          <div className="field">
            <label htmlFor="csv-text">Or paste CSV rows</label>
            <textarea
              id="csv-text"
              rows={5}
              value={csvText}
              onChange={(e) => { setCsvText(e.target.value); setChecked(null); setLeadFile(false) }}
              placeholder={'Day,Campaign,Cost (INR),Impr.,Clicks,Conversions\n2026-12-01,Q4 Search Lead Gen,1500.00,12000,320,10'}
              className="mono"
              style={{ fontSize: 12 }}
            />
          </div>

          <div className="row-actions">
            <button className="btn secondary" type="submit" disabled={busy || !csvText.trim()}>
              {busy && !imp ? 'Checking…' : 'Check CSV'}
            </button>
          </div>
        </form>
      )}

      {imp && !result && (
        <div style={{ marginTop: 16 }}>
          <div className="alert info" style={{ marginBottom: 10 }}>
            <strong>Checked {imp.checked_rows} row(s):</strong> {imp.to_create} to create, {imp.to_update} to update, {imp.to_skip} to skip, {imp.error_rows} error(s). Nothing is saved yet.
          </div>
          <div style={{ overflowX: 'auto', maxHeight: 280 }}>
            <table>
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Date</th>
                  <th>Campaign</th>
                  <th>Spend</th>
                  <th>Impr.</th>
                  <th>Clicks</th>
                  <th>Leads / Conv.</th>
                  <th>Action & checks</th>
                </tr>
              </thead>
              <tbody>
                {(checked.rows || []).slice(0, 100).map((r) => (
                  <tr key={r.row_no} style={{ cursor: 'default' }}>
                    <td>{r.row_no}</td>
                    <td>{r.metric_date || '—'}</td>
                    <td>{r.campaign_name || '—'}</td>
                    <td>{r.spend != null ? formatMoney(r.spend, currency) : '—'}</td>
                    <td>{r.impressions ?? 0}</td>
                    <td>{r.clicks ?? 0}</td>
                    <td>{r.leads_reported ?? 0} / {r.conversions ?? 0}</td>
                    <td>
                      <StatusBadge status={r.action === 'error' ? 'failed' : r.action === 'skip' ? 'inactive' : 'active'} label={r.action} />
                      {r.errors?.map((e, i) => (
                        <div key={`e-${i}`} className="small" style={{ color: 'var(--red-fg)' }}>{e.message}</div>
                      ))}
                      {r.warnings?.map((w, i) => (
                        <div key={`w-${i}`} className="small" style={{ color: 'var(--amber-fg)' }}>{w.message}</div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {imp.error_rows > 0 && (
            <label className="inline-check" style={{ marginTop: 10 }}>
              <input type="checkbox" checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} />
              Skip {imp.error_rows} row(s) with errors and import valid rows
            </label>
          )}
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn"
              disabled={busy || (imp.error_rows > 0 && !skipErrors) || (imp.to_create + imp.to_update === 0 && !skipErrors)}
              onClick={handleRun}
            >
              {busy ? 'Importing…' : `Import ${imp.to_create + imp.to_update} row(s)`}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
