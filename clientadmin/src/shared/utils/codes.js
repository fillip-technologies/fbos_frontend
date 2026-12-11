// Short codes (unit codes, leave types, designations…) are filled in for people from the name,
// made unique against the codes that already exist, and stay editable.

const STYLES = {
  // "Beta live" -> "BETA-LIVE"
  upperDash: { upper: true, sep: '-' },
  // "Sick leave" -> "SICK_LEAVE"
  upperSnake: { upper: true, sep: '_' },
  // "Real estate" -> "real-estate"
  lowerDash: { upper: false, sep: '-' },
  // "Office rent" -> "office_rent"
  lowerSnake: { upper: false, sep: '_' },
}

// A name -> a code in one of the styles above, cut to maxLength without a trailing separator.
export function codeFromText(text, { style = 'upperDash', maxLength = 100 } = {}) {
  const { upper, sep } = STYLES[style] ?? STYLES.upperDash
  const cased = upper ? String(text ?? '').toUpperCase() : String(text ?? '').toLowerCase()
  const pattern = upper ? /[^A-Z0-9]+/g : /[^a-z0-9]+/g
  const trim = new RegExp(`^\\${sep}+|\\${sep}+$`, 'g')
  return cased.trim().replace(pattern, sep).replace(trim, '').slice(0, maxLength).replace(trim, '')
}

// `base`, or `base-2`, `base-3`… : the first one not in `taken` (compared ignoring case, as the
// server does). Stays within maxLength by shortening the base, never the number.
export function uniqueCode(base, taken = [], { sep = '-', maxLength = 100 } = {}) {
  if (!base) return ''
  const used = new Set([...(taken ?? [])].filter(Boolean).map((c) => String(c).toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  for (let n = 2; ; n += 1) {
    const suffix = `${sep}${n}`
    const candidate = `${base.slice(0, Math.max(1, maxLength - suffix.length))}${suffix}`
    if (!used.has(candidate.toLowerCase())) return candidate
  }
}

// A name -> a unique code in one step.
export function suggestCode(text, taken = [], { style = 'upperDash', maxLength = 100 } = {}) {
  const sep = (STYLES[style] ?? STYLES.upperDash).sep
  return uniqueCode(codeFromText(text, { style, maxLength }), taken, { sep, maxLength })
}

// The next free code in a numbered series: prefix "M" with M1, M2 taken -> "M3".
export function nextSequenceCode(prefix, taken = []) {
  const used = new Set([...(taken ?? [])].filter(Boolean).map((c) => String(c).toLowerCase()))
  let highest = 0
  const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`, 'i')
  for (const code of used) {
    const match = pattern.exec(code)
    if (match) highest = Math.max(highest, Number(match[1]))
  }
  let n = highest + 1
  while (used.has(`${prefix}${n}`.toLowerCase())) n += 1
  return `${prefix}${n}`
}

// When the name changes, the code follows it, unless the person has typed their own code.
// A code still equal to what the old name suggested (or empty) counts as not typed by hand.
export function followName(currentCode, previousName, nextName, suggest) {
  if (!currentCode || currentCode === suggest(previousName)) return suggest(nextName)
  return currentCode
}
