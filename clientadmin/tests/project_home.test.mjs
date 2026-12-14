import { describe, it } from 'node:test'
import assert from 'node:assert'

import { milestoneSteps, projectMoney, renewals } from '../src/features/project-home/projectHome.js'

const inv = (doc_type, status, total, settled = 0, due = 0) => ({
  doc_type, status,
  totals: { grand_total: { amount: String(total), currency: 'INR' } },
  amount_settled: { amount: String(settled) },
  balance_due: { amount: String(due) },
})

describe('project page figures', () => {
  it('money: drafts and proformas are left out, credit notes reduce what was billed', () => {
    const money = projectMoney([
      inv('tax_invoice', 'partially_paid', 1000, 400, 600),
      inv('tax_invoice', 'draft', 5000, 0, 5000),
      inv('proforma', 'issued', 700, 0, 700),
      inv('credit_note', 'issued', 100),
    ])
    assert.deepEqual(money, [{ currency: 'INR', billed: 900, settled: 400, pending: 600 }])
    assert.deepEqual(projectMoney([]), [])
  })

  it('milestones: by date, the first unfinished one is current', () => {
    const steps = milestoneSteps(
      [
        { id: 'c', status: 'pending', planned_date: '2027-03-01' },
        { id: 'a', status: 'accepted', planned_date: '2027-01-01' },
        { id: 'b', status: 'pending', planned_date: '2027-02-01' },
        { id: 's', status: 'pending', planned_date: null, ongoing: true },
      ],
      [{ id: 'b', tasks_done: 2, tasks_total: 5 }],
    )
    assert.deepEqual(steps.map((s) => [s.id, s.state]), [['a', 'done'], ['b', 'current'], ['c', 'next'], ['s', 'next']])
    assert.equal(steps[1].tasksTotal, 5)
  })

  it('renewals: soonest first, cancelled left out', () => {
    const inDays = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA')
    const list = renewals(
      [
        { id: 1, status: 'active', renewal_date: inDays(34) },
        { id: 2, status: 'active', renewal_date: null },
        { id: 3, status: 'cancelled', renewal_date: inDays(1) },
        { id: 4, status: 'active', renewal_date: inDays(3) },
      ],
    )
    assert.deepEqual(list.map((s) => [s.id, s.daysLeft]), [[4, 3], [1, 34], [2, null]])
  })
})
