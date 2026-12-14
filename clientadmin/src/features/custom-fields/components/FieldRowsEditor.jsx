import { useId } from 'react'
import { CHOICE_TYPES, FIELD_TYPES, SCALAR_FIELD_TYPES, fieldTypeLabel, keyFromLabel } from '@/shared/utils/customFields.js'
import { blankRow, watchableRowOptions } from '@/features/custom-fields/utils.js'

export default function FieldRowsEditor({
  rows,
  onChange,
  errors = {},
  inputs = [],
  optionsByInput = {},
  categories = [],
  isSubField = false,
  outerRows = null,
}) {
  const uid = useId()
  const typeChoices = isSubField ? SCALAR_FIELD_TYPES : FIELD_TYPES
  const update = (rowKey, patch) => onChange(rows.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)))
  const setLabel = (row, label) => update(row.rowKey, row.keyEdited ? { label } : { label, key: keyFromLabel(label) })
  const remove = (rowKey) => onChange(rows.filter((r) => r.rowKey !== rowKey))
  const move = (index, by) => {
    const next = [...rows]
    const [row] = next.splice(index, 1)
    next.splice(index + by, 0, row)
    onChange(next)
  }
  const categoryLabel = (key) => categories.find((c) => c.key === key)?.label || key

  function rulePropsFor(row) {
    const siblingWatch = watchableRowOptions(rows, row.key)
    if (!isSubField) {
      return {
        inputs: [...inputs, ...siblingWatch.inputs],
        optionsByInput: { ...optionsByInput, ...siblingWatch.options },
      }
    }
    const outerWatch = watchableRowOptions(outerRows || [], row.key)
    return {
      inputs: [...siblingWatch.inputs, ...outerWatch.inputs, ...inputs],
      optionsByInput: { ...optionsByInput, ...siblingWatch.options, ...outerWatch.options },
    }
  }

  return (
    <>
      <div className="field-cards">
        {rows.map((row, index) => {
          const ruleProps = rulePropsFor(row)
          const err = errors[row.rowKey]
          return (
            <div key={row.rowKey} className={`field-card${err ? ' has-error' : ''}`}>
              <div className="field-card-head">
                <div className="field-card-title">
                  <span className="field-card-num">{isSubField ? `Col ${index + 1}` : `#${index + 1}`}</span>
                  <strong>{row.label.trim() || (isSubField ? 'Untitled column' : 'Untitled field')}</strong>
                  {row.key && <span className="chip subtle mono">{row.key}</span>}
                  <span className="chip subtle">{fieldTypeLabel(row.type)}</span>
                  {row.required && <span className="badge open">Required</span>}
                  {!isSubField && row.category && <span className="chip subtle">{categoryLabel(row.category)}</span>}
                </div>
                <div className="row-actions" style={{ margin: 0 }}>
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={() => move(index, -1)}
                    disabled={index === 0}
                    aria-label="Move up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={() => move(index, 1)}
                    disabled={index === rows.length - 1}
                    aria-label="Move down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn secondary small-btn danger-outline"
                    onClick={() => remove(row.rowKey)}
                    aria-label="Remove field"
                  >
                    Remove
                  </button>
                </div>
              </div>

              <div className="field-card-grid">
                <div>
                  <label className="field-card-meta" htmlFor={`${uid}_${row.rowKey}_label`}>
                    {isSubField ? 'Column name *' : 'Label *'}
                  </label>
                  <input
                    id={`${uid}_${row.rowKey}_label`}
                    value={row.label}
                    onChange={(e) => setLabel(row, e.target.value)}
                    placeholder={isSubField ? 'e.g. Problem type' : 'e.g. Site address'}
                    maxLength={120}
                  />
                </div>
                <div>
                  <label className="field-card-meta" htmlFor={`${uid}_${row.rowKey}_key`}>Key</label>
                  <input
                    id={`${uid}_${row.rowKey}_key`}
                    className="mono-input"
                    value={row.key}
                    onChange={(e) => update(row.rowKey, { key: e.target.value, keyEdited: true })}
                    placeholder="site_address"
                    maxLength={64}
                  />
                </div>
                <div>
                  <label className="field-card-meta" htmlFor={`${uid}_${row.rowKey}_type`}>Type</label>
                  <select
                    id={`${uid}_${row.rowKey}_type`}
                    value={row.type}
                    onChange={(e) => update(row.rowKey, { type: e.target.value })}
                  >
                    {typeChoices.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {CHOICE_TYPES.includes(row.type) && (
                <div className="field-card-options">
                  <label className="field-card-meta" htmlFor={`${uid}_${row.rowKey}_opts`}>Options (comma-separated)</label>
                  <input
                    id={`${uid}_${row.rowKey}_opts`}
                    value={row.options}
                    onChange={(e) => update(row.rowKey, { options: e.target.value })}
                    placeholder="Foundation, Walls, Roof"
                  />
                </div>
              )}

              <div className="field-card-more">
                <div>
                  <label className="field-card-meta" htmlFor={`${uid}_${row.rowKey}_help`}>Help text (optional)</label>
                  <input
                    id={`${uid}_${row.rowKey}_help`}
                    value={row.help}
                    onChange={(e) => update(row.rowKey, { help: e.target.value })}
                    placeholder="Short helper hint shown below the input"
                    maxLength={500}
                  />
                </div>
                {!isSubField && categories.length > 0 && (
                  <div>
                    <label className="field-card-meta" htmlFor={`${uid}_${row.rowKey}_cat`}>Section</label>
                    <select
                      id={`${uid}_${row.rowKey}_cat`}
                      value={row.category || ''}
                      onChange={(e) => update(row.rowKey, { category: e.target.value })}
                    >
                      <option value="">More details (default)</option>
                      {categories.filter((c) => c.key).map((c) => (
                        <option key={c.catKey || c.key} value={c.key}>{c.label || c.key}</option>
                      ))}
                    </select>
                  </div>
                )}
                <RuleEditor
                  id={`${uid}_${row.rowKey}_rule`}
                  row={row}
                  inputs={ruleProps.inputs}
                  optionsByInput={ruleProps.optionsByInput}
                  onUpdate={(patch) => update(row.rowKey, patch)}
                />
              </div>

              <div className="field-card-footer">
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={row.required}
                    onChange={(e) => update(row.rowKey, { required: e.target.checked })}
                  />
                  Required field
                </label>
                {!isSubField && row.type === 'entries' && (
                  <label className="inline-check small">
                    <input
                      type="checkbox"
                      checked={Boolean(row.allowCustomFields)}
                      onChange={(e) => update(row.rowKey, { allowCustomFields: e.target.checked })}
                    />
                    Allow assignee custom fields per row
                  </label>
                )}
              </div>

              {!isSubField && row.type === 'entries' && (
                <div className="subpanel" style={{ marginTop: 12, marginBottom: 4 }}>
                  <div className="subpanel-head">
                    <div className="subpanel-title">Columns inside each entry</div>
                  </div>
                  <FieldRowsEditor
                    rows={row.subRows || []}
                    onChange={(subRows) => update(row.rowKey, { subRows })}
                    errors={errors}
                    inputs={inputs}
                    optionsByInput={optionsByInput}
                    isSubField
                    outerRows={rows}
                  />
                </div>
              )}

              {err && <div className="field-error small" style={{ marginTop: 8 }}>{err}</div>}
            </div>
          )
        })}
      </div>
      <button
        type="button"
        className="btn secondary small-btn"
        onClick={() => onChange([...rows, blankRow()])}
        style={{ marginTop: 12 }}
      >
        {isSubField ? '+ Add column field' : '+ Add field'}
      </button>
    </>
  )
}

function RuleEditor({ id, row, inputs, optionsByInput, onUpdate }) {
  const known = inputs.some((input) => input.key === row.ruleInput)
  const toggle = (value, on) =>
    onUpdate({ ruleValues: on ? [...row.ruleValues, value] : row.ruleValues.filter((v) => v !== value) })

  return (
    <div>
      <label className="field-card-meta" htmlFor={id}>Display condition</label>
      <select
        id={id}
        value={row.ruleInput}
        onChange={(e) => onUpdate({ ruleInput: e.target.value, ruleValues: [] })}
        disabled={!inputs.length && !row.ruleInput}
      >
        <option value="">Show always</option>
        {inputs.map((input) => (
          <option key={input.key} value={input.key}>
            Show only when {input.label} is…
          </option>
        ))}
        {row.ruleInput && !known && <option value={row.ruleInput}>Show only when {row.ruleInput} is…</option>}
      </select>
      {row.ruleInput && (
        <div className="field-rule-values">
          {ruleChoices(row, optionsByInput).map((choice) => {
            const checked = row.ruleValues.includes(choice.value)
            return (
              <label key={choice.value} className={`inline-check choice-chip${checked ? ' is-selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => toggle(choice.value, e.target.checked)}
                />
                {choice.label}
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ruleChoices(row, optionsByInput) {
  const options = optionsByInput[row.ruleInput] || []
  const listed = new Set(options.map((o) => o.value))
  const missing = row.ruleValues
    .filter((value) => !listed.has(value))
    .map((value) => ({ value, label: `${value} (no longer listed)` }))
  return [...options, ...missing]
}
