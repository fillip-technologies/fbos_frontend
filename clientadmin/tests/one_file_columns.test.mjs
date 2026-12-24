import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  COLUMNS,
  KIND_ORDER,
  LEFT_OUT,
  columnsOf,
  guessColumns,
  mappingProblems,
  parseType,
  targetOf,
  unknownTargetProblems,
  unknownTargets,
} from '../src/shared/utils/oneFile/columns.js'
import { WRITTEN, formats, serviceFormats } from './fixtures/one_file_formats.mjs'

describe('one file: the type column', () => {
  it('accepts capitals, spaces and plurals', () => {
    const cases = {
      customer: 'customers', Customers: 'customers', ' CUSTOMER ': 'customers', project: 'projects', Projects: 'projects',
      payment: 'payments', PAYMENTS: 'payments', team: 'team', 'Team cost': 'team', 'team costs': 'team', team_cost: 'team',
      cost: 'costs', Costs: 'costs', 'other cost': 'costs', 'Other Costs': 'costs', 'other-cost': 'costs',
    }
    for (const [typed, kind] of Object.entries(cases)) assert.strictEqual(parseType(typed), kind, typed)
  })

  it('refuses anything else, including blank and names of other things', () => {
    for (const typed of ['', '  ', 'invoice', 'client', 'milestone', 'customer project', 'constructor', '__proto__', null, undefined]) {
      assert.strictEqual(parseType(typed), null, String(typed))
    }
  })
})

describe('one file: the column table', () => {
  it('maps the shared columns to each kind’s own key', () => {
    assert.strictEqual(targetOf('customer_code', 'customers'), 'code')
    assert.strictEqual(targetOf('customer_code', 'projects'), 'customer_code')
    assert.strictEqual(targetOf('project_code', 'projects'), 'code')
    assert.strictEqual(targetOf('project_code', 'payments'), 'project_code')
    assert.strictEqual(targetOf('gst_pct', 'projects'), 'agreed_gst_pct')
    assert.strictEqual(targetOf('amount', 'payments'), 'amount_received')
    assert.strictEqual(targetOf('amount', 'costs'), 'amount')
    assert.strictEqual(targetOf('amount', 'team'), 'amount')
    assert.strictEqual(targetOf('tds', 'costs'), null)
    assert.strictEqual(targetOf('gst', 'payments'), null)
  })

  it('uses only keys that the owning services list in their own columns', () => {
    for (const source of [formats(), serviceFormats()].filter(Boolean)) {
      assert.deepStrictEqual(unknownTargets(source), [])
    }
  })

  it('the written copy of the services’ columns still matches the services when their code is beside this repo', (t) => {
    const real = serviceFormats()
    if (!real) return t.skip('fbos_services is not beside this repo')
    for (const kind of KIND_ORDER) {
      const a = real[kind].columns.map((c) => `${c.key}:${c.required}`).sort()
      const b = WRITTEN[kind].columns.map((c) => `${c.key}:${c.required}`).sort()
      assert.deepStrictEqual(a, b, kind)
    }
  })

  it('names a target the service does not list, so the file is not sent', () => {
    const broken = formats()
    broken.payments.columns = broken.payments.columns.filter((c) => c.key !== 'amount_received')
    assert.deepStrictEqual(unknownTargets(broken).map((t) => `${t.kind}:${t.target}`), ['payments:amount_received'])
    assert.match(unknownTargetProblems(broken)[0], /“Amount”.*payments/)
  })

  it('every kind has columns and no key is used twice', () => {
    for (const kind of KIND_ORDER) assert.ok(columnsOf(kind).length > 0, kind)
    assert.strictEqual(new Set(COLUMNS.map((c) => c.key)).size, COLUMNS.length)
    for (const kind of KIND_ORDER) {
      const targets = columnsOf(kind).map((c) => c.kinds[kind])
      assert.strictEqual(new Set(targets).size, targets.length, `${kind} fills one key twice`)
    }
  })
})

describe('one file: matching the file’s columns', () => {
  it('matches by name or label, with capitals and spaces ignored, and leaves the rest out', () => {
    const headers = ['Type', 'Customer Code', 'customer name', 'GSTIN', 'Notes', ' Project-Code ', 'Amount']
    assert.deepStrictEqual(guessColumns(headers), {
      0: 'type', 1: 'customer_code', 2: 'customer_name', 3: 'gstin', 4: LEFT_OUT, 5: 'project_code', 6: 'amount',
    })
  })

  it('matches a column once only', () => {
    assert.deepStrictEqual(guessColumns(['amount', 'Amount']), { 0: 'amount', 1: LEFT_OUT })
  })

  it('needs a type column and what each kind in the file needs, from the services’ own rules', () => {
    const f = formats()
    const headers = ['type', 'customer_code']
    const none = mappingProblems(guessColumns(headers), headers, ['customers', 'payments'], f)
    assert.ok(none.some((p) => /“Customer name”.*customers/.test(p)))
    assert.ok(none.some((p) => /“Reference”.*payments/.test(p)))
    assert.ok(none.some((p) => /“Amount”.*payments/.test(p)))
    const noType = mappingProblems(guessColumns(['amount']), ['amount'], [], f)
    assert.ok(noType.some((p) => /“Type”/.test(p)))
    const all = ['type', 'customer_name', 'project_code', 'reference', 'date', 'amount']
    assert.deepStrictEqual(mappingProblems(guessColumns(all), all, ['customers', 'payments'], f), [])
  })

  it('asks only for what the kinds in the file need: a file of payments needs no customer name', () => {
    const headers = ['type', 'project_code', 'reference', 'date', 'amount']
    assert.deepStrictEqual(mappingProblems(guessColumns(headers), headers, ['payments'], formats()), [])
  })

  it('takes a rule from the service, never from here', () => {
    const changed = formats()
    changed.payments.columns.find((c) => c.key === 'tds').required = 'yes'
    const headers = ['type', 'project_code', 'reference', 'date', 'amount']
    assert.ok(mappingProblems(guessColumns(headers), headers, ['payments'], changed).some((p) => /“TDS”/.test(p)))
  })

  it('reports two headers matched to one column', () => {
    const problems = mappingProblems({ 0: 'type', 1: 'amount', 2: 'amount' }, ['type', 'a', 'b'], [], formats())
    assert.ok(problems.some((p) => /a and b are both matched to “Amount”/.test(p)))
  })
})
