// Email recipients in To / Cc / Bcc lists (no imports: tested in tests/recipients.test.mjs).
// An address sits in one list at most. Typing one that another list holds leaves it there and says
// so; the contact picker moves it on purpose.

// Loose on purpose: the mail server is the real judge, this only catches typing slips.
export const EMAIL = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/

export const RECIPIENT_LISTS = [
  ['to', 'To'],
  ['cc', 'Cc'],
  ['bcc', 'Bcc'],
]
const LABELS = Object.fromEntries(RECIPIENT_LISTS)

export const sameAddress = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

// Splits what was typed or pasted into addresses, each once, and the parts that aren't addresses.
// "Asha <asha@x.com>" gives asha@x.com.
export function splitAddresses(text) {
  const source = text || ''
  // "Name <address>" (pasted from a mail program): keep the addresses, drop the names.
  const bracketed = [...source.matchAll(/<([^<>]+)>/g)].map((m) => m[1])
  const parts = bracketed.length ? bracketed : source.split(/[\s,;]+/)
  const good = []
  const bad = []
  for (const raw of parts) {
    const part = raw.trim()
    if (!part) continue
    if (!EMAIL.test(part)) bad.push(part)
    else if (!good.some((a) => sameAddress(a, part))) good.push(part)
  }
  return { good, bad }
}

export const listHolding = (recipients, address) =>
  Object.keys(recipients).find((key) => recipients[key].some((a) => sameAddress(a, address))) || null

// Adds typed addresses to one list. One already there is left alone; one in another list stays
// in that list and comes back in `skipped`.
export function addTyped(recipients, list, addresses) {
  const next = { ...recipients, [list]: [...recipients[list]] }
  const skipped = []
  for (const address of addresses) {
    const holder = listHolding(next, address)
    if (holder === list) continue
    if (holder) skipped.push({ address, list: holder })
    else next[list].push(address)
  }
  return { recipients: next, skipped }
}

// The contact picker: puts the address in `list`, taking it out of any other.
export function moveTo(recipients, list, address) {
  const next = Object.fromEntries(Object.entries(recipients).map(([key, values]) => [key, values.filter((a) => !sameAddress(a, address))]))
  next[list] = [...next[list], address]
  return next
}

export const removeFrom = (recipients, list, address) => ({
  ...recipients,
  [list]: recipients[list].filter((a) => !sameAddress(a, address)),
})

export function skippedNote(skipped) {
  if (!skipped.length) return null
  return skipped.map(({ address, list }) => `${address} is already in ${LABELS[list] || list}.`).join(' ')
}

export function invalidNote(bad) {
  if (!bad.length) return null
  return `${bad.join(', ')} ${bad.length > 1 ? 'are not email addresses' : 'is not an email address'}`
}

// What the email goes to: the chips plus whatever is still typed in each box, so an address
// typed without pressing Enter isn't lost. `bad` holds typed text that isn't an address.
export function withPending(recipients, pending) {
  let next = recipients
  const bad = {}
  for (const key of Object.keys(recipients)) {
    const { good, bad: wrong } = splitAddresses(pending?.[key] || '')
    next = addTyped(next, key, good).recipients
    if (wrong.length) bad[key] = wrong
  }
  return { recipients: next, bad }
}
