import { useState } from 'react'
import { Link } from 'react-router-dom'
import { contractsApi } from '@/features/sales/api.js'
import { feeTermLine } from '@/features/sales/sellingTerms.js'
import { changeableFees, feeChangeBody, firstOfNextMonth } from '@/features/sales/retainers.js'
import { formatMoney } from '@/features/customers/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { formatDate } from '@/shared/utils/format.js'

const BLANK_FEE = { amount: '', fee_percent: '', minimum_fee: '', reason: '' }

// Change a fee from a date: the months before keep their fee, later ones are billed at the new one.
function FeeChangeForm({ orgId, contract, onSaved, onClose }) {
  const fees = changeableFees(contract)
  const [seq, setSeq] = useState(fees[0]?.seq ?? '')
  const [form, setForm] = useState({ ...BLANK_FEE, effective_from: firstOfNextMonth() })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const term = fees.find((t) => String(t.seq) === String(seq))
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const onSpend = term?.fee_type === 'percent_of_spend'

  async function submit(e) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      onSaved(await contractsApi.changeFee(orgId, contract, feeChangeBody(term, form, contract.total_value?.currency || 'INR')))
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (!term) return <p className="muted small">There is no running fee to change.</p>
  return (
    <form className="inline-panel" onSubmit={submit}>
      <div className="form-panel-head">
        <div>
          <h3>Change monthly fee</h3>
          <p className="form-panel-sub">Invoiced months keep their existing fee; future days are billed at the updated rate.</p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={onClose} disabled={busy}>Close</button>
      </div>
      <div className="grid-3 form-narrow">
        {fees.length > 1 && (
          <div className="field">
            <label htmlFor="fee_term">Fee</label>
            <select id="fee_term" value={seq} onChange={(e) => setSeq(e.target.value)}>
              {fees.map((t) => (
                <option key={t.seq} value={t.seq}>#{t.seq} · {feeTermLine(t, formatMoney(t.amount), t.minimum_fee ? formatMoney(t.minimum_fee) : null)}</option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="fee_from">New fee from *</label>
          <input id="fee_from" type="date" required value={form.effective_from} onChange={set('effective_from')} />
        </div>
        {onSpend ? (
          <>
            <div className="field">
              <label htmlFor="fee_pct">Percentage of ad spend</label>
              <input id="fee_pct" type="number" min="0.01" max="100" step="0.01" placeholder={String(term.fee_percent)} value={form.fee_percent} onChange={set('fee_percent')} />
            </div>
            <div className="field">
              <label htmlFor="fee_min">Minimum fee</label>
              <input id="fee_min" type="number" min="0" step="0.01" placeholder={term.minimum_fee?.amount ?? ''} value={form.minimum_fee} onChange={set('minimum_fee')} />
            </div>
          </>
        ) : (
          <div className="field">
            <label htmlFor="fee_amount">New fee per {term.billing_period || 'month'} *</label>
            <input id="fee_amount" type="number" min="0" step="0.01" required placeholder={term.amount?.amount ?? ''} value={form.amount} onChange={set('amount')} />
          </div>
        )}
      </div>
      <div className="field form-narrow">
        <label htmlFor="fee_reason">Why</label>
        <input id="fee_reason" maxLength={500} placeholder="e.g. Upgraded to the larger plan" value={form.reason} onChange={set('reason')} />
      </div>
      <ErrorBanner error={error} />
      <div className="form-actions">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Change fee'}</button>
        <button className="btn secondary" type="button" onClick={onClose} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}

// "End retainer": the end date defaults to today plus the notice it was sold with.
function EndForm({ orgId, contract, onEnded, onClose }) {
  const { data: ending } = useQuery(['contract-ending', orgId, contract.id], (o) => contractsApi.ending(orgId, contract.id, o), {
    enabled: Boolean(orgId),
  })
  const [endDate, setEndDate] = useState(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const shownEnd = endDate ?? ending?.suggested_end_date ?? ''

  async function submit(e) {
    e.preventDefault()
    if (!window.confirm(`End this recurring contract on ${formatDate(shownEnd)}? Fees after that day won't be billed, and its projects' repeating work stops then.`)) return
    setError(null)
    setBusy(true)
    try {
      onEnded(await contractsApi.end(orgId, contract, { reason: reason.trim(), end_date: shownEnd || undefined }))
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="inline-panel" onSubmit={submit}>
      <div className="form-panel-head">
        <div>
          <h3>End recurring contract</h3>
          <p className="form-panel-sub">
            {ending?.notice_days != null
              ? `Sold with ${ending.notice_days} days’ notice (suggested end date: ${formatDate(ending.suggested_end_date)}).`
              : 'Sold without a fixed notice period — pick the final day.'}{' '}
            The final partial month is billed for its active days.
          </p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={onClose} disabled={busy}>Close</button>
      </div>
      <div className="grid-2 form-narrow">
        <div className="field">
          <label htmlFor="end_date">Last day *</label>
          <input id="end_date" type="date" required value={shownEnd} onChange={(e) => setEndDate(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="end_reason">Why *</label>
          <input
            id="end_reason"
            required
            minLength={3}
            maxLength={1000}
            placeholder="Reason for ending the recurring contract"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </div>
      <ErrorBanner error={error} />
      <div className="form-actions">
        <button className="btn danger" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Ending…' : 'End recurring contract'}</button>
        <button className="btn secondary" type="button" onClick={onClose} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}

// What ending did: invoices already sent for later days, and whether the projects' work stopped.
function Ended({ result, orgId, contract, onEnded }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function retry() {
    setError(null)
    setBusy(true)
    try {
      onEnded(await contractsApi.end(orgId, contract, { reason: contract.end_reason || 'Ended', end_date: result.end_date }))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <ErrorBanner error={error} />
      {result.delivery === 'failed' && (
        <div className="alert warn">
          The projects’ repeating work couldn’t be stopped just now.{' '}
          <button className="btn secondary small-btn" disabled={busy} aria-busy={busy} onClick={retry}>Try again</button>
        </div>
      )}
      {result.billed_after_end.length > 0 && (
        <div className="alert warn">
          Already invoiced for days after the end:{' '}
          {result.billed_after_end.map((b, i) => (
            <span key={b.line_id}>
              {i > 0 && ', '}
              {b.invoice_id ? <Link to={`/invoices/${b.invoice_id}`}>{formatDate(b.period_start)}–{formatDate(b.period_end)}</Link> : `${formatDate(b.period_start)}–${formatDate(b.period_end)}`}
            </span>
          ))}
          . Raise a credit note if the customer shouldn’t pay for those days.
        </div>
      )}
    </>
  )
}

/**
 * A running retainer's monthly fee: change it from a date, end it with notice, or skip a month
 * (on the billing schedule). Shown on the contract page to those who manage contracts.
 */
export default function RetainerChanges({ orgId, contract, canManage, onSaved }) {
  const [open, setOpen] = useState(null) // 'fee' | 'end'
  const [ended, setEnded] = useState(null)
  const ending = Boolean(contract.notice_given_on)

  const handleEnded = (result) => {
    setEnded(result)
    onSaved(result.contract)
  }

  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginTop: 0 }}>Monthly fee</h2>
      {ending ? (
        <p style={{ margin: 0 }}>
          Ends on <strong>{formatDate(contract.end_date)}</strong> (notice given {formatDate(contract.notice_given_on)}).
          {contract.end_reason && <span className="muted"> {contract.end_reason}</span>}
        </p>
      ) : (
        <p className="muted small" style={{ margin: 0 }}>
          Change the fee from a date for an upgrade or a downgrade, or end the recurring contract with its notice. To skip one month,
          use “Skip this month” on the <Link to={`/billing-schedules?contract=${contract.id}`}>billing schedule</Link>.
          It’s reviewed with the customer every year on its start date (a task for the customer’s owner).
        </p>
      )}
      {ended && <Ended result={ended} orgId={orgId} contract={contract} onEnded={handleEnded} />}
      {canManage && !open && (
        <div className="row-actions" style={{ marginTop: 10 }}>
          {changeableFees(contract).length > 0 && (
            <button className="btn secondary small-btn" onClick={() => setOpen('fee')}>Change fee</button>
          )}
          {!ending && <button className="btn danger-outline small-btn" onClick={() => setOpen('end')}>End recurring contract</button>}
        </div>
      )}
      {open === 'fee' && <FeeChangeForm orgId={orgId} contract={contract} onSaved={onSaved} onClose={() => setOpen(null)} />}
      {open === 'end' && <EndForm orgId={orgId} contract={contract} onEnded={handleEnded} onClose={() => setOpen(null)} />}
    </div>
  )
}
