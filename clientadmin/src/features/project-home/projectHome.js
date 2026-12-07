// The project page's figures (no React, tested in tests/project_home.test.mjs).
import { daysUntil } from '../../shared/utils/format.js'

const OWED = ['tax_invoice', 'debit_note']
const NOT_BILLED = ['draft', 'pending_approval', 'cancelled']

// Billed (credit notes taken off), settled and still pending, per currency. Drafts and proformas
// are not money owed, so they are left out.
export function projectMoney(invoices) {
  const totals = new Map()
  for (const inv of invoices) {
    if (NOT_BILLED.includes(inv.status) || inv.doc_type === 'proforma') continue
    const currency = inv.totals.grand_total.currency
    const sum = totals.get(currency) ?? { currency, billed: 0, settled: 0, pending: 0 }
    if (inv.doc_type === 'credit_note') sum.billed -= Number(inv.totals.grand_total.amount)
    if (OWED.includes(inv.doc_type)) {
      sum.billed += Number(inv.totals.grand_total.amount)
      sum.settled += Number(inv.amount_settled?.amount ?? 0)
      sum.pending += Number(inv.balance_due?.amount ?? 0)
    }
    totals.set(currency, sum)
  }
  return [...totals.values()]
}

const FINISHED = ['accepted', 'completed']

// Each milestone as done / current / next. "Current" is the first one not finished. Task counts come
// from the plan when the project has one.
export function milestoneSteps(milestones, planMilestones = []) {
  const counts = new Map(planMilestones.map((m) => [m.id, m]))
  let current = false
  return [...milestones]
    .sort((a, b) => String(a.planned_date ?? '9999').localeCompare(String(b.planned_date ?? '9999')))
    .map((m) => {
      const done = FINISHED.includes(m.status)
      const state = done ? 'done' : current ? 'next' : 'current'
      if (!done) current = true
      const c = counts.get(m.id)
      return { ...m, state, tasksDone: c?.tasks_done ?? null, tasksTotal: c?.tasks_total ?? null }
    })
}

// Domains, hosting and the like: what renews soonest first, with the days left.
export function renewals(services) {
  return services
    .filter((s) => s.status !== 'cancelled')
    .map((s) => ({ ...s, daysLeft: daysUntil(s.renewal_date) }))
    .sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity))
}
