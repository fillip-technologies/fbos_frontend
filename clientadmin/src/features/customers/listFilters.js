// Date presets for the money lists' filter bar (components/ListFilters.jsx); no React, so it is tested.
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const RANGES = [
  ['', 'Any date'],
  ['this_month', 'This month'],
  ['last_month', 'Last month'],
  ['this_quarter', 'This quarter'],
  ['last_90', 'Last 90 days'],
  ['this_fy', 'This financial year'],
  ['custom', 'Custom…'],
]

// The days a preset covers, as YYYY-MM-DD; a custom range keeps what was typed.
export function rangeDates(range, from = '', to = '', today = new Date()) {
  const y = today.getFullYear()
  const m = today.getMonth()
  switch (range) {
    case 'this_month': return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) }
    case 'last_month': return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) }
    case 'this_quarter': {
      const q = Math.floor(m / 3) * 3
      return { from: iso(new Date(y, q, 1)), to: iso(new Date(y, q + 3, 0)) }
    }
    case 'last_90': return { from: iso(new Date(y, m, today.getDate() - 89)), to: iso(today) }
    case 'this_fy': {
      // Indian financial year: 1 April to 31 March.
      const start = m >= 3 ? y : y - 1
      return { from: iso(new Date(start, 3, 1)), to: iso(new Date(start + 1, 2, 31)) }
    }
    case 'custom': return { from, to }
    default: return { from: '', to: '' }
  }
}

// `q`: the search text (lists match it from 2 characters).
export const EMPTY_FILTERS = { q: '', customer: '', owner: '', range: '', from: '', to: '' }
