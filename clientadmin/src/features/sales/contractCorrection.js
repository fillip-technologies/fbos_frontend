// Correcting a contract before it is billed (B3) and its customer's PO (B4): the form's values
// from a contract, and the body of PATCH /contracts/{id} with only what changed. Pure functions,
// tested in tests/contract_correction.test.mjs.

// Statuses a contract may be corrected or cancelled in.
export const CORRECTABLE_CONTRACT = ['pending_signature', 'active']

// AMC contracts are changed on their AMC screen so dates/fee stay in sync with the AMC record.
export const canCorrectContract = (contract) =>
  Boolean(contract) &&
  CORRECTABLE_CONTRACT.includes(contract.status) &&
  !contract.amc_of &&
  contract.contract_type !== 'amc'

// A contract with an ongoing fee keeps its payments here (fees change with "Change fee"), since
// they can't be sent back as they are (a changed fee carries its own dates).
export const termsEditable = (contract) => !(contract.payment_terms || []).some((t) => t.trigger_type === 'recurring')

const text = (v) => (v == null ? '' : String(v))

// One payment as the editor holds it.
const termForm = (t) => ({
  seq: t.seq,
  trigger_type: t.trigger_type,
  milestone_code: text(t.milestone_code),
  percent: t.percent == null ? '' : String(t.percent),
  due_offset_days: String(t.due_offset_days ?? 15),
})

export function correctionForm(contract) {
  return {
    start_date: text(contract.start_date),
    end_date: text(contract.end_date),
    sla_tier: '',
    customer_po_number: text(contract.customer_po_number),
    customer_po_date: text(contract.customer_po_date),
    terms: (contract.payment_terms || []).filter((t) => t.trigger_type !== 'recurring').map(termForm),
  }
}

// The payments as the API takes them: numbered in order, a code only on a milestone.
export function termsBody(terms) {
  return terms.map((t, i) => {
    const term = {
      seq: i + 1,
      trigger_type: t.trigger_type,
      percent: Number(t.percent),
      due_offset_days: Number(t.due_offset_days || 0),
    }
    const code = text(t.milestone_code).trim()
    if (t.trigger_type === 'milestone' && code) term.milestone_code = code
    return term
  })
}

const sameTerms = (a, b) => JSON.stringify(termsBody(a)) === JSON.stringify(termsBody(b))

/**
 * What to send: only the fields that differ from the contract. Empty end date = open-ended (null);
 * an empty SLA tier keeps the current one (the contract doesn't show it); an emptied PO field
 * clears it (null). Returns {} when nothing changed.
 */
export function correctionBody(contract, form) {
  const base = correctionForm(contract)
  const body = {}
  if (form.start_date && form.start_date !== base.start_date) body.start_date = form.start_date
  if (form.end_date !== base.end_date) body.end_date = form.end_date || null
  if (form.sla_tier.trim()) body.sla_tier = form.sla_tier.trim()
  if (termsEditable(contract) && !sameTerms(form.terms, base.terms)) body.payment_terms = termsBody(form.terms)
  const po = form.customer_po_number.trim()
  if (po !== base.customer_po_number) body.customer_po_number = po || null
  if (form.customer_po_date !== base.customer_po_date) body.customer_po_date = form.customer_po_date || null
  return body
}

// Whether a correction moves money (dates, payments, SLA tier): then nothing may be billed yet. The
// customer's PO alone may change at any time.
export const movesBilling = (body) => ['start_date', 'end_date', 'payment_terms', 'sla_tier'].some((k) => k in body)
