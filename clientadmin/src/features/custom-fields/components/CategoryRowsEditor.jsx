import { keyFromLabel } from '@/shared/utils/customFields.js'
import { blankCategoryRow } from '@/features/custom-fields/utils.js'

// Editor for ordered form categories (PD-3): key, label, description, show_for_kinds, team_unit_id.
export default function CategoryRowsEditor({
  categories = [],
  onChange,
  errors = {},
  kindOptions = [],
  units = [],
}) {
  const update = (catKey, patch) =>
    onChange(categories.map((c) => (c.catKey === catKey ? { ...c, ...patch } : c)))
  const setLabel = (row, label) =>
    update(row.catKey, row.keyEdited ? { label } : { label, key: keyFromLabel(label) })
  const remove = (catKey) => onChange(categories.filter((c) => c.catKey !== catKey))
  const move = (index, by) => {
    const next = [...categories]
    const [row] = next.splice(index, 1)
    next.splice(index + by, 0, row)
    onChange(next)
  }
  const toggleKind = (row, kindValue, checked) => {
    const cur = row.showForKinds || []
    const next = checked ? [...new Set([...cur, kindValue])] : cur.filter((k) => k !== kindValue)
    update(row.catKey, { showForKinds: next })
  }

  return (
    <div>
      {categories.length === 0 ? (
        <p className="muted small" style={{ marginTop: 0 }}>
          No categories defined — all custom fields sit together in one “More details” card. Add categories to split them up or hand off to teams.
        </p>
      ) : (
        <div className="field-cards">
          {categories.map((cat, index) => (
            <div key={cat.catKey} className="field-card">
              <div className="field-card-main">
                <input
                  value={cat.label}
                  onChange={(e) => setLabel(cat, e.target.value)}
                  placeholder="Category label, e.g. SEO access"
                  maxLength={120}
                  aria-label="Category label"
                />
                <input
                  value={cat.key}
                  onChange={(e) => update(cat.catKey, { key: e.target.value, keyEdited: true })}
                  placeholder="seo_access"
                  maxLength={64}
                  aria-label="Category key"
                />
                <select
                  value={cat.teamUnitId || ''}
                  onChange={(e) => update(cat.catKey, { teamUnitId: e.target.value })}
                  aria-label="Responsible team"
                >
                  <option value="">No team handoff task</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>Team: {u.name}</option>
                  ))}
                </select>
                <span className="row-actions">
                  <button type="button" className="link-btn" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move category up">↑</button>
                  <button type="button" className="link-btn" onClick={() => move(index, 1)} disabled={index === categories.length - 1} aria-label="Move category down">↓</button>
                  <button type="button" className="link-btn danger" onClick={() => remove(cat.catKey)} aria-label="Remove category">✕</button>
                </span>
              </div>
              <div className="field-card-more">
                <input
                  value={cat.description}
                  onChange={(e) => update(cat.catKey, { description: e.target.value })}
                  placeholder="Short note shown at the top of this card (optional)"
                  maxLength={500}
                  aria-label="Category description"
                />
                {kindOptions.length > 0 && (
                  <div className="field-rule-values" aria-label="Show for project kinds">
                    <span className="muted small">Show only for kinds:</span>
                    {kindOptions.map((k) => (
                      <label key={k.value} className="inline-check">
                        <input
                          type="checkbox"
                          checked={(cat.showForKinds || []).includes(k.value)}
                          onChange={(e) => toggleKind(cat, k.value, e.target.checked)}
                        />
                        {k.label}
                      </label>
                    ))}
                  </div>
                )}
              </div>
              {errors[cat.catKey] && <div className="field-error small">{errors[cat.catKey]}</div>}
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        className="link-btn"
        onClick={() => onChange([...categories, blankCategoryRow()])}
        style={{ marginTop: 10 }}
      >
        + Add category
      </button>
    </div>
  )
}
