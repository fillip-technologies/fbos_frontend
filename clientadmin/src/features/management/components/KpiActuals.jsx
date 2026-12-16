import { useState } from 'react'
import { kpisApi } from '@/features/management/api.js'
import { isEnteredByHand, kpiValue, measurementDimensions } from '@/features/management/kpis.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

// Values recorded against KPIs in the chosen period. A value is never edited: a correction reverses
// it (optionally with the right number), so the history of what was entered stays.
export default function KpiActuals({ orgId, period, kpis, units, people, canRecord, creating, onCloseCreate }) {
  const [kpiCode, setKpiCode] = useState('')
  const [correcting, setCorrecting] = useState(null)
  const paging = useCursorPaging(25)
  const params = { kpi_code: kpiCode || undefined, from: period?.start_date, to: period?.end_date, limit: paging.limit, cursor: paging.cursor }
  const list = useQuery(['kpi-measurements', orgId, params], ({ signal }) => kpisApi.measurements(orgId, params, { signal }), {
    enabled: Boolean(orgId && period),
    keepPrevious: true,
  })
  // A reversal is shown on the value it takes back (crossed out), not as a row of its own.
  const rows = (list.data?.data ?? []).filter((m) => m.source_type !== 'reversal')
  const kpiByCode = new Map((kpis ?? []).map((k) => [k.code, k]))
  const unitName = (id) => units.find((u) => u.id === id)?.name || 'A unit'
  const personName = (id) => people.find((p) => p.id === id)?.name || 'A person'

  if (!period) return <div className="panel center-note">Choose a period.</div>
  return (
    <>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <select value={kpiCode} onChange={(e) => { setKpiCode(e.target.value); paging.reset() }} aria-label="KPI">
          <option value="">Every KPI</option>
          {[...(kpis ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
        </select>
        <span className="muted small" style={{ alignSelf: 'center' }}>{formatDate(period.start_date)} – {formatDate(period.end_date)}</span>
      </div>
      <div className={`panel${list.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead><tr><th>Day</th><th>KPI</th><th>Value</th><th>For</th><th>Entered by</th><th /></tr></thead>
          <tbody>
            {list.loading ? <TableSkeleton cols={6} rows={4} /> : rows.length === 0 ? (
              <tr><td colSpan={6} className="center-note">
                Nothing recorded in {period.name}{kpiCode ? ' for this KPI' : ''}.{canRecord ? ' Record a value with + Value.' : ''}
              </td></tr>
            ) : (
              rows.map((m) => {
                const kpi = kpiByCode.get(m.kpi_code)
                const dims = m.dimensions || {}
                const struck = m.reversed
                return (
                  <tr key={m.id}>
                    <td>{formatDate(m.measured_on)}</td>
                    <td>{kpi?.name || m.kpi_code}</td>
                    <td style={struck ? { textDecoration: 'line-through' } : undefined}>
                      {kpiValue(m.value, kpi?.unit)}
                    </td>
                    <td className="small">
                      {[dims.unit_id && unitName(dims.unit_id), dims.user_id && personName(dims.user_id)].filter(Boolean).join(', ') || <span className="muted">Whole company</span>}
                    </td>
                    <td className="small">{m.source_type === 'manual' ? (m.entered_by ? personName(m.entered_by) : 'By hand') : 'Automatic'}</td>
                    <td>
                      {struck ? <StatusBadge status="superseded" label="Corrected" /> : canRecord && m.source_type === 'manual' && (
                        <button className="btn secondary small-btn" onClick={() => setCorrecting({ m, kpi })}>Correct</button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(list.data)} disabled={list.refreshing} />

      {creating && (
        <RecordDialog orgId={orgId} period={period} kpis={(kpis ?? []).filter((k) => k.status === 'active' && isEnteredByHand(k))}
          defaultCode={kpiCode} units={units} people={people}
          onClose={onCloseCreate} onSaved={() => { onCloseCreate(); list.reload() }} />
      )}
      {correcting && (
        <CorrectDialog orgId={orgId} measurement={correcting.m} kpi={correcting.kpi}
          onClose={() => setCorrecting(null)} onSaved={() => { setCorrecting(null); list.reload() }} />
      )}
    </>
  )
}

function clampToPeriod(day, period) {
  if (day < period.start_date) return period.start_date
  if (day > period.end_date) return period.end_date
  return day
}

function RecordDialog({ orgId, period, kpis, defaultCode, units, people, onClose, onSaved }) {
  const [kpiCode, setKpiCode] = useState(kpis.some((k) => k.code === defaultCode) ? defaultCode : kpis[0]?.code || '')
  const [day, setDay] = useState(clampToPeriod(todayIso(), period))
  const [value, setValue] = useState('')
  const [unitId, setUnitId] = useState('')
  const [userId, setUserId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(null)
  const kpi = kpis.find((k) => k.code === kpiCode)

  async function save(e, another) {
    e.preventDefault()
    if (!kpi || value === '' || !Number.isFinite(Number(value))) return
    setSaving(true)
    setError(null)
    try {
      const written = await kpisApi.record(orgId, {
        kpi_code: kpi.code, measured_on: day, value: Number(value), dimensions: measurementDimensions({ unitId, userId }),
      })
      if (!another) return onSaved()
      setSaved(written)
      setValue('')
      setSaving(false)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="Record a KPI value" onClose={saved ? onSaved : onClose}>
      <form onSubmit={(e) => save(e, false)}>
        <ErrorBanner error={error} />
        {saved && <div className="panel small" role="status">Saved {kpiValue(saved.measurement.value, kpi?.unit)} for {formatDate(saved.measurement.measured_on)}. Results updated: {saved.recalculated_results}.</div>}
        {kpis.length === 0 ? (
          <div className="panel center-note">No KPI takes values by hand. Ratio KPIs are worked out from their two KPIs.</div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="ms-kpi">KPI</label>
              <select id="ms-kpi" value={kpiCode} onChange={(e) => setKpiCode(e.target.value)}>
                {kpis.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div className="field">
                <label htmlFor="ms-day">Day</label>
                <input id="ms-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="ms-value">Value</label>
                <input id="ms-value" type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} required autoFocus />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div className="field">
                <label htmlFor="ms-unit">Branch, department or team</label>
                <select id="ms-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">None (company-wide)</option>
                  {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
              {people.length > 0 && (
                <div className="field">
                  <label htmlFor="ms-person">Person</label>
                  <select id="ms-person" value={userId} onChange={(e) => setUserId(e.target.value)}>
                    <option value="">None</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.name || p.email}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div className="hint" style={{ marginBottom: 8 }}>
              Every value counts for the whole company. Pick a unit for it to count towards that unit&rsquo;s target too,
              and a person for theirs. For a person&rsquo;s value to count for their team as well, pick both.
            </div>
          </>
        )}
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={saved ? onSaved : onClose}>{saved ? 'Done' : 'Cancel'}</button>
          {kpis.length > 0 && (
            <button type="button" className="btn secondary" disabled={saving} onClick={(e) => save(e, true)}>Save and add another</button>
          )}
          <button className="btn" disabled={saving || !kpis.length} aria-busy={saving}>{saving ? 'Saving…' : 'Save value'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function CorrectDialog({ orgId, measurement, kpi, onClose, onSaved }) {
  const [mode, setMode] = useState('replace')
  const [value, setValue] = useState(String(measurement.value))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (mode === 'replace' && (value === '' || !Number.isFinite(Number(value)))) return
    setSaving(true)
    setError(null)
    try {
      await kpisApi.reverse(orgId, measurement.id, mode === 'replace' ? { replacement_value: Number(value) } : {})
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Correct ${kpi?.name || measurement.kpi_code} on ${formatDate(measurement.measured_on)}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <p className="muted small">Recorded: {kpiValue(measurement.value, kpi?.unit)}. The old value stays in the history, crossed out.</p>
        <label className="field"><input type="radio" name="fix" checked={mode === 'replace'} onChange={() => setMode('replace')} /> <span style={{ display: 'inline' }}>Replace it with</span></label>
        {mode === 'replace' && (
          <div className="field"><input type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Right value" required /></div>
        )}
        <label className="field"><input type="radio" name="fix" checked={mode === 'remove'} onChange={() => setMode('remove')} /> <span style={{ display: 'inline' }}>Take it back (it should not have been entered)</span></label>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : mode === 'replace' ? 'Replace value' : 'Take back value'}</button>
        </div>
      </form>
    </Dialog>
  )
}
