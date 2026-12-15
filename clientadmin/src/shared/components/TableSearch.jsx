// Standard search box for table & list toolbars, matching .toolbar input[type="search"] styling.
export default function TableSearch({ value, onChange, placeholder = 'Search…', ariaLabel = 'Search', style }) {
  return (
    <input
      type="search"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ minWidth: 260, ...style }}
    />
  )
}

// Case-insensitive substring match against one or more values derived from a row.
export function matchesQuery(query, ...values) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return true
  return values.some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(q))
}
