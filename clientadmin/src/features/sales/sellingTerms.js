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

// --- The offering form ------------------------------------------------------------------------

// The repeating tasks of a template version's plan: what an inclusion can be counted by.
export function repeatingTasksOf(structure) {
  const found = []
  for (const m of structure?.milestones || []) {
    for (const s of m.stages || []) {
      for (const t of s.tasks || []) if (t.repeat && t.key) found.push({ key: t.key, label: `${t.title} · ${m.name}` })
    }
  }
  return found
}

// The published version of a template's versions (newest first), or null.
export const publishedVersion = (versions) => (versions || []).find((v) => v.status === 'published') || null

// An offering's selling terms as the form holds them (strings for inputs).
export function termsForm(offering = {}) {
  return {
    billing_period: offering.billing_period || 'month',
    bill_timing: offering.bill_timing || 'advance',
    prorate_first_period: offering.prorate_first_period ?? true,
    minimum_term_periods: offering.minimum_term_periods ? String(offering.minimum_term_periods) : '',
    notice_days: offering.notice_days != null ? String(offering.notice_days) : '',
    fee_type: offering.fee_type || 'fixed',
    fee_percent: offering.fee_percent != null ? String(offering.fee_percent) : '',
    minimum_fee: offering.minimum_fee ? String(Number(offering.minimum_fee.amount)) : '',
    inclusions: (offering.inclusions || []).map((i) => ({ label: i.label, quantity: i.quantity ? String(i.quantity) : '', task_key: i.task_key || '' })),
  }
}

const whole = (value) => (value === '' || value == null ? null : Number.parseInt(value, 10))

// What the API takes for those terms. One-time offerings send none (and clear them on edit).
export function termsBody(form, recurring, currency = 'INR') {
  if (!recurring) {
    return { billing_period: null, bill_timing: null, prorate_first_period: null, minimum_term_periods: null, notice_days: null, inclusions: null, fee_type: 'fixed', fee_percent: null, minimum_fee: null }
  }
  const percent = form.fee_type === 'percent_of_spend'
  return {
    billing_period: form.billing_period,
    bill_timing: form.bill_timing,
    prorate_first_period: Boolean(form.prorate_first_period),
    minimum_term_periods: whole(form.minimum_term_periods),
    notice_days: whole(form.notice_days),
    fee_type: form.fee_type,
    fee_percent: percent && form.fee_percent !== '' ? Number(form.fee_percent) : null,
    minimum_fee: percent && form.minimum_fee !== '' ? { amount: Number(form.minimum_fee), currency } : null,
    inclusions: form.inclusions
      .filter((i) => i.label.trim())
      .map((i) => ({ label: i.label.trim(), ...(i.quantity ? { quantity: whole(i.quantity) } : {}), ...(i.task_key ? { task_key: i.task_key } : {}) })),
  }
}

// What stops the terms being saved, in words.
export function termsProblems(form, recurring) {
  if (!recurring) return []
  const found = []
  if (form.minimum_term_periods !== '' && !(whole(form.minimum_term_periods) >= 1)) found.push('The minimum term is a whole number of periods, 1 or more.')
  if (form.notice_days !== '' && !(whole(form.notice_days) >= 0)) found.push('Notice is a whole number of days.')
  if (form.fee_type === 'percent_of_spend' && !(Number(form.fee_percent) > 0 && Number(form.fee_percent) <= 100)) found.push('Say what percentage of the ad spend is charged (above 0, up to 100).')
  const keys = form.inclusions.map((i) => i.task_key).filter(Boolean)
  if (new Set(keys).size !== keys.length) found.push('Two inclusions are counted by the same repeating task.')
  if (form.inclusions.some((i) => !i.label.trim() && (i.quantity || i.task_key))) found.push('Every inclusion needs a name.')
  return found
}

// A contract's ongoing fee term in words: "₹40,000 every month, billed in advance, a part month for its days".
// A fee on ad spend: "15% of the month's ad spend, at least ₹15,000, billed after the month" or
// "The ad spend we pay each month, billed after the month". `minimum` is the formatted minimum fee.
export function feeTermLine(term, money, minimum = null) {
  const period = PERIOD_LABELS[term.billing_period] || 'month'
  const timing = term.bill_timing === 'arrears' ? 'billed after the ' + period : 'billed in advance'
  if (term.fee_type === 'spend_rebill') return `The ad spend we pay each ${period}, billed after the ${period}`
  if (term.fee_type === 'percent_of_spend') {
    const least = minimum ? `, at least ${minimum}${term.prorate === false ? '' : ` (a part ${period} for its days)`}` : ''
    return `${term.fee_percent}% of the ${period}’s ad spend${least}, billed after the ${period}`
  }
  return `${money} every ${period}, ${timing}${term.prorate === false ? '' : `, a part ${period} for its days`}`
}

// The quotation lines that become ongoing fees on a contract.
export const recurringLines = (quotation) => (quotation?.items || []).filter((item) => item.terms)
export const oneTimeLines = (quotation) => (quotation?.items || []).filter((item) => !item.terms)
