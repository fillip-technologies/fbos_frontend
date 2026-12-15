import { formatMoney } from '@/features/customers/utils.js'
import { ONE_TIME_TRIGGERS } from '@/features/sales/utils.js'

export const newTerm = (seq, percent = '') => ({ seq, trigger_type: 'advance', milestone_code: '', percent, due_offset_days: '15' })

// What a share of the contract comes to: the contract is worth the accepted quotation's grand total.
export function shareOf(total, percent) {
  const amount = Number(total?.amount)
  const pct = Number(percent)
  if (!total || !Number.isFinite(amount) || !Number.isFinite(pct) || String(percent).trim() === '') return null
  return { amount: Math.round(amount * pct) / 100, currency: total.currency }
}

// Percent allocated over the one-time payments and how far it is from 100.
export function termsTotal(terms) {
  const total = terms.reduce((sum, t) => sum + Number(t.percent || 0), 0)
  return { total, remaining: Math.round((100 - total) * 100) / 100 }
}

// The one-time payments of a contract (onboarding, and correcting a contract): when each share is
// billed, as percentages that total 100. `value` (one-time contracts only) shows each amount.
export default function PaymentTermsEditor({ terms, setTerms, value }) {
  const setTerm = (index, k, v) => setTerms(terms.map((t, i) => (i === index ? { ...t, [k]: v } : t)))
  const { total, remaining } = termsTotal(terms)
  const totalWrong = Math.abs(remaining) > 0.01
  return (
    <>
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Milestone</th>
              <th style={{ width: 100 }}>%</th>
              {value && <th style={{ width: 140, textAlign: 'right' }}>Amount</th>}
              <th style={{ width: 120 }}>Due after (days)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {terms.map((t, index) => (
              <tr key={index} style={{ cursor: 'default' }}>
                <td>
                  <select aria-label="Trigger" value={t.trigger_type} onChange={(e) => setTerm(index, 'trigger_type', e.target.value)}>
                    {Object.entries(ONE_TIME_TRIGGERS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </td>
                <td>
                  {t.trigger_type === 'milestone' ? (
                    <input
                      aria-label="Milestone"
                      placeholder="e.g. UAT signed off"
                      value={t.milestone_code}
                      onChange={(e) => setTerm(index, 'milestone_code', e.target.value)}
                    />
                  ) : (
                    <span className="muted small">Not needed (fixed trigger)</span>
                  )}
                </td>
                <td>
                  <input
                    aria-label="Percent"
                    type="number"
                    required
                    min="0"
                    max="100"
                    step="any"
                    value={t.percent}
                    onChange={(e) => setTerm(index, 'percent', e.target.value)}
                  />
                </td>
                {value && (
                  <td className="mono small" style={{ textAlign: 'right' }}>
                    {shareOf(value, t.percent) ? formatMoney(shareOf(value, t.percent)) : '—'}
                  </td>
                )}
                <td>
                  <input
                    aria-label="Due after days"
                    type="number"
                    min="0"
                    value={t.due_offset_days}
                    onChange={(e) => setTerm(index, 'due_offset_days', e.target.value)}
                  />
                </td>
                <td>
                  {terms.length > 1 && (
                    <button
                      type="button"
                      className="btn secondary small-btn line-editor-remove"
                      aria-label="Remove term"
                      title="Remove payment"
                      onClick={() => setTerms(terms.filter((_, i) => i !== index))}
                    >
                      ✕
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="line-editor-foot">
          <button type="button" className="btn secondary small-btn" onClick={() => setTerms([...terms, newTerm(terms.length + 1)])}>
            + Add payment
          </button>
          <span className={totalWrong ? 'field-error' : 'muted small'}>
            {Math.abs(remaining) <= 0.01
              ? '100% allocated'
              : remaining > 0
                ? `${total}% allocated — ${remaining}% remaining`
                : `${total}% allocated — ${Math.abs(remaining)}% over 100%`}
            {value && shareOf(value, total) ? ` (${formatMoney(shareOf(value, total))})` : ''}
          </span>
        </div>
        {/* The project moves it only when the company has the billing-milestones switch on: say both ways. */}
        {terms.some((t) => ['milestone', 'on_completion'].includes(t.trigger_type)) && (
          <p className="muted small" style={{ margin: '8px 0 0' }}>
            A milestone or on-completion payment becomes ready to bill when the project reaches it: by itself when
            “Make a payment ready to bill when its milestone is reached” is on (Task types), matched by the milestone’s
            code, else when someone marks it reached on the contract’s billing schedule.
          </p>
        )}
    </>
  )
}
