// Search for lists the page holds in full: every word typed must appear, in any order and any case,
// in one of the row's texts (name, code, email...). Blank text matches every row. No React, so it is tested.
const fold = (value) => String(value ?? '').toLowerCase()

export function matchesSearch(query, ...values) {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = values.flat().filter((v) => v !== null && v !== undefined && v !== '').map(fold).join(' \u0000 ')
  return words.every((word) => haystack.includes(word))
}

// `rows` narrowed to those whose texts (`textsOf(row)` → string or list of strings) match `query`.
export function searchRows(rows, query, textsOf) {
  if (!fold(query).trim()) return rows ?? []
  return (rows ?? []).filter((row) => matchesSearch(query, textsOf(row)))
}
