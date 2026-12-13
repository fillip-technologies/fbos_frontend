import { useId } from 'react'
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
  const uid = useId()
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
  const unitName = (id) => units.find((u) => u.id === id)?.name

  return (
    <div>
      {categories.length === 0 ? (
        <p className="muted small" style={{ marginTop: 0 }}>
          No sections defined yet — fields sit together in one “More details” card. Add sections to group fields or route them to specific teams.
        </p>
      ) : (
        <div className="field-cards">
          {categories.map((cat, index) => {
            const err = errors[cat.catKey]
            const team = cat.teamUnitId ? unitName(cat.teamUnitId) : null
            return (
              <div key={cat.catKey} className={`field-card${err ? ' has-error' : ''}`}>
                <div className="field-card-head">
                  <div className="field-card-title">
                    <span className="field-card-num">#{index + 1}</span>
                    <strong>{cat.label.trim() || 'Untitled section'}</strong>
                    {cat.key && <span className="chip subtle mono">{cat.key}</span>}
                    {team && <span className="chip subtle">Team: {team}</span>}
                  </div>
                  <div className="row-actions" style={{ margin: 0 }}>
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      onClick={() => move(index, -1)}
                      disabled={index === 0}
                      aria-label={`Move ${cat.label || 'category'} up`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      onClick={() => move(index, 1)}
                      disabled={index === categories.length - 1}
                      aria-label={`Move ${cat.label || 'category'} down`}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn secondary small-btn danger-outline"
                      onClick={() => remove(cat.catKey)}
                      aria-label={`Remove ${cat.label || 'category'}`}
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="field-card-grid">
                  <div>
                    <label className="field-card-meta" htmlFor={`${uid}_${cat.catKey}_label`}>Section name *</label>
                    <input
                      id={`${uid}_${cat.catKey}_label`}
                      value={cat.label}
                      onChange={(e) => setLabel(cat, e.target.value)}
                      placeholder="e.g. SEO access"
                      maxLength={120}
                    />
                  </div>
                  <div>
                    <label className="field-card-meta" htmlFor={`${uid}_${cat.catKey}_key`}>Key</label>
                    <input
                      id={`${uid}_${cat.catKey}_key`}
                      className="mono-input"
                      value={cat.key}
                      onChange={(e) => update(cat.catKey, { key: e.target.value, keyEdited: true })}
                      placeholder="seo_access"
                      maxLength={64}
                    />
                  </div>
                  <div>
                    <label className="field-card-meta" htmlFor={`${uid}_${cat.catKey}_team`}>Responsible team</label>
                    <select
                      id={`${uid}_${cat.catKey}_team`}
                      value={cat.teamUnitId || ''}
                      onChange={(e) => update(cat.catKey, { teamUnitId: e.target.value })}
                    >
                      <option value="">No team handoff task</option>
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>{u.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field-card-more">
                  <div>
                    <label className="field-card-meta" htmlFor={`${uid}_${cat.catKey}_desc`}>Description (optional)</label>
                    <input
                      id={`${uid}_${cat.catKey}_desc`}
                      value={cat.description}
                      onChange={(e) => update(cat.catKey, { description: e.target.value })}
                      placeholder="Short note shown at the top of this card"
                      maxLength={500}
                    />
                  </div>
                  {kindOptions.length > 0 && (
                    <div>
                      <span className="field-card-meta">Show only for project kinds</span>
                      <div className="chips" style={{ margin: 0 }} aria-label="Show for project kinds">
                        {kindOptions.map((k) => {
                          const checked = (cat.showForKinds || []).includes(k.value)
                          return (
                            <label key={k.value} className={`inline-check choice-chip${checked ? ' is-selected' : ''}`}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => toggleKind(cat, k.value, e.target.checked)}
                              />
                              {k.label}
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {err && <div className="field-error small" style={{ marginTop: 8 }}>{err}</div>}
              </div>
            )
          })}
        </div>
      )}
      <button
        type="button"
        className="btn secondary small-btn"
        onClick={() => onChange([...categories, blankCategoryRow()])}
        style={{ marginTop: 12 }}
      >
        + Add section
      </button>
    </div>
  )
}
