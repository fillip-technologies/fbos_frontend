// A sale's journey: which step is done, current or next, and the one thing to do next, from
// revenue's journey answer and delivery's projects.
import { describe, it } from 'node:test'
import assert from 'node:assert'

import { journeyStages, nextStep } from '../src/features/journey/utils.js'

const INR = (amount) => ({ amount: String(amount), currency: 'INR' })
const ALL = { approveQuotations: true, manageContracts: true, manageProjects: true, billingSchedules: true, recordPayments: true }
const base = {
  client: { id: 'c1', name: 'Acme' },
  lead: { id: 'l1', number: 'LD-1', name: 'Asha', status: 'converted' },
  opportunity: { id: 'o1', name: 'Website', status: 'won', amount: INR(100000) },
  quotations: [{ id: 'q1', number: 'Q-1', status: 'accepted', is_main: true, amount: INR(118000) }],
  contracts: [{ id: 'k1', number: 'CT-1', status: 'active' }],
  invoices: [],
  payments: [],
  totals: { invoiced: INR(0), received: INR(0), balance_due: INR(0) },
  hidden: [],
}
const states = (stages) => Object.fromEntries(stages.map((s) => [s.key, s.state]))

describe('journeyStages', () => {
  it('marks what is done and what comes next', () => {
    const stages = journeyStages(base, [], { canSeeProjects: true })
    assert.deepStrictEqual(states(stages), {
      lead: 'done', opportunity: 'done', proposal: 'skipped', quotation: 'done', contract: 'done', project: 'todo', invoice: 'todo', paid: 'todo',
    })
    assert.strictEqual(stages.find((s) => s.key === 'contract').to, '/contracts/k1')
  })

  it('a cancelled contract leaves onboarding to do again, and a new one takes its place', () => {
    const cancelledOnly = { ...base, contracts: [{ id: 'k0', number: 'CT-0', status: 'cancelled' }] }
    const alone = journeyStages(cancelledOnly, [], { canSeeProjects: true }).find((s) => s.key === 'contract')
    assert.strictEqual(alone.state, 'todo')
    assert.strictEqual(alone.to, null)
    const redone = { ...base, contracts: [{ id: 'k2', number: 'CT-2', status: 'pending_signature' }, { id: 'k0', number: 'CT-0', status: 'cancelled' }] }
    const stage = journeyStages(redone, [], { canSeeProjects: true }).find((s) => s.key === 'contract')
    assert.strictEqual(stage.state, 'current')
    assert.strictEqual(stage.to, '/contracts/k2')
  })
  it('leaves out delivery for someone who cannot see projects', () => {
    const keys = journeyStages(base, [], { canSeeProjects: false }).map((s) => s.key)
    assert.ok(!keys.includes('project'))
  })

  it('says a stage is hidden, not missing, when the person may not read it', () => {
    const stages = journeyStages({ ...base, lead: null, invoices: [], hidden: ['lead', 'invoices'] }, [], { canSeeProjects: false })
    assert.strictEqual(states(stages).lead, 'hidden')
    assert.strictEqual(states(stages).invoice, 'hidden')
    assert.strictEqual(states(stages).paid, 'hidden')
  })

  it('a qualified enquiry hands over to its opportunity', () => {
    const open = { ...base, lead: { ...base.lead, status: 'qualified' }, opportunity: { ...base.opportunity, status: 'qualification' }, quotations: [], contracts: [] }
    const stages = journeyStages(open, [], { canSeeProjects: false })
    assert.strictEqual(states(stages).lead, 'done')
    assert.strictEqual(states(stages).opportunity, 'current')
    assert.strictEqual(states(stages).proposal, 'todo')
    assert.match(nextStep(open, stages, [], ALL).text, /Write the proposal/)
  })

  it('the proposal comes before the quotation, and its acceptance leads to it', () => {
    const open = { ...base, lead: { ...base.lead, status: 'qualified' }, opportunity: { ...base.opportunity, status: 'proposal' }, quotations: [], contracts: [] }
    const sent = { ...open, proposals: [{ id: 'p1', number: 'PRP-1', kind: 'v2', status: 'under_discussion' }] }
    let stages = journeyStages(sent, [], { canSeeProjects: false })
    assert.strictEqual(states(stages).proposal, 'current')
    assert.match(nextStep(sent, stages, [], ALL).text, /under discussion/)

    const accepted = { ...open, proposals: [{ id: 'p1', number: 'PRP-1', kind: 'v2', status: 'accepted' }] }
    stages = journeyStages(accepted, [], { canSeeProjects: false })
    assert.strictEqual(states(stages).proposal, 'done')
    assert.strictEqual(stages.find((s) => s.key === 'proposal').title, 'PRP-1 v2')
    assert.match(nextStep(accepted, stages, [], ALL).text, /Make the quotation from it/)
  })

  it('repeat business without an enquiry skips the proposal', () => {
    const repeat = { ...base, lead: null, opportunity: { ...base.opportunity, status: 'qualification' }, quotations: [], contracts: [] }
    const stages = journeyStages(repeat, [], { canSeeProjects: false })
    assert.strictEqual(states(stages).proposal, 'skipped')
    assert.match(nextStep(repeat, stages, [], ALL).text, /Prepare a quotation/)
  })

  it('an enquiry still being called is the step to work on', () => {
    const calling = { ...base, lead: { ...base.lead, status: 'contacted' }, opportunity: null, quotations: [], contracts: [] }
    const stages = journeyStages(calling, [], { canSeeProjects: false })
    assert.strictEqual(states(stages).lead, 'current')
    assert.match(nextStep(calling, stages, [], ALL).text, /qualify it/)
  })

  it('a deal without an enquiry skips that step', () => {
    assert.strictEqual(states(journeyStages({ ...base, lead: null }, [], { canSeeProjects: false })).lead, 'skipped')
  })

  it('counts money still owed, and overdue invoices, on the paid step', () => {
    const journey = {
      ...base,
      invoices: [
        { id: 'i1', status: 'paid', kind: 'tax_invoice' },
        { id: 'i2', status: 'overdue', kind: 'tax_invoice' },
        { id: 'i3', status: 'draft', kind: 'tax_invoice' },
      ],
      totals: { invoiced: INR(118000), received: INR(59000), balance_due: INR(59000) },
    }
    const stages = journeyStages(journey, [], { canSeeProjects: false })
    assert.strictEqual(states(stages).invoice, 'done')
    assert.strictEqual(states(stages).paid, 'late')
    assert.match(stages.find((s) => s.key === 'invoice').title, /^2 invoices$/)
  })
})

describe('nextStep', () => {
  const next = (journey, projects = [], can = ALL) => nextStep(journey, journeyStages(journey, projects, { canSeeProjects: true }), projects, can)

  it('an active contract with no project offers to start one, named after the sale, with its quotation', () => {
    const step = next(base)
    assert.strictEqual(step.action.to, '/projects/new?customer=c1&name=Website&contract=k1&quotation=q1')
  })

  it('an accepted quotation without a contract opens onboarding on the opportunity, not a project', () => {
    const journey = { ...base, opportunity: { ...base.opportunity, status: 'won' }, contracts: [] }
    const step = next(journey)
    assert.match(step.text, /Start onboarding/)
    assert.strictEqual(step.action.to, '/opportunities/o1?start=onboarding')
  })

  it('once delivery is running, points to billing', () => {
    const step = next(base, [{ id: 'p1', name: 'Build', status: 'active' }])
    assert.strictEqual(step.action.to, '/billing-schedules?contract=k1')
  })

  it('money owed offers to record the payment against the open invoice', () => {
    const journey = {
      ...base,
      invoices: [{ id: 'i2', status: 'issued', kind: 'tax_invoice' }],
      totals: { invoiced: INR(1000), received: INR(0), balance_due: INR(1000) },
    }
    const step = next(journey, [{ id: 'p1', status: 'active' }])
    assert.strictEqual(step.action.to, '/payments/new?customer=c1&invoice=i2')
  })

  it('without the permission, says what is next but offers no button', () => {
    const step = next(base, [], { ...ALL, manageProjects: false, billingSchedules: false })
    assert.ok(step.text)
    assert.strictEqual(step.action, null)
  })

  it('a quotation waiting for approval says so to the approver', () => {
    const journey = {
      ...base,
      opportunity: { ...base.opportunity, status: 'proposal' },
      quotations: [{ id: 'q2', number: 'Q-2', status: 'pending_approval', is_main: true }],
      contracts: [],
    }
    const step = next(journey)
    assert.match(step.text, /waiting for your approval/)
    assert.strictEqual(step.action.to, '/quotations/q2')
  })

  it('a lost deal has nothing to do', () => {
    const journey = { ...base, opportunity: { ...base.opportunity, status: 'lost' }, contracts: [] }
    assert.strictEqual(next(journey).tone, 'lost')
  })

  it('paid in full is the end', () => {
    const journey = {
      ...base,
      invoices: [{ id: 'i1', status: 'paid', kind: 'tax_invoice' }],
      totals: { invoiced: INR(1000), received: INR(1000), balance_due: INR(0) },
    }
    assert.strictEqual(next(journey, [{ id: 'p1', status: 'completed' }]).tone, 'done')
  })
})

describe('a drafted invoice', async () => {
  const { nextStep, journeyStages } = await import('../src/features/journey/utils.js')
  it('is the next step, not "nothing is billed yet"', () => {
    if (!nextStep || !journeyStages) return
    const journey = {
      client: { id: 'c1', name: 'Acme' }, lead: null, opportunity: { id: 'o1', status: 'won' }, proposals: [],
      quotations: [{ id: 'q1', status: 'accepted', is_main: true }], contracts: [{ id: 'k1', status: 'active' }],
      invoices: [{ id: 'i1', status: 'draft', kind: 'tax_invoice' }], payments: [], totals: null, hidden: [],
    }
    const can = { manageProjects: false, billingSchedules: true, recordPayments: true, manageContracts: true }
    const stages = journeyStages(journey, [{ id: 'p1', name: 'X' }], can)
    const step = nextStep(journey, stages, [{ id: 'p1' }], can)
    assert.ok(step && /drafted/.test(step.text), JSON.stringify(step))
    assert.strictEqual(step.action.to, '/invoices/i1')
  })
})

describe('the one "Start the project" link', async () => {
  const { journeyStages, saleProjectPath, startProjectPath } = await import('../src/features/journey/utils.js')

  it('names the path the way the sales team does: lead, quotation, project', () => {
    const labels = Object.fromEntries(journeyStages(base, [], { canSeeProjects: true }).map((s) => [s.key, s.label]))
    assert.strictEqual(labels.lead, 'Lead')
    assert.strictEqual(labels.quotation, 'Quotation')
    assert.strictEqual(labels.contract, 'Onboarding')
    assert.strictEqual(labels.project, 'Project')
  })

  it('carries the sale: its customer, name, contract, accepted quotation and proposal', () => {
    const journey = { ...base, proposals: [{ id: 'p0', status: 'superseded' }, { id: 'p1', status: 'accepted' }] }
    assert.strictEqual(
      saleProjectPath(journey, { id: 'k1' }),
      '/projects/new?customer=c1&name=Website&contract=k1&quotation=q1&proposal=p1',
    )
  })

  it('works from the contract alone while the journey loads', () => {
    const contract = { id: 'k1', client: { id: 'c1', name: 'Acme Ltd' }, accepted_quotation_id: 'q9' }
    const to = saleProjectPath(null, contract)
    const params = new URLSearchParams(to.split('?')[1])
    assert.strictEqual(params.get('customer'), 'c1')
    assert.strictEqual(params.get('name'), 'Acme Ltd')
    assert.strictEqual(params.get('contract'), 'k1')
    assert.strictEqual(params.get('quotation'), 'q9')
    assert.strictEqual(params.get('proposal'), null)
  })

  it('leaves out what it does not know', () => {
    assert.strictEqual(startProjectPath({ clientId: 'c1', contractId: 'k1' }), '/projects/new?customer=c1&contract=k1')
  })
})
