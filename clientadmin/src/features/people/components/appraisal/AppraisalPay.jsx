import { useState } from 'react'
import { Link } from 'react-router-dom'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { awardAppraisalBonus, proposeAppraisalRaise } from '../../api.js'
import { bonusBody, PAY_STATUS_LABEL, payState, raiseBody } from '../../appraisals.js'

const RAISE_MODES = [
  ['pct', 'A percentage'],
  ['flat', 'An amount a year'],
  ['ctc', 'A new yearly salary (CTC)'],
]

// What a finished appraisal leads to: a raise (a salary revision others approve, as any) and a performance
// bonus (someone else approves it). Each can be asked once; a rejected or withdrawn one can be asked again.
export default function AppraisalPay({ appraisal, onSaved }) {
  const { canRaise, canBonus } = payState(appraisal)
  const [raise, setRaise] = useState({ mode: 'pct', amount: '', effective_date: '', notes: '' })
  const [bonus, setBonus] = useState({ amount: '', payout_month: '', reason: '' })
  const [problem, setProblem] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null)

  const send = async (kind) => {
    const { body, problem: found } = kind === 'raise' ? raiseBody(raise) : bonusBody(bonus)
    setProblem(found ? { kind, text: found } : null)
    if (found) return
    setBusy(kind)
    setError(null)
    try {
      onSaved(kind === 'raise' ? await proposeAppraisalRaise(appraisal.id, body) : await awardAppraisalBonus(appraisal.id, body))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="panel">
      <div className="ap-part-head"><h2>Pay</h2></div>
      <p className="muted small" style={{ marginTop: 0 }}>
        The default reason names this appraisal and its rating. Both go for approval the usual way.
      </p>
      <ErrorBanner error={error} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
        <div>
          <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>Raise</h3>
          {appraisal.salary_change_id && (
            <p className="small" style={{ margin: '0 0 8px' }}>
              <StatusBadge status={appraisal.salary_change_status} label={PAY_STATUS_LABEL[appraisal.salary_change_status] || appraisal.salary_change_status} />{' '}
              <Link to="/people/role-changes">See salary and role changes</Link>
            </p>
          )}
          {canRaise && (
            <>
              <div className="field">
                <label htmlFor="raise-mode">Given as</label>
                <select id="raise-mode" value={raise.mode} onChange={(e) => setRaise((r) => ({ ...r, mode: e.target.value }))}>
                  {RAISE_MODES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label htmlFor="raise-amount">{raise.mode === 'pct' ? 'Raise (%)' : 'Amount'}</label>
                  <input id="raise-amount" type="number" min="0" step="0.01" value={raise.amount} onChange={(e) => setRaise((r) => ({ ...r, amount: e.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="raise-from">From</label>
                  <input id="raise-from" type="date" value={raise.effective_date} onChange={(e) => setRaise((r) => ({ ...r, effective_date: e.target.value }))} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="raise-notes">Reason (optional)</label>
                <input id="raise-notes" value={raise.notes} maxLength={4000} onChange={(e) => setRaise((r) => ({ ...r, notes: e.target.value }))} />
              </div>
              {problem?.kind === 'raise' && <div className="field-error" role="alert">{problem.text}</div>}
              <button className="btn" onClick={() => send('raise')} disabled={busy === 'raise'} aria-busy={busy === 'raise'}>Ask for this raise</button>
            </>
          )}
        </div>
        <div>
          <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>Performance bonus</h3>
          {appraisal.bonus_id && (
            <p className="small" style={{ margin: '0 0 8px' }}>
              <StatusBadge status={appraisal.bonus_status} label={PAY_STATUS_LABEL[appraisal.bonus_status] || appraisal.bonus_status} />{' '}
              <Link to="/people/payroll">See bonuses</Link>
            </p>
          )}
          {canBonus && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="field">
                  <label htmlFor="bonus-amount">Amount</label>
                  <input id="bonus-amount" type="number" min="0" step="0.01" value={bonus.amount} onChange={(e) => setBonus((b) => ({ ...b, amount: e.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="bonus-month">Paid in</label>
                  <input id="bonus-month" type="month" value={bonus.payout_month} onChange={(e) => setBonus((b) => ({ ...b, payout_month: e.target.value }))} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="bonus-reason">Reason (optional)</label>
                <input id="bonus-reason" value={bonus.reason} maxLength={4000} onChange={(e) => setBonus((b) => ({ ...b, reason: e.target.value }))} />
              </div>
              {problem?.kind === 'bonus' && <div className="field-error" role="alert">{problem.text}</div>}
              <button className="btn" onClick={() => send('bonus')} disabled={busy === 'bonus'} aria-busy={busy === 'bonus'}>Award this bonus</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
