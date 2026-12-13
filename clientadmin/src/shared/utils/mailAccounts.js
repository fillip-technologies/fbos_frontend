// How a mail account reads in a "From" list (no imports: tested in tests/mail_accounts.test.mjs).
// The list holds the company's default account and the accounts assigned to the person (every
// account for an administrator), default first.

export const MAIL_FROM_HINT = 'The company’s default account and the accounts assigned to you.'

export function mailAccountLabel(account) {
  if (!account) return ''
  const address = account.from_name ? `${account.from_name} <${account.from_address}>` : account.from_address
  return `${account.name} — ${address}${account.is_default ? ' · company default' : ''}`
}

// The account picked first: the company's default when the person may use it, else the first one.
export function defaultMailAccountId(accounts, preferredId) {
  const list = accounts || []
  if (preferredId && list.some((a) => a.id === preferredId)) return preferredId
  return list.find((a) => a.is_default)?.id || list[0]?.id || null
}
