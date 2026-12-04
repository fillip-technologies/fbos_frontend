import { CustomFieldsEditor, ScalarFieldInput } from '@/shared/components/DynamicFieldsEditors.jsx'
import { isShown, isSubFieldShown } from '@/shared/utils/customFields.js'

// The inputs for a record's extra fields: a task type's own fields or a form's custom fields
// (shared/utils/customFields.js has the types). `values` is form state keyed by field key;
// `stage` marks which fields are required ('create': needed to save, 'submit': also needed
// before a task is submitted).
export default function CustomFieldInputs({
  fields,
  values,
  onChange,
  errors = {},
  stage = 'create',
  idPrefix = 'attr',
  context = null,
}) {
  const shown = fields.filter((field) => isShown(field, values, context))
  if (!shown.length) return null
  const set = (key, value) => onChange({ ...values, [key]: value })
  return (
    <div className="task-fields">
      {shown.map((field) => {
        const id = `${idPrefix}_${field.key}`
        const required = field.required || (stage === 'submit' && field.required_on_submit)
        if (field.type === 'entries') {
          return (
            <EntriesInput
              key={field.key}
              field={field}
              rows={Array.isArray(values[field.key]) ? values[field.key] : []}
              onChange={(nextRows) => set(field.key, nextRows)}
              errors={errors}
              stage={stage}
              required={required}
              idPrefix={id}
              taskValues={values}
              context={context}
            />
          )
        }
        return (
          <FieldCell
            key={field.key}
            id={id}
            field={field}
            value={values[field.key]}
            onChange={(value) => set(field.key, value)}
            error={errors[field.key]}
            required={required}
          />
        )
      })}
    </div>
  )
}

function FieldCell({ id, field, value, onChange, error, required }) {
  const wide = field.type === 'long_text' || field.type === 'multi_choice'
  return (
    <div className={`field${wide ? ' span-all' : ''}`}>
      {field.type === 'boolean' ? (
        <label className="inline-check" htmlFor={id} style={{ fontWeight: 600, fontSize: 13 }}>
          <input
            id={id}
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
          />
          {field.label}
          {required ? ' *' : ''}
        </label>
      ) : (
        <>
          <label htmlFor={id}>
            {field.label}
            {required ? ' *' : ''}
            {field.custom && <span className="muted" style={{ fontWeight: 400 }}> · company field</span>}
          </label>
          <ScalarFieldInput
            id={id}
            field={field}
            value={value}
            onChange={onChange}
            invalid={Boolean(error)}
          />
        </>
      )}
      {field.help && <div className="hint">{field.help}</div>}
      {error && <div className="field-error">{error}</div>}
    </div>
  )
}

function EntriesInput({ field, rows, onChange, errors, stage, required, idPrefix, taskValues, context }) {
  const subFields = field.fields || []
  const subKeys = new Set(subFields.map((sf) => sf.key))

  function addRow() {
    onChange([...rows, {}])
  }

  function removeRow(idx) {
    onChange(rows.filter((_, i) => i !== idx))
  }

  function updateRow(idx, patch) {
    onChange(rows.map((row, i) => (i === idx ? { ...row, ...patch } : row)))
  }

  return (
    <div className="field span-all dyn-entries-block">
      <div className="dyn-cf-head">
        <span>
          <strong style={{ fontSize: 13 }}>
            {field.label}
            {required ? ' *' : ''}
          </strong>
          {field.custom && <span className="muted small"> · company field</span>}
        </span>
        <button type="button" className="btn secondary small-btn" onClick={addRow}>
          + Add item
        </button>
      </div>
      {field.help && <div className="hint" style={{ marginBottom: 8 }}>{field.help}</div>}
      {errors[field.key] && <div className="field-error" style={{ marginBottom: 8 }}>{errors[field.key]}</div>}
      {rows.length > 0 && (
        <div className="dyn-entries-list">
          {rows.map((row, idx) => {
            const visibleSubs = subFields.filter((sf) => isSubFieldShown(sf, row, subKeys, taskValues, context))
            return (
              <div key={idx} className="dyn-entry-card">
                <div className="dyn-entry-head">
                  <span className="chip subtle">Item #{idx + 1}</span>
                  <button type="button" className="link-btn danger" onClick={() => removeRow(idx)}>
                    Remove
                  </button>
                </div>
                <div className="task-fields">
                  {visibleSubs.map((sf) => {
                    const subRequired = sf.required || (stage === 'submit' && sf.required_on_submit)
                    return (
                      <FieldCell
                        key={sf.key}
                        id={`${idPrefix}_${idx}_${sf.key}`}
                        field={sf}
                        value={row?.[sf.key]}
                        onChange={(val) => updateRow(idx, { [sf.key]: val })}
                        error={errors[`${field.key}.${idx}.${sf.key}`]}
                        required={subRequired}
                      />
                    )
                  })}
                </div>
                {field.allow_custom_fields && (
                  <CustomFieldsEditor
                    items={Array.isArray(row?.custom_fields) ? row.custom_fields : []}
                    onChange={(cf) => updateRow(idx, { custom_fields: cf })}
                    errors={errors}
                    errorPrefix={`${field.key}.${idx}.custom_fields`}
                    title="Custom fields for this item"
                    addLabel="+ Add custom field"
                  />
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
