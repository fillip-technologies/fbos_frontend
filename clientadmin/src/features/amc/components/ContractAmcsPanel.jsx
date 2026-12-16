import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { amcsApi } from '@/features/amc/api.js'
import { addMonthsEndIso } from '@/features/amc/onboarding.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { formatMoney } from '@/features/customers/utils.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import { formatDate } from '@/shared/utils/format.js'

export default function ContractAmcsPanel({ orgId, contract, onAdded }) {
  const { user: me } = useAuth()
  const [searchParams] = useSearchParams()
  const canManageAmcs = hasAccess(me, ACCESS.manageAmcs)
  const canReadAmcs = hasAccess(me, ACCESS.amcs)
  const canAdd =
    canManageAmcs &&
    contract.contract_type !== 'amc' &&
    Boolean(contract.accepted_quotation_id) &&
    ['pending_signature', 'active'].includes(contract.status)

  const { data: choices } = useQuery(
    ['quotation-amc-choices', orgId, contract.accepted_quotation_id, contract.start_date],
    ({ signal }) =>
      amcsApi.quotationChoices(orgId, contract.accepted_quotation_id, contract.start_date, { signal }),
    { enabled: Boolean(orgId && canAdd) },
  )

  const amcs = contract.amcs || []
  const coveredLines = new Set(amcs.filter((a) => a.status !== 'cancelled').map((a) => a.quotation_line_no))
  const addableLines = (choices?.lines || []).filter((line) => !coveredLines.has(line.quotation_line_no))

  const requestedLine = Number(searchParams.get('addLine') || 0)
  const [addingLine, setAddingLine] = useState(null)
  const [form, setForm] = useState({ plan_id: '', start_date: '', price: '', currency: contract.total_value?.currency || 'INR' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const activeLine = addingLine || (requestedLine ? addableLines.find((l) => l.quotation_line_no === requestedLine) : null)

  function openAdd(line) {
    const defOpt = line.options.find((o) => o.is_default) || line.options[0]
    setError(null)
    setAddingLine(line)
    if (defOpt) {
      setForm({
        plan_id: defOpt.plan_id,
        start_date: defOpt.start_date,
        price: String(Number(defOpt.price?.amount ?? 0)),
        currency: defOpt.price?.currency || 'INR',
      })
    }
  }

  function pickPlan(line, planId) {
    const opt = line.options.find((o) => o.plan_id === planId)
    if (!opt) return
    setForm({
      plan_id: opt.plan_id,
      start_date: opt.start_date,
      price: String(Number(opt.price?.amount ?? 0)),
      currency: opt.price?.currency || 'INR',
    })
  }

  async function submitAdd(e, line) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const body = {
        quotation_line_no: line.quotation_line_no,
        plan_id: form.plan_id || (line.options.find((o) => o.is_default) || line.options[0])?.plan_id,
      }
      if (form.start_date) body.start_date = form.start_date
      if (form.price !== '' && !Number.isNaN(Number(form.price))) {
        body.price = { amount: Number(form.price), currency: form.currency }
      }
      await amcsApi.addToContract(orgId, contract.id, body)
      invalidate(['contract', orgId, contract.id])
      invalidate(['contracts', orgId])
      invalidate(['amcs', orgId])
      invalidate(['amc-declines', orgId])
      setAddingLine(null)
      onAdded()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  if (contract.contract_type === 'amc') return null
  if (amcs.length === 0 && addableLines.length === 0) return null

  const activeOpt = activeLine?.options.find((o) => o.plan_id === (form.plan_id || (activeLine.options.find((x) => x.is_default) || activeLine.options[0])?.plan_id))
  const effectiveStart = form.start_date || activeOpt?.start_date || ''
  const previewEnd = activeOpt ? addMonthsEndIso(effectiveStart, activeOpt.term_months) : ''

  return (
    <div className="panel">
      <div className="section-head">
        <h2 style={{ fontSize: 17 }}>AMCs</h2>
      </div>

      {amcs.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th>AMC no</th>
              <th>Plan</th>
              <th>Dates</th>
              <th>Price</th>
              <th>AMC contract</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {amcs.map((a) => (
              <tr key={a.id} style={{ cursor: 'default' }}>
                <td className="mono">
                  {canReadAmcs ? <Link to={`/amc/${a.id}`}>{a.amc_no}</Link> : a.amc_no}
                </td>
                <td>{a.plan_name}</td>
                <td className="small">{formatDate(a.start_date)} – {formatDate(a.end_date)}</td>
                <td>{formatMoney(a.price)}</td>
                <td className="mono small">
                  <Link to={`/contracts/${a.amc_contract_id}`}>{a.amc_contract_no}</Link>
                </td>
                <td><StatusBadge status={a.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted small" style={{ marginTop: 0 }}>No AMCs have been added to this contract yet.</p>
      )}

      {addableLines.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="subpanel-title" style={{ marginBottom: 8 }}>Lines without an AMC</div>
          {addableLines.map((line) => (
            <div key={line.quotation_line_no} className="subpanel" style={{ padding: 12, marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <strong>Line {line.quotation_line_no}: {line.description || line.offering_name}</strong>
                  <span className="muted small"> × {line.quantity}</span>
                </div>
                {activeLine?.quotation_line_no !== line.quotation_line_no && (
                  <button type="button" className="btn secondary small" onClick={() => openAdd(line)}>
                    Add AMC
                  </button>
                )}
              </div>

              {activeLine?.quotation_line_no === line.quotation_line_no && (
                <form onSubmit={(e) => submitAdd(e, line)} style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <ErrorBanner error={error} />
                  <div className="grid-3">
                    <div className="field">
                      <label htmlFor={`add-amc-plan-${line.quotation_line_no}`}>Plan</label>
                      <select
                        id={`add-amc-plan-${line.quotation_line_no}`}
                        value={form.plan_id || activeOpt?.plan_id || ''}
                        onChange={(e) => pickPlan(line, e.target.value)}
                      >
                        {line.options.map((opt) => (
                          <option key={opt.plan_id} value={opt.plan_id}>
                            {opt.name} ({formatMoney(opt.price)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor={`add-amc-start-${line.quotation_line_no}`}>Start date</label>
                      <input
                        id={`add-amc-start-${line.quotation_line_no}`}
                        type="date"
                        value={effectiveStart}
                        onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`add-amc-price-${line.quotation_line_no}`}>Price ({form.currency})</label>
                      <input
                        id={`add-amc-price-${line.quotation_line_no}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.price !== '' ? form.price : String(Number(activeOpt?.price?.amount ?? 0))}
                        onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                      />
                    </div>
                  </div>
                  {previewEnd && <div className="muted small">Ends: {formatDate(previewEnd)}</div>}
                  <div className="row-actions">
                    <button type="submit" className="btn small" disabled={saving}>
                      {saving ? 'Adding…' : 'Create AMC'}
                    </button>
                    <button type="button" className="btn secondary small" onClick={() => setAddingLine(null)} disabled={saving}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
