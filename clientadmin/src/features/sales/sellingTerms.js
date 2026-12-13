// An ongoing (recurring) offering's selling terms, as quotation lines copy them, in words; and a
// quotation's one-time and per-period money (retainer plan 6b, Q-R20). No imports: tested in
// tests/selling_terms.test.mjs.

export const PERIOD_LABELS = { month: 'month', quarter: 'quarter', year: 'year' }
export const BILL_TIMING_LABELS = { advance: 'In advance (start of the period)', arrears: 'After the period' }
export const FEE_TYPE_LABELS = { fixed: 'Fixed fee', percent_of_spend: 'Percentage of ad spend', spend_rebill: 'Ad spend billed on' }

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// "per month · minimum 6 months · 30 days' notice"; '' for a one-time line.
export function termsLine(terms) {
  if (!terms) return ''
  const period = PERIOD_LABELS[terms.billing_period] || 'month'
  const parts = [`per ${period}`]
  if (terms.minimum_term_periods) parts.push(`minimum ${plural(terms.minimum_term_periods, period)}`)
  if (terms.notice_days) parts.push(`${terms.notice_days} days’ notice`)
  if (terms.fee_type === 'percent_of_spend' && terms.fee_percent != null) parts.push(`${terms.fee_percent}% of ad spend`)
  else if (terms.fee_type === 'spend_rebill') parts.push('ad spend billed as spent')
  return parts.join(' · ')
}

// "Includes each month: 12 Instagram posts, Monthly report"; '' when nothing is listed.
export function inclusionsLine(terms) {
  const items = terms?.inclusions || []
  if (!items.length) return ''
  const period = PERIOD_LABELS[terms.billing_period] || 'month'
  return `Includes each ${period}: ${items.map((i) => (i.quantity ? `${i.quantity} ${i.label}` : i.label)).join(', ')}`
}

// The quotation's money before tax, kept apart: [{ key, label, money }]. Empty when every line is
// one-time (the usual total says it all).
export function splitTotals(totals) {
  const recurring = totals?.recurring_totals || []
  if (!recurring.length) return []
  const rows = []
  if (totals.one_time_total && Number(totals.one_time_total.amount)) rows.push({ key: 'once', label: 'One-time', money: totals.one_time_total })
  for (const r of recurring) rows.push({ key: r.billing_period, label: `Every ${PERIOD_LABELS[r.billing_period] || r.billing_period}`, money: r.amount })
  if (totals.deal_value) rows.push({ key: 'deal', label: 'Deal value (over the minimum term)', money: totals.deal_value })
  return rows
}
