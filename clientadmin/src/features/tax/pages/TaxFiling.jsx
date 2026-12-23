import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { taxFilingApi } from '@/features/money/accountingApi.js'
import { lastMonth, quarterOptions } from '@/features/money/filing.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { taxRegistrationsApi } from '@/features/tax/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { saveFile } from '@/shared/utils/saveFile.js'

const TABS = [
  { key: 'gstr1', label: 'GSTR-1 (sales)' },
  { key: 'gstr3b', label: 'GSTR-3B (summary and payment)' },
  { key: 'tds', label: 'TDS return' },
]
const HEADS = [['igst', 'IGST'], ['cgst', 'CGST'], ['sgst', 'SGST'], ['cess', 'Cess']]
const right = { textAlign: 'right' }

// What the company files with the government, worked out from its own books.
export default function TaxFiling() {
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'gstr1'
  const [chosen, setChosen] = useState('')
  const [period, setPeriod] = useState(() => lastMonth(todayIso()))
  const registrations = useQuery(['tax-registrations', orgId], ({ signal }) => taxRegistrationsApi.list(orgId, { signal }), { enabled: Boolean(orgId) })
  const gstins = (registrations.data ?? []).filter((r) => r.regime_code === 'IN-GST')
  const gstin = gstins.some((r) => r.registration_no === chosen) ? chosen : (gstins.find((r) => r.is_default) ?? gstins[0])?.registration_no

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Tax filing</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Your GST and TDS returns for a month or quarter, ready to check and upload.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <div className="segmented" role="tablist" style={{ marginBottom: 12 }}>
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''}
            onClick={() => setParams({ tab: t.key }, { replace: true })}>{t.label}</button>
        ))}
      </div>

      {tab === 'tds' ? <TdsReturn orgId={orgId} /> : (
        <>
          <ErrorBanner error={registrations.error} onRetry={registrations.reload} />
          {registrations.data && gstins.length === 0 ? (
            <div className="panel muted">Add your GSTIN in <Link to="/tax-setup">Tax setup</Link> to prepare GST returns.</div>
          ) : (
            <>
              <div className="toolbar">
                <label className="small muted" htmlFor="tf-gstin">GSTIN</label>
                <select id="tf-gstin" value={gstin ?? ''} onChange={(e) => setChosen(e.target.value)}>
                  {gstins.map((r) => <option key={r.id} value={r.registration_no}>{r.registration_no}</option>)}
                </select>
                <label className="small muted" htmlFor="tf-period">Month</label>
                <input id="tf-period" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} required />
              </div>
              {gstin && period && <Return key={`${orgId}:${tab}:${gstin}:${period}`} orgId={orgId} kind={tab} gstin={gstin} period={period} />}
            </>
          )}
        </>
      )}
    </div>
  )
}

function useDownload() {
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  async function download(fileName, load) {
    setBusy(true)
    setError(null)
    try {
      saveFile(fileName, await load())
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return { error, busy, download }
}

function Warnings({ list }) {
  if (!list?.length) return null
  return (
    <div className="panel small">
      <strong>Check before filing</strong>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{list.map((w) => <li key={w}>{w}</li>)}</ul>
    </div>
  )
}

function AmountsTable({ first, rows }) {
  return (
    <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
      <table>
        <thead>
          <tr>
            <th>{first}</th><th style={right}>Taxable value</th>
            {HEADS.map(([key, label]) => <th key={key} style={right}>{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td>{r.label}{r.count != null && <span className="muted small"> · {r.count}</span>}</td>
              <td className="mono" style={right}>{r.taxable_value == null ? '' : money(r.taxable_value)}</td>
              {HEADS.map(([key]) => <td key={key} className="mono" style={right}>{money(r[key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Return({ orgId, kind, gstin, period }) {
  const params = { gstin, period }
  const query = useQuery(['tax-filing', orgId, kind, gstin, period],
    ({ signal }) => taxFilingApi.summary(orgId, kind, params, { signal }), { enabled: Boolean(orgId) })
  const files = useDownload()
  if (query.error && !query.data) return <ErrorBanner error={query.error} onRetry={query.reload} />
  if (!query.data) return <PanelSkeleton />
  const name = `${kind.toUpperCase()}_${gstin}_${period}`
  return (
    <>
      <Warnings list={query.data.warnings} />
      <AmountsTable first="Section" rows={kind === 'gstr1' ? query.data.sections : query.data.rows} />
      <ErrorBanner error={files.error} />
      <div className="row-actions">
        <button type="button" className="btn" disabled={files.busy} onClick={() => files.download(`${name}.json`, () => taxFilingApi.file(orgId, `${kind}.json`, params))}>
          Download file for the GST portal
        </button>
        {kind === 'gstr1' && (
          <button type="button" className="btn secondary" disabled={files.busy} onClick={() => files.download(`${name}.xlsx`, () => taxFilingApi.file(orgId, 'gstr1.xlsx', params))}>
            Download Excel to check
          </button>
        )}
      </div>
      {kind === 'gstr3b' && <SetOff orgId={orgId} gstin={gstin} period={period} setoff={query.data.setoff} onChange={query.reload} />}
    </>
  )
}

function SetOff({ orgId, gstin, period, setoff, onChange }) {
  const { user } = useAuth()
  const canPost = hasAccess(user, ACCESS.manageStatutoryPayments)
  const [opening, setOpening] = useState({ igst: '', cgst: '', sgst: '' })
  const [done, setDone] = useState(null) // the response carries the warnings
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const shown = setoff && done?.id === setoff.id ? done : setoff

  async function act(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
      invalidateBooks(orgId)
      onChange()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  const make = (e) => {
    e.preventDefault()
    const typed = Object.values(opening).some((v) => v !== '')
    act(async () => setDone(await taxFilingApi.setOff(orgId, {
      gstin, period,
      opening_credit: typed ? Object.fromEntries(Object.entries(opening).map(([k, v]) => [k, v || '0'])) : null,
    })))
  }
  const undo = () => {
    if (window.confirm(`Remove the set-off for ${period}? Its journal entry is reversed.`)) {
      act(() => taxFilingApi.removeSetOff(orgId, setoff.id))
    }
  }

  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Set off input credit and pay</h2>
      <ErrorBanner error={error} />
      {!shown ? (
        canPost ? (
          <form onSubmit={make}>
            <p className="muted small">
              Uses this month’s input tax credit against its GST in the order the law sets, and records the journal entry.
              Fill the boxes only for the first set-off made here: the credit already in your GST credit ledger.
            </p>
            <div className="grid-3">
              {HEADS.slice(0, 3).map(([key, label]) => (
                <div className="field" key={key}>
                  <label htmlFor={`so-${key}`}>Opening {label} credit</label>
                  <input id={`so-${key}`} type="number" min="0" step="0.01" value={opening[key]} placeholder="0"
                    onChange={(e) => setOpening((o) => ({ ...o, [key]: e.target.value }))} />
                </div>
              ))}
            </div>
            <button className="btn" disabled={busy} aria-busy={busy}>Set off {period}</button>
          </form>
        ) : <p className="muted small">Not set off yet.</p>
      ) : (
        <>
          <Warnings list={shown.warnings} />
          <table>
            <thead><tr><th>Tax</th><th style={right}>Owed for the month</th><th style={right}>Reverse charge</th><th style={right}>To pay in cash</th><th style={right}>Credit carried forward</th></tr></thead>
            <tbody>
              {HEADS.map(([key, label]) => (
                <tr key={key}>
                  <td>{label}</td>
                  <td className="mono" style={right}>{money(shown.liability[key])}</td>
                  <td className="mono" style={right}>{money(shown.reverse_charge[key])}</td>
                  <td className="mono" style={right}>{money(shown.cash[key])}</td>
                  <td className="mono" style={right}>{money(shown.carried_forward[key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            <strong>Total to pay in cash: {money(shown.cash_payable)}</strong>{' '}
            <span className="muted small">After paying, record it under <Link to="/statutory-payments">Statutory payments</Link> as GST.</span>
          </p>
          {canPost && <button type="button" className="btn secondary" disabled={busy} onClick={undo}>Remove set-off</button>}
        </>
      )}
    </div>
  )
}

function TdsReturn({ orgId }) {
  const options = quarterOptions(todayIso())
  const [quarter, setQuarter] = useState(options[1].value)
  const files = useDownload()
  return (
    <div className="panel">
      <p className="muted small" style={{ marginTop: 0 }}>
        An Excel sheet of the quarter’s challans and deductees, in the columns of the return (Form 140; Form 26Q before April 2026).
        Its “To check” sheet lists missing PANs and challans. Enter it in the government’s return utility to file.
      </p>
      <ErrorBanner error={files.error} />
      <div className="toolbar">
        <label className="small muted" htmlFor="tds-q">Quarter</label>
        <select id="tds-q" value={quarter} onChange={(e) => setQuarter(e.target.value)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button type="button" className="btn" disabled={files.busy} aria-busy={files.busy}
          onClick={() => files.download(`TDS_${quarter}.xlsx`, () => taxFilingApi.file(orgId, '26q', { quarter }))}>
          Download
        </button>
      </div>
    </div>
  )
}
