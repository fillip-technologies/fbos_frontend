import SearchableSelect from '@/shared/components/SearchableSelect.jsx'

// Org-unit picker rendered as an indented tree. `emptyLabel` is the "no unit" choice.
export default function UnitSelect({ id, units, value, onChange, emptyLabel, className, disabled }) {
  return (
    <SearchableSelect
      id={id}
      className={className}
      searchPlaceholder="Search unit or team…"
      value={value || ''}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">{emptyLabel}</option>
      {units.map((u) => (
        <option key={u.id} value={u.id}>
          {'\u00a0\u00a0'.repeat(u.depth)}
          {u.name} ({u.unit_type})
        </option>
      ))}
    </SearchableSelect>
  )
}
