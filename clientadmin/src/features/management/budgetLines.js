// Pure rules for budget lines whose actuals come from the books (Money phase 8, P8-g).
// No React: tested in tests/budget_lines.test.mjs.

// Only income and expense accounts move a budget: costs on expense accounts, revenue on income ones.
export const pickableAccounts = (accounts) =>
  (accounts ?? [])
    .filter((a) => a.is_active !== false && (a.account_type === 'expense' || a.account_type === 'income'))
    .sort((a, b) => String(a.code).localeCompare(String(b.code)))

// "5160 Office supplies, 5170 Travel" for the line's accounts; an id the chart no longer has shows as such.
export function accountsLabel(ids, accounts) {
  const byId = new Map((accounts ?? []).map((a) => [a.id, a]))
  return (ids ?? []).map((id) => {
    const account = byId.get(id)
    return account ? `${account.code} ${account.name}` : 'an account no longer in the chart'
  }).join(', ')
}

export function toggleAccount(ids, id) {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
}

// What the Spent figure of a line is made of, in a few words.
export function actualSourceNote(line, accounts) {
  if (line.actual_source === 'books') {
    const count = line.ledger_account_ids?.length ?? 0
    // Without the chart (no access to the books) the accounts can't be named, only counted.
    if (!accounts?.length) return `From the books: ${count} account${count === 1 ? '' : 's'}`
    const label = accountsLabel(line.ledger_account_ids, accounts)
    return label ? `From the books: ${label}` : 'From the books'
  }
  return 'No accounts chosen: shows only actuals recorded before'
}
