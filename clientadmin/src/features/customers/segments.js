// Which customers belong to a state, a sector (government or private) or a market (India or abroad):
// the same rules the CEO Command Center counts them by, applied to a customer's own record.
// The market uses the billing address's country; the backend prefers the tax profile's country, which
// the customer list does not carry, so a customer taxed under another country can differ.

const HOME_COUNTRY = 'IN'

export const sectorOf = (customer) => (customer?.client_type === 'government' ? 'government' : 'private')

export const marketOf = (customer) => {
  const country = String(customer?.billing_address?.country || HOME_COUNTRY).trim().toUpperCase()
  return country === HOME_COUNTRY ? 'india' : 'international'
}

const stateKey = (code) => (code === null || code === undefined || code === '' ? '' : String(code).padStart(2, '0'))

// `filters` is { state, sector, market }; an empty one means "no filter on this".
export function matchesSegment(customer, { state = '', sector = '', market = '' } = {}) {
  if (state && stateKey(customer?.state_code) !== stateKey(state)) return false
  if (sector && sectorOf(customer) !== sector) return false
  if (market && marketOf(customer) !== market) return false
  return true
}

export const hasSegmentFilter = (filters) => Boolean(filters?.state || filters?.sector || filters?.market)
