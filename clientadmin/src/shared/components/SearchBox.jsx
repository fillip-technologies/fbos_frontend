import { useEffect, useRef, useState } from 'react'

// The search box of every list. Typing settles for a moment before `onChange` gets the trimmed text,
// so a list asked of the server is not asked again on each key; a list held in full can pass
// `immediate` to narrow at once. "Clear filters" on a page sets `value` back to '' and empties the box.
export default function SearchBox({ value, onChange, placeholder = 'Search', immediate = false, minWidth = 300 }) {
  const [text, setText] = useState(value ?? '')
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => setText(value ?? ''), [value])
  useEffect(() => {
    const wanted = text.trim()
    if (wanted === (value ?? '')) return undefined
    const timer = setTimeout(() => latest.current(wanted), immediate ? 0 : 300)
    return () => clearTimeout(timer)
  }, [text, value, immediate])
  return (
    <input
      type="search"
      aria-label="Search"
      placeholder={placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      style={{ minWidth }}
    />
  )
}
