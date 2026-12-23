// A project's money over its whole life, as the gateway's /screens/projects/{id}/money gives it. No React:
// tested in tests/project_money.test.mjs.
import { formatMoney } from '../marketing/campaigns.js'

// A figure the server could not read is null: a dash, never 0.
export function figure(value, currency) {
  return value == null ? '—' : formatMoney(value, currency)
}

export const INCOME_SOURCE_LABELS = {
  contract: 'What the contract has billed so far',
  agreed_price: 'From the agreed price on the project',
  main_project: 'Counted on the main project',
  not_set: 'No price set',
}

// The label over the income figure: with a contract it is what was billed so far, not the contract’s value.
export const incomeLabel = (money) => (money?.income_source === 'contract' ? 'Billed so far' : 'Income')

// A project in a list, as readable text: its code and name.
export function leftOutName(item) {
  const parts = [item?.code, item?.name].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'A project'
}

// What the income figure rests on, in one plain line.
export function incomeLine(money) {
  if (!money) return ''
  if (money.income_source === 'contract') {
    const share = money.projects_on_contract > 1 ? `, shared equally by ${money.projects_on_contract} projects` : ''
    return `${INCOME_SOURCE_LABELS.contract}${share}: billed so far, not the contract’s value. It grows as more is billed.`
  }
  if (money.income_source === 'main_project') return 'This is a workstream. Its income is counted on the main project.'
  if (money.income_source === 'agreed_price') return `${INCOME_SOURCE_LABELS.agreed_price}.`
  return 'No agreed price is set and the project has no contract.'
}

// The cost rows, in the order the money is added up.
export function costRows(money) {
  const costs = money?.costs ?? {}
  return [
    { key: 'books', label: 'Expenses and bills in the books', value: costs.books },
    { key: 'history', label: 'Earlier expenses (before the books started)', value: costs.history_expenses },
    { key: 'ads', label: 'Ad spend we paid', value: costs.ad_spend },
    { key: 'team', label: 'Team', value: costs.team },
  ]
}

// Everything that could not be read, as plain sentences from the server, without repeats.
export function problemLines(money) {
  return [...new Set((money?.problems ?? []).map((p) => p.message))]
}

// The team in words for someone who may not see each person's cost.
export function teamSummary(team) {
  if (!team) return ''
  const people = `${team.people_count} ${team.people_count === 1 ? 'person' : 'people'}`
  return team.people_count === 0 ? 'No team cost lines yet.' : `${people} on the cost lines.`
}

export const profitTone = (profit) => (profit != null && profit < 0 ? 'var(--danger)' : undefined)
