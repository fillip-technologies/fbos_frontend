import { describe, it } from 'node:test'
import assert from 'node:assert'

import { readCsv } from '../src/shared/utils/csvImport.js'
import { KIND_ORDER, guessColumns, mappingProblems, unknownTargets } from '../src/shared/utils/oneFile/columns.js'
import { buildPlan } from '../src/shared/utils/oneFile/split.js'
import { TEMPLATE_COLUMNS, TEMPLATE_EXAMPLES, allHelp, templateCsv, typeHelp } from '../src/shared/utils/oneFile/template.js'
import { formats, serviceFormats } from './fixtures/one_file_formats.mjs'

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
function gstinChecksumOk(g) {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false
  let sum = 0
  for (let i = 0; i < 14; i += 1) {
    const v = CHARS.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2)
    sum += Math.floor(v / 36) + (v % 36)
  }
  return CHARS[(36 - (sum % 36)) % 36] === g[14]
}

const read = () => readCsv(templateCsv())
const planOfTemplate = () => {
  const { headers, rows } = read()
  const mapping = guessColumns(headers)
  return { headers, rows, mapping, plan: buildPlan({ headers, rows, mapping }) }
}

describe('one file: the template', () => {
  it('has one example of each type, in an order that links up, with every column named in the first row', () => {
    const { headers, rows } = read()
    assert.deepStrictEqual(headers, TEMPLATE_COLUMNS)
    assert.strictEqual(rows.length, 5)
    assert.deepStrictEqual(TEMPLATE_EXAMPLES.map((r) => r.type).sort(), ['cost', 'customer', 'payment', 'project', 'team'])
  })

  it('reads back with no problem at all: every column matched, every type known, nothing left out, nothing unused', () => {
    const { headers, mapping, plan } = planOfTemplate()
    assert.deepStrictEqual(plan.problems, [])
    assert.deepStrictEqual(plan.leftOut, [])
    assert.deepStrictEqual(plan.counts, { customers: 1, projects: 1, payments: 1, team: 1, costs: 1 })
    assert.deepStrictEqual(mappingProblems(mapping, headers, plan.presentKinds, formats()), [])
  })

  it('is consistent with itself: the codes link up', () => {
    const { plan } = planOfTemplate()
    const customer = plan.kinds.customers[0].values
    const project = plan.kinds.projects[0].values
    assert.strictEqual(project.customer_code, customer.code)
    for (const kind of ['payments', 'costs', 'team']) assert.strictEqual(plan.kinds[kind][0].values.project_code, project.code)
    assert.notStrictEqual(plan.kinds.payments[0].values.reference, plan.kinds.costs[0].values.reference)
  })

  it('every value that is sent is for a key the owning services list, and every needed key is given', () => {
    const { plan } = planOfTemplate()
    for (const source of [formats(), serviceFormats()].filter(Boolean)) {
      assert.deepStrictEqual(unknownTargets(source), [])
      for (const kind of KIND_ORDER) {
        const keys = source[kind].columns.map((c) => c.key)
        const sent = plan.kinds[kind][0].values
        for (const key of Object.keys(sent)) assert.ok(keys.includes(key), `${kind}: ${key}`)
        for (const col of source[kind].columns.filter((c) => c.required === 'yes')) assert.ok(sent[col.key], `${kind} needs ${col.key}`)
      }
    }
  })

  it('passes the format rules it can be held to here: dates in the past, in a format the services accept, amounts as numbers, a share of time from 1 to 100, a GSTIN that adds up', () => {
    const { plan } = planOfTemplate()
    const today = new Date().toISOString().slice(0, 10)
    const dateKeys = { payments: ['date'], costs: ['date'], team: ['from', 'to'] }
    for (const [kind, keys] of Object.entries(dateKeys)) {
      for (const key of keys) {
        const value = plan.kinds[kind][0].values[key]
        assert.match(value, /^\d{4}-\d{2}-\d{2}$/)
        assert.ok(value < today, `${kind}.${key} is not in the past`)
      }
    }
    const team = plan.kinds.team[0].values
    assert.ok(team.from <= team.to)
    assert.ok(Number(team.share_pct) > 0 && Number(team.share_pct) <= 100)
    for (const value of [plan.kinds.projects[0].values.agreed_price, plan.kinds.projects[0].values.agreed_gst_pct, plan.kinds.payments[0].values.amount_received, plan.kinds.payments[0].values.tds, plan.kinds.costs[0].values.amount, plan.kinds.costs[0].values.gst]) {
      assert.match(value, /^\d+(\.\d{1,2})?$/)
    }
    assert.ok(Number(plan.kinds.projects[0].values.agreed_gst_pct) <= 100)
    assert.ok(gstinChecksumOk(plan.kinds.customers[0].values.gstin))
  })

  it('the cost’s GST is the agreed rate on its amount, and the payment is what reached the bank (the project’s price is not it)', () => {
    const { plan } = planOfTemplate()
    const cost = plan.kinds.costs[0].values
    assert.strictEqual(Number(cost.gst), Number(cost.amount) * 0.18)
    const payment = plan.kinds.payments[0].values
    assert.ok(Number(payment.amount_received) + Number(payment.tds) <= Number(plan.kinds.projects[0].values.agreed_price) * 1.18)
  })

  it('opens safely in a spreadsheet: no cell starts like a formula', () => {
    for (const row of read().rows) for (const cell of row.cells) assert.doesNotMatch(cell, /^[=+\-@]/)
  })
})

describe('one file: the explanation of each type', () => {
  it('lists each type’s columns, and says what is needed from the services’ own rules', () => {
    const payments = typeHelp('payments', formats())
    const needed = payments.columns.filter((c) => c.needed).map((c) => c.key)
    assert.deepStrictEqual(needed.sort(), ['amount', 'date', 'project_code', 'reference'])
    assert.strictEqual(payments.columns.find((c) => c.key === 'tds').needed, false)
    assert.deepStrictEqual(typeHelp('customers', formats()).columns.filter((c) => c.needed).map((c) => c.key), ['customer_name'])
  })

  it('says what is needed only when the rules are known', () => {
    assert.ok(typeHelp('team', null).columns.every((c) => c.needed === null))
  })

  it('explains the amount in the words of each type', () => {
    const about = (kind) => typeHelp(kind, formats()).columns.find((c) => c.key === 'amount').about
    assert.match(about('payments'), /reached the bank/)
    assert.match(about('costs'), /before GST/)
    assert.match(about('team'), /salaries/)
  })

  it('has all five types and shows the dates the service accepts on date columns only', () => {
    const help = allHelp(formats())
    assert.deepStrictEqual(help.map((h) => h.kind), KIND_ORDER)
    const team = help.find((h) => h.kind === 'team')
    assert.deepStrictEqual(team.columns.find((c) => c.key === 'from').dates, ['YYYY-MM-DD', 'DD/MM/YYYY'])
    assert.strictEqual(team.columns.find((c) => c.key === 'share_pct').dates, null)
  })
})
