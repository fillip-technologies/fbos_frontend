import { useState } from 'react'
import { kpisApi } from '@/features/management/api.js'
import {
  companyThresholds,
  DEFAULT_AMBER,
  DEFAULT_GREEN,
  DISTINCT_ON,
  isEnteredByHand,
  KPI_AGGREGATIONS,
  KPI_DIRECTIONS,
  KPI_FREQUENCIES,
  KPI_UNITS,
  kpiCodeFrom,
  kpiFormProblem,
  kpiFormula,
  thresholdProblem,
  thresholdText,
} from '@/features/management/kpis.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { searchRows } from '@/shared/utils/search.js'

// The company's KPIs: what each one measures, how its values add up in a period, who owns it and
// when it counts as on track. Retired KPIs stay listed (their history is kept) but take no new targets.
export default function KpiLibrary({ orgId, kpis, people, units, canManage, onChanged, creating, onCloseCreate }) {
  const [q, setQ] = useState('')
  const [showRetired, setShowRetired] = useState(false)
  const [editing, setEditing] = useState(null)
  const all = kpis.data ?? []
  const shown = searchRows(
    all.filter((k) => showRetired || k.status !== 'retired'),
    q,
    (k) => [k.name, k.code, k.owner?.name]
  ).sort((a, b) => a.name.localeCompare(b.name))
  const paged = usePageSlice(shown)
  const retiredCount = all.filter((k) => k.status === 'retired').length

  return (
    <>
      <ErrorBanner error={kpis.error} onRetry={kpis.reload} />
      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="search" placeholder="Search KPIs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search KPIs" />
        {retiredCount > 0 && (
          <label className="small"><input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} /> Show retired ({retiredCount})</label>
        )}
      </div>
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th>KPI</th><th>Measured in</th><th>Better when</th><th>A period&rsquo;s number</th><th>How often</th><th>Owner</th><th>Colours</th><th /></tr>
          </thead>
          <tbody>
            {kpis.loading ? <TableSkeleton cols={8} rows={4} /> : shown.length === 0 ? (
              <tr><td colSpan={8} className="center-note">
                {all.length === 0 ? (canManage ? 'No KPIs yet. Add the first one with + KPI.' : 'No KPIs yet.') : 'No KPI matches.'}
              </td></tr>
            ) : (
              paged.rows.map((k) => {
                const t = companyThresholds(k)
                const unitRows = (k.thresholds ?? []).filter((row) => row.scope_unit_id).length
                return (
                  <tr key={k.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{k.name}</div>
                      <div className="muted small mono">{k.code}</div>
                      {k.status === 'retired' && <StatusBadge status="retired" label="Retired" />}
                    </td>
                    <td>{KPI_UNITS[k.unit] || k.unit}</td>
                    <td>{k.direction === 'lower_is_better' ? 'Lower' : 'Higher'}</td>
                    <td>
                      {aggregationText(k, all)}
                      <div className="muted small">{isEnteredByHand(k) ? 'Values entered by hand' : k.aggregation === 'ratio' ? 'Worked out from the two KPIs' : 'Fed automatically'}</div>
                    </td>
                    <td>{KPI_FREQUENCIES[k.frequency] || k.frequency}</td>
                    <td>{k.owner?.name || 'Unknown'}</td>
                    <td className="small">
                      Green from {t.green}%, amber from {t.amber}%
                      {!t.own && <div className="muted">Standard levels</div>}
                      {unitRows > 0 && <div className="muted">{unitRows === 1 ? '1 unit has its own' : `${unitRows} units have their own`}</div>}
                    </td>
                    <td>{canManage && <button className="btn secondary small-btn" onClick={() => setEditing(k)}>Edit</button>}</td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paged.pagerProps} />

      {creating && (
        <KpiDialog orgId={orgId} kpis={all} people={people} units={units} onRefresh={onChanged}
          onClose={onCloseCreate} onSaved={() => { onCloseCreate(); onChanged() }} />
      )}
      {editing && (
        <KpiDialog orgId={orgId} kpi={editing} kpis={all} people={people} units={units} onRefresh={onChanged}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged() }} />
      )}
    </>
  )
}

function aggregationText(kpi, all) {
  if (kpi.aggregation === 'count_distinct') return `Count different ${DISTINCT_ON[kpi.formula?.distinct_on] || 'values'}`
  if (kpi.aggregation === 'ratio') {
    const name = (code) => all.find((k) => k.code === code)?.name || code || '?'
    const scale = kpi.formula?.scale && kpi.formula.scale !== 1 ? ` × ${kpi.formula.scale}` : ''
    return `${name(kpi.formula?.numerator)} ÷ ${name(kpi.formula?.denominator)}${scale}`
  }
  return KPI_AGGREGATIONS[kpi.aggregation] || kpi.aggregation
}

const fieldError = (error, field) => getFieldErrors(error)?.[field]

// One form for a new KPI and for changing one. Saving the definition and its colour levels are two
// calls: the levels are their own rows on the API (replace = delete the old row, add the new one).
function KpiDialog({ orgId, kpi = null, kpis, people, units, onRefresh, onClose, onSaved }) {
  const editing = Boolean(kpi)
  const own = companyThresholds(kpi)
  const [name, setName] = useState(kpi?.name || '')
  const [code, setCode] = useState(kpi?.code || '')
  const [codeTouched, setCodeTouched] = useState(editing)
  const [unit, setUnit] = useState(kpi?.unit || 'number')
  const [direction, setDirection] = useState(kpi?.direction || 'higher_is_better')
  const [aggregation, setAggregation] = useState(kpi?.aggregation || 'sum')
  const [distinctOn, setDistinctOn] = useState(kpi?.formula?.distinct_on || 'user_id')
  const [numerator, setNumerator] = useState(kpi?.formula?.numerator || '')
  const [denominator, setDenominator] = useState(kpi?.formula?.denominator || '')
  const [scale, setScale] = useState(kpi?.formula?.scale != null ? String(kpi.formula.scale) : '100')
  const [frequency, setFrequency] = useState(kpi?.frequency || 'monthly')
  const [owner, setOwner] = useState(kpi?.owner?.id || '')
  const [retired, setRetired] = useState(kpi?.status === 'retired')
  const [green, setGreen] = useState(String(own.green))
  const [amber, setAmber] = useState(String(own.amber))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [problem, setProblem] = useState(null)

  // Ratio KPIs divide two summed KPIs (Management's rule).
  const summed = kpis.filter((k) => k.aggregation === 'sum' && k.code !== kpi?.code)
  const ownerOptions = people.length ? people : kpi?.owner?.id ? [{ id: kpi.owner.id, name: kpi.owner.name }] : []

  async function submit(e) {
    e.preventDefault()
    const formProblem =
      kpiFormProblem({ code: editing ? undefined : code, name, aggregation, distinctOn, numerator, denominator }) ||
      (!owner ? 'Choose who owns the KPI.' : null) ||
      thresholdProblem(green, amber)
    setProblem(formProblem)
    if (formProblem) return
    setSaving(true)
    setError(null)
    const formula = kpiFormula({ aggregation, distinctOn, numerator, denominator, scale })
    try {
      let savedCode = kpi?.code
      if (editing) {
        const body = {}
        if (name.trim() !== kpi.name) body.name = name.trim()
        if (unit !== kpi.unit) body.unit = unit
        if (direction !== kpi.direction) body.direction = direction
        if (aggregation !== kpi.aggregation) body.aggregation = aggregation
        if (JSON.stringify(formula) !== JSON.stringify(kpi.formula ?? null)) body.formula = formula
        if (frequency !== kpi.frequency) body.frequency = frequency
        if (owner !== kpi.owner?.id) body.owner_user_id = owner
        if (retired !== (kpi.status === 'retired')) body.status = retired ? 'retired' : 'active'
        if (Object.keys(body).length) await kpisApi.update(orgId, kpi.code, body)
      } else {
        const created = await kpisApi.create(orgId, {
          code: code.trim(), name: name.trim(), unit, direction, aggregation, formula, frequency, owner_user_id: owner,
        })
        savedCode = created.code
      }
      const g = Number(green)
      const a = Number(amber)
      const changed = own.own ? g !== own.green || a !== own.amber : g !== DEFAULT_GREEN || a !== DEFAULT_AMBER
      if (changed) {
        if (own.id) await kpisApi.removeThreshold(orgId, savedCode, own.id)
        await kpisApi.addThreshold(orgId, savedCode, { scope_unit_id: null, green_from_pct: g, amber_from_pct: a })
      }
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={editing ? `Edit KPI: ${kpi.name}` : 'New KPI'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        {problem && <div className="field-error" role="alert" style={{ marginBottom: 12 }}>{problem}</div>}
        <div className="field">
          <label htmlFor="kpi-name">Name</label>
          <input id="kpi-name" value={name} required maxLength={255}
            onChange={(e) => { setName(e.target.value); if (!codeTouched) setCode(kpiCodeFrom(e.target.value)) }} />
          <div className="hint">What is measured, e.g. &ldquo;New customers won&rdquo; or &ldquo;Tickets solved on time&rdquo;.</div>
        </div>
        <div className="field">
          <label htmlFor="kpi-code">Code</label>
          <input id="kpi-code" className="mono" value={code} disabled={editing} required maxLength={100}
            onChange={(e) => { setCode(e.target.value); setCodeTouched(true) }} />
          <div className="hint">{editing ? 'A KPI keeps its code.' : 'Short and unique; it cannot be changed later.'}</div>
          {fieldError(error, 'code') && <div className="field-error">{fieldError(error, 'code')}</div>}
        </div>
        <div className="form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          <div className="field">
            <label htmlFor="kpi-unit">Measured in</label>
            <select id="kpi-unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
              {Object.entries(KPI_UNITS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="kpi-direction">Better when</label>
            <select id="kpi-direction" value={direction} onChange={(e) => setDirection(e.target.value)}>
              {Object.entries(KPI_DIRECTIONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="kpi-frequency">Measured</label>
            <select id="kpi-frequency" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              {Object.entries(KPI_FREQUENCIES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <div className="hint">A monthly KPI can be read for a month, a quarter or a year, not for a week.</div>
          </div>
        </div>
        <div className="field">
          <label htmlFor="kpi-aggregation">A period&rsquo;s number is</label>
          <select id="kpi-aggregation" value={aggregation} onChange={(e) => setAggregation(e.target.value)}>
            {Object.entries(KPI_AGGREGATIONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <div className="hint">How the values recorded in a month or quarter become its one number.</div>
          {fieldError(error, 'formula') && <div className="field-error">{fieldError(error, 'formula')}</div>}
        </div>
        {aggregation === 'count_distinct' && (
          <div className="field">
            <label htmlFor="kpi-distinct">Count different</label>
            <select id="kpi-distinct" value={distinctOn} onChange={(e) => setDistinctOn(e.target.value)}>
              {Object.entries(DISTINCT_ON).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
        )}
        {aggregation === 'ratio' && (
          summed.length < 2 ? (
            <div className="panel center-note small">A ratio divides two KPIs whose values are added up. Add those two first.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <div className="field">
                <label htmlFor="kpi-num">Divide</label>
                <select id="kpi-num" value={numerator} onChange={(e) => setNumerator(e.target.value)} required>
                  <option value="">Choose a KPI</option>
                  {summed.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="kpi-den">By</label>
                <select id="kpi-den" value={denominator} onChange={(e) => setDenominator(e.target.value)} required>
                  <option value="">Choose a KPI</option>
                  {summed.map((k) => <option key={k.code} value={k.code}>{k.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="kpi-scale">Then multiply by</label>
                <input id="kpi-scale" type="number" step="any" value={scale} onChange={(e) => setScale(e.target.value)} />
                <div className="hint">100 gives a percentage.</div>
              </div>
            </div>
          )
        )}
        <div className="field">
          <label htmlFor="kpi-owner">Owner</label>
          <select id="kpi-owner" value={owner} onChange={(e) => setOwner(e.target.value)} required>
            <option value="">Choose a person</option>
            {ownerOptions.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
          </select>
          {!people.length && <div className="hint">You need access to the user list to pick someone else.</div>}
        </div>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: '8px 0' }}>
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>When is it on track?</legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <div className="field">
              <label htmlFor="kpi-green">Green (on track) from % of target</label>
              <input id="kpi-green" type="number" min="0" max="999" step="any" value={green} onChange={(e) => setGreen(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="kpi-amber">Amber (at risk) from % of target</label>
              <input id="kpi-amber" type="number" min="0" max="999" step="any" value={amber} onChange={(e) => setAmber(e.target.value)} required />
            </div>
          </div>
          <div className="hint">{thresholdText({ green: green || '?', amber: amber || '?' })}. Below amber is red.</div>
        </fieldset>
        {editing && (
          <UnitThresholds orgId={orgId} kpi={kpi} units={units} onChanged={onRefresh} />
        )}
        {editing && (
          <label className="field">
            <input type="checkbox" checked={retired} onChange={(e) => setRetired(e.target.checked)} />{' '}
            <span style={{ display: 'inline' }}>Retired: kept for its history, no new targets</span>
          </label>
        )}
        {editing && aggregation !== kpi.aggregation && (
          <div className="hint" style={{ marginBottom: 8 }}>Changing how the number is worked out starts a new version of the KPI; results already calculated are recalculated with the new rule.</div>
        )}
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : editing ? 'Save KPI' : 'Add KPI'}</button>
        </div>
      </form>
    </Dialog>
  )
}

// Levels for one branch, department or team, where the company-wide ones don't fit.
function UnitThresholds({ orgId, kpi, units, onChanged }) {
  const [rows, setRows] = useState(() => (kpi.thresholds ?? []).filter((t) => t.scope_unit_id))
  const [unitId, setUnitId] = useState('')
  const [green, setGreen] = useState(String(DEFAULT_GREEN))
  const [amber, setAmber] = useState(String(DEFAULT_AMBER))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [problem, setProblem] = useState(null)
  const unitName = (id) => units.find((u) => u.id === id)?.name || 'A unit'
  const free = units.filter((u) => !rows.some((r) => r.scope_unit_id === u.id))

  async function add() {
    const p = !unitId ? 'Choose a unit.' : thresholdProblem(green, amber)
    setProblem(p)
    if (p) return
    setBusy(true)
    setError(null)
    try {
      const added = await kpisApi.addThreshold(orgId, kpi.code, { scope_unit_id: unitId, green_from_pct: Number(green), amber_from_pct: Number(amber) })
      setRows((list) => [...list, added])
      setUnitId('')
      onChanged()
    } catch (err) {
      setError(err)
    }
    setBusy(false)
  }
  async function remove(id) {
    setBusy(true)
    setError(null)
    try {
      await kpisApi.removeThreshold(orgId, kpi.code, id)
      setRows((list) => list.filter((r) => r.id !== id))
      onChanged()
    } catch (err) {
      setError(err)
    }
    setBusy(false)
  }

  if (!units.length && !rows.length) return null
  return (
    <details style={{ margin: '8px 0 12px' }} open={rows.length > 0}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Other levels for a branch, department or team</summary>
      <ErrorBanner error={error} />
      {problem && <div className="field-error" role="alert">{problem}</div>}
      {rows.length > 0 && (
        <table style={{ marginTop: 8 }}>
          <thead><tr><th>Unit</th><th>Green from</th><th>Amber from</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{unitName(r.scope_unit_id)}</td>
                <td>{r.green_from_pct}%</td>
                <td>{r.amber_from_pct}%</td>
                <td><button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => remove(r.id)}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {free.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 8 }}>
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} aria-label="Unit">
            <option value="">Choose a unit</option>
            {free.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <input type="number" min="0" max="999" step="any" value={green} onChange={(e) => setGreen(e.target.value)} aria-label="Green from %" style={{ width: 110 }} />
          <input type="number" min="0" max="999" step="any" value={amber} onChange={(e) => setAmber(e.target.value)} aria-label="Amber from %" style={{ width: 110 }} />
          <button type="button" className="btn secondary small-btn" disabled={busy} onClick={add}>Add levels</button>
        </div>
      )}
      <div className="hint">Saved at once; the rest of the form is saved with Save KPI.</div>
    </details>
  )
}
