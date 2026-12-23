// The MIS Overview's cards: which show and in what order, chosen by each person (Customize) and kept in
// their browser. Pure, no imports; tested in tests/mis_layout.test.mjs.

// In the order of the reference screen. `n` is the card's number there, shown while the layout is the
// default one; `full` cards take a whole row.
export const MIS_CARDS = [
  { id: 'headlines', label: 'Headline figures', full: true },
  { id: 'ratios', label: 'Key ratios', full: true },
  { id: 'private', label: 'Private Clients' },
  { id: 'international', label: 'International Clients' },
  { id: 'government', label: 'Government Tenders' },
  { id: 'segments', n: 1, label: 'Revenue by Business Segment' },
  { id: 'trend', n: 2, label: 'Revenue Trend' },
  { id: 'companies', n: 3, label: 'Business by Company' },
  { id: 'associates', n: 4, label: 'Business from Associate Companies' },
  { id: 'geography', n: 5, label: 'Geography Performance (India)' },
  { id: 'clients', n: 6, label: 'Client Type & Segment' },
  { id: 'procurement', n: 7, label: 'Procurement & Purchase' },
  { id: 'hardware', n: 8, label: 'Hardware Business' },
  { id: 'amc', n: 9, label: 'AMC & Services Business' },
  { id: 'field', n: 10, label: 'Field Employees (Technicians)' },
  { id: 'finance', n: 11, label: 'Finance & Investment Income' },
  { id: 'expenses', n: 12, label: 'Expense Analysis' },
  { id: 'freelancers', n: 13, label: 'Freelancer Network' },
  { id: 'alerts', n: 14, label: 'Key Alerts & Approvals' },
  { id: 'decisions', n: 15, label: 'Decision Matrix' },
  { id: 'scorecard', label: 'Balanced scorecard', full: true },
  { id: 'watchlist', label: 'Company watchlist', full: true },
  // A client admin's own account (service period and limits): they have no Dashboard, so it is here.
  // Nobody else gets this card; CardGrid leaves out an id the page has no card for.
  { id: 'plan', label: 'Your plan', full: true },
]

const BY_ID = new Map(MIS_CARDS.map((card) => [card.id, card]))
export const misCard = (id) => BY_ID.get(id)
export const isFullCard = (id) => Boolean(BY_ID.get(id)?.full)

export const DEFAULT_LAYOUT = { order: MIS_CARDS.map((card) => card.id), hidden: [] }

const knownOnce = (list) => (Array.isArray(list) ? list.filter((id, i) => BY_ID.has(id) && list.indexOf(id) === i) : [])

// A saved layout made whole: ids it no longer knows are dropped, and a card added since goes back after
// the card it follows by default, so a new card shows up where it belongs.
export function normalizeLayout(saved) {
  const order = knownOnce(saved?.order)
  MIS_CARDS.forEach((card, index) => {
    if (order.includes(card.id)) return
    const before = MIS_CARDS.slice(0, index).reverse().find((c) => order.includes(c.id))
    order.splice(before ? order.indexOf(before.id) + 1 : 0, 0, card.id)
  })
  return { order, hidden: knownOnce(saved?.hidden) }
}

export const isDefaultLayout = (layout) =>
  layout.hidden.length === 0 && layout.order.every((id, i) => id === DEFAULT_LAYOUT.order[i])

// Puts a card just before or after another.
export function moveCard(layout, id, targetId, place = 'before') {
  if (id === targetId || !layout.order.includes(id)) return layout
  const order = layout.order.filter((x) => x !== id)
  const at = order.indexOf(targetId)
  if (at < 0) return layout
  order.splice(place === 'after' ? at + 1 : at, 0, id)
  return { ...layout, order }
}

// One place earlier (-1) or later (+1) among the cards on show; hidden ones are stepped over.
export function stepCard(layout, id, step) {
  const shown = layout.order.filter((x) => !layout.hidden.includes(x))
  const at = shown.indexOf(id)
  const target = at < 0 ? undefined : shown[at + step]
  if (!target) return layout
  return moveCard(layout, id, target, step < 0 ? 'before' : 'after')
}

export const hideCard = (layout, id) => (layout.hidden.includes(id) ? layout : { ...layout, hidden: [...layout.hidden, id] })
export const showCard = (layout, id) => ({ ...layout, hidden: layout.hidden.filter((x) => x !== id) })

// Spans on a 12-column grid that fill every row: `columns` cards to a row (1 to 4), a full card on a row
// of its own, and a row left short shares the whole line among its cards. So no card stands alone and
// no slot stays empty, whatever was moved or hidden.
export function rowSpans(ids, columns, isFull = isFullCard) {
  const spans = new Map()
  let row = []
  const close = () => {
    for (const id of row) spans.set(id, 12 / row.length)
    row = []
  }
  for (const id of ids) {
    if (isFull(id)) {
      close()
      spans.set(id, 12)
      continue
    }
    row.push(id)
    if (row.length === columns) close()
  }
  close()
  return spans
}
