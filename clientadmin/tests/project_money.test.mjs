import { describe, it } from 'node:test'
import assert from 'node:assert'

import { costRows, figure, incomeLabel, incomeLine, leftOutName, problemLines, teamSummary } from '../src/features/delivery/money.js'

describe('project money figures', () => {
  it('shows a dash for a figure that could not be read, never zero', () => {
    assert.equal(figure(null, 'INR'), '—')
    assert.equal(figure(undefined, 'INR'), '—')
    assert.notEqual(figure(0, 'INR'), '—')
  })

  it('says where the income comes from', () => {
    assert.match(incomeLine({ income_source: 'contract', projects_on_contract: 1 }), /contract/)
    assert.match(incomeLine({ income_source: 'contract', projects_on_contract: 3 }), /shared equally by 3 projects/)
    assert.match(incomeLine({ income_source: 'agreed_price' }), /agreed price/)
    assert.match(incomeLine({ income_source: 'not_set' }), /No agreed price/)
  })

  it('says a contract’s income is what was billed so far, not the contract’s value', () => {
    assert.equal(incomeLabel({ income_source: 'contract' }), 'Billed so far')
    assert.equal(incomeLabel({ income_source: 'agreed_price' }), 'Income')
    assert.match(incomeLine({ income_source: 'contract', projects_on_contract: 1 }), /billed so far/i)
    assert.match(incomeLine({ income_source: 'contract', projects_on_contract: 1 }), /not the contract’s value/)
  })

  it('points a workstream to its main project for income', () => {
    assert.match(incomeLine({ income_source: 'main_project' }), /main project/)
    assert.equal(incomeLabel({ income_source: 'main_project' }), 'Income')
  })

  it('names a left-out project in readable text', () => {
    assert.equal(leftOutName({ code: 'PRJ-7', name: 'Acme site' }), 'PRJ-7 · Acme site')
    assert.equal(leftOutName({ code: '', name: 'Acme site' }), 'Acme site')
    assert.equal(leftOutName({ code: 'PRJ-7', name: '' }), 'PRJ-7')
    assert.equal(leftOutName({ code: '', name: '' }), 'A project')
  })

  it('lists the costs in the order they are added up, with unknown ones null', () => {
    const rows = costRows({ costs: { books: 1, history_expenses: null, ad_spend: 3, team: null, total: null } })
    assert.deepEqual(rows.map((r) => r.key), ['books', 'history', 'ads', 'team'])
    assert.deepEqual(rows.map((r) => r.value), [1, null, 3, null])
  })

  it('repeats no problem and survives an answer without any', () => {
    assert.deepEqual(problemLines({ problems: [{ message: 'a' }, { message: 'a' }, { message: 'b' }] }), ['a', 'b'])
    assert.deepEqual(problemLines(undefined), [])
  })

  it('describes the team without any pay', () => {
    assert.equal(teamSummary({ people_count: 0 }), 'No team cost lines yet.')
    assert.equal(teamSummary({ people_count: 1 }), '1 person on the cost lines.')
    assert.equal(teamSummary({ people_count: 4 }), '4 people on the cost lines.')
  })
})
