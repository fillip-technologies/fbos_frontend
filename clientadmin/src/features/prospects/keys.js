// The company's own provider keys (Apollo, OpenCorporates, Companies House). Pure words and rules, no imports from
// `@/` so the node tests can load it. A key is never kept here: these helpers only build the request body, check what
// was typed and say what the answers mean.

export const KEY_PROVIDERS = ['apollo', 'opencorporates', 'companies_house']

// What each key is for, what it costs, where a key is made, and whether it has a monthly limit.
export const KEY_INFO = {
  apollo: {
    label: 'Apollo',
    use: 'Finds people at companies, and reveals their email and phone number.',
    cost: 'Costs money: searching is free, a revealed email takes 1 credit and a mobile number up to 9, from the Apollo plan you pay for.',
    url: 'https://docs.apollo.io/docs/create-api-key',
    linkLabel: 'How to make an Apollo key',
    limitLabel: 'Credits you allow this company a month',
    limitHint: 'Reveals stop when this many credits have been used in a month. 0 means spend nothing.',
    canCheck: true,
  },
  opencorporates: {
    label: 'OpenCorporates',
    use: 'Fetches newly registered companies from OpenCorporates, for the countries you choose.',
    cost: 'Depends on your OpenCorporates plan. Check their prices before relying on it.',
    url: 'https://api.opencorporates.com/',
    linkLabel: 'Get an OpenCorporates key',
    limitLabel: 'Calls you allow this company a month',
    limitHint: 'Fetching stops when this many calls have been made in a month. 0 means make no calls.',
    canCheck: false,
  },
  companies_house: {
    label: 'Companies House (UK)',
    use: 'Fetches newly registered UK companies from the Companies House register.',
    cost: 'Free: Companies House gives out keys at no charge.',
    url: 'https://developer.company-information.service.gov.uk/get-started',
    linkLabel: 'Get a Companies House key',
    limitLabel: null,
    limitHint: null,
    canCheck: true,
  },
}

export const keyLabel = (provider) => KEY_INFO[provider]?.label || 'This provider'
// A key is saved when it is configured, or when it is saved but can't be read any more (the server then says
// configured: false and needs_reentry: true).
export const keySaved = (item) => Boolean(item?.configured || item?.needs_reentry)
export const hasLimit = (provider) => Boolean(KEY_INFO[provider]?.limitLabel)
export const canCheckKey = (provider) => Boolean(KEY_INFO[provider]?.canCheck)
export const MIN_KEY_LENGTH = 8

export function savedKeyMessage(provider, savedKey) {
  if (!savedKey) return 'The limit was saved.'
  const label = keyLabel(provider)
  return canCheckKey(provider)
    ? `The ${label} key was saved. Check that it works.`
    : `The ${label} key was saved. It is tried on the next run.`
}

// What stops working when a key is removed.
export const REMOVE_WORDS = {
  apollo: 'Searching for people, revealing emails and phone numbers, and enriching leads stop working for this company. Nothing already saved is lost, and the monthly limit is kept.',
  opencorporates: 'New companies are no longer fetched from OpenCorporates, by the daily run or by hand. Companies already fetched stay, and the monthly limit is kept.',
  companies_house: 'New UK companies are no longer fetched from Companies House, by the daily run or by hand. Companies already fetched stay.',
}
export const removeWords = (provider) => REMOVE_WORDS[provider] || 'What uses this key stops working. Nothing already saved is lost.'

// One row of GET /prospects/keys, in words: { tone, text }.
export function keyState(item) {
  if (item?.needs_reentry) return { tone: 'warning', text: 'Saved, but it can’t be read any more' }
  if (item?.configured) return { tone: 'ok', text: item.last4 ? `Saved, ends in ${item.last4}` : 'Saved' }
  return { tone: 'none', text: 'Not added' }
}

export const NEEDS_REENTRY_WORDS = 'The saved key can’t be read any more, so it is not being used. Enter it again.'

// Always the three providers, in a fixed order, even if the server leaves one out.
export function keyRows(list) {
  const by = new Map((Array.isArray(list) ? list : []).map((k) => [k.provider, k]))
  return KEY_PROVIDERS.map((provider) => by.get(provider) || { provider, configured: false, last4: null, monthly_limit: null, needs_reentry: false, updated_by: null, updated_at: null })
}

// True once the company has saved at least one working-looking key (one that can still be read).
export const anyKeySaved = (list) => keyRows(list).some((k) => k.configured && !k.needs_reentry)

// The answer to "Check key".
export const CHECK_WORDS = {
  ok: { tone: 'success', text: 'The key works.' },
  refused: { tone: 'error', text: 'The provider refused the key. Check that it was copied whole and is still valid, then replace it.' },
  rate_limited: { tone: 'warning', text: 'The provider says there were too many requests. Wait a little and check again.' },
  unavailable: { tone: 'warning', text: 'The provider can’t be reached right now. Try again later.' },
}
export function checkWords(result) {
  return CHECK_WORDS[result?.status] || { tone: 'warning', text: 'There was no clear answer. Check again in a moment.' }
}

// What was typed, before it is sent. `key` is trimmed; a key is at least 8 characters and has no spaces inside.
export function keyProblems(provider, { key = '', limit = '' }) {
  const found = {}
  const typed = String(key).trim()
  if (typed && /\s/.test(typed)) found.key = 'A key has no spaces or line breaks. Check that you copied only the key.'
  else if (typed && typed.length < MIN_KEY_LENGTH) found.key = `A key must be at least ${MIN_KEY_LENGTH} characters. Check that you copied it whole.`
  if (hasLimit(provider) && String(limit).trim() !== '') {
    if (!/^\d{1,9}$/.test(String(limit).trim())) found.limit = 'Use a whole number, 0 or more.'
  }
  return found
}

// The body of PUT /prospects/keys/{provider}: `key` only when one was typed (leaving it out keeps the saved one),
// `monthly_limit` only when it changed. Returns null when there is nothing to send.
export function keyBody(provider, { key = '', limit = '' }, saved) {
  const body = {}
  const typed = String(key).trim()
  if (typed) body.key = typed
  if (hasLimit(provider) && String(limit).trim() !== '' && (saved?.monthly_limit == null || Number(limit) !== Number(saved.monthly_limit))) body.monthly_limit = Number(limit)
  return Object.keys(body).length ? body : null
}

export const keyForm = (item) => ({ key: '', limit: item?.monthly_limit == null ? '' : String(item.monthly_limit) })

// The words for a failed save, check or removal. Never the server's own text: a key must not end up in a message.
export function keyErrorMessage(err) {
  if (!err) return null
  if (err.code === 'ENCRYPTION_UNAVAILABLE') {
    return 'The server isn’t ready to store keys yet. Whoever runs the server has to set up its encryption key first. Nothing was saved; what you typed is still here.'
  }
  if (err.code === 'KEY_CHECK_NOT_AVAILABLE') return 'This provider has no free check for its key. It is tried on the next run.'
  if (err.code === 'KEY_NOT_SAVED') return 'No usable key is saved for this provider yet. Add the key first, then check it.'
  if (err.status === 403 || err.code === 'FORBIDDEN' || err.code === 'PERMISSION_DENIED') return 'You may not change keys. Ask someone who manages prospecting.'
  if (err.status === 422 || err.status === 400) return 'The key or limit was not accepted. Check what you typed and try again.'
  if (err.status === 404) return 'This key no longer exists. Reload the page.'
  if (err.isNetworkError || err.status === 0) return 'The connection failed, so nothing is known to have been saved. Check it and try again.'
  return 'It could not be done right now. Try again in a moment.'
}

export function checkErrorMessage(err) {
  if (!err) return null
  if (err.code === 'KEY_CHECK_NOT_AVAILABLE' || err.code === 'KEY_NOT_SAVED') return keyErrorMessage(err)
  return 'Couldn’t check the key right now. Try again in a moment.'
}

// Who is told to fix a missing key, and how: people who manage prospecting get the link, others a person to ask.
export function keyFixWords(caps) {
  return caps?.manage ? 'Add the key in Prospecting setup.' : 'Ask someone who manages prospecting to add the key.'
}
