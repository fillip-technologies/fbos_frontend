import { useId, useLayoutEffect, useRef } from 'react'
import {
  CUSTOM_FIELD_TYPES,
  formatFieldValue,
  isEmpty,
} from '@/shared/utils/customFields.js'

const INPUT_TYPES = {
  url: 'url',
  email: 'email',
  phone: 'tel',
  date: 'date',
  datetime: 'datetime-local',
  number: 'number',
  integer: 'number',
}
const PLACEHOLDERS = {
  url: 'https://…',
  email: 'name@company.com',
  phone: '+91 98765 43210',
}

// A text box one line high that grows with what is typed: Enter starts a new line, and long text wraps
// instead of running out of sight.
function GrowingText({ id, className, value, onChange, placeholder }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const fit = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
    }
    fit()
    // Wrapping changes with the box's width, so fit again when the form is resized.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    observer?.observe(el)
    return () => observer?.disconnect()
  }, [value])
  return (
    <textarea
      ref={ref}
      id={id}
      className={`grow-text${className ? ` ${className}` : ''}`}
      rows={1}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

// Single scalar value control shared across configured fields, entry columns, and ad-hoc custom fields.
// `multiline`: a Text value may run to more lines (ad-hoc custom fields).
export function ScalarFieldInput({ id, field, value, onChange, invalid, multiline = false }) {
  const className = invalid ? 'invalid' : undefined
  if (multiline && field.type === 'text') {
    return <GrowingText id={id} className={className} value={value} onChange={onChange} placeholder="Press Enter for a new line" />
  }
  if (field.type === 'long_text') {
    return (
      <textarea
        id={id}
        className={className}
        rows={3}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  if (field.type === 'boolean') {
    return (
      <label className="boolean-toggle" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>{value ? 'Yes' : 'No'}</span>
      </label>
    )
  }
  if (field.type === 'choice') {
    return (
      <select id={id} className={className} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose an option…</option>
        {(field.options || []).map((option) => (
          <option key={option} value={option}>
            {option.replace(/_/g, ' ')}
          </option>
        ))}
      </select>
    )
  }
  if (field.type === 'multi_choice') {
    const chosen = new Set(Array.isArray(value) ? value : [])
    const toggle = (option) => {
      const next = new Set(chosen)
      if (next.has(option)) next.delete(option)
      else next.add(option)
      onChange((field.options || []).filter((o) => next.has(o)))
    }
    return (
      <div id={id} className="chips" role="group">
        {(field.options || []).map((option) => {
          const checked = chosen.has(option)
          return (
            <label key={option} className={`inline-check choice-chip${checked ? ' is-selected' : ''}`}>
              <input type="checkbox" checked={checked} onChange={() => toggle(option)} />
              {option.replace(/_/g, ' ')}
            </label>
          )
        })}
      </div>
    )
  }
  return (
    <input
      id={id}
      className={className}
      type={INPUT_TYPES[field.type] || 'text'}
      step={field.type === 'integer' ? 1 : field.type === 'number' ? 'any' : undefined}
      placeholder={PLACEHOLDERS[field.type]}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

// Clickable rendering for URL, email, phone, and formatted text for everything else.
export function FormattedFieldValue({ field, value }) {
  if (isEmpty(value)) return '—'
  if (field?.type === 'url') {
    return (
      <a href={value} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
        {value}
      </a>
    )
  }
  if (field?.type === 'email') {
    return (
      <a href={`mailto:${value}`} onClick={(e) => e.stopPropagation()}>
        {value}
      </a>
    )
  }
  if (field?.type === 'phone') {
    return (
      <a href={`tel:${String(value).replace(/[^+0-9]/g, '')}`} onClick={(e) => e.stopPropagation()}>
        {value}
      </a>
    )
  }
  if (field?.type === 'multi_choice' && Array.isArray(value)) {
    return (
      <span className="chips" style={{ margin: 0 }}>
        {value.map((v) => (
          <span key={v} className="chip subtle cf-pill">{String(v).replace(/_/g, ' ')}</span>
        ))}
      </span>
    )
  }
  return <span style={{ whiteSpace: 'pre-wrap' }}>{formatFieldValue(field, value)}</span>
}

export function CustomFieldsEditor({
  items = [],
  onChange,
  errors = {},
  errorPrefix = 'custom_fields',
  title = 'Custom fields',
  addLabel = '+ Add custom field',
}) {
  const uid = useId()

  function updateItem(idx, patch) {
    const next = items.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    onChange(next)
  }

  function changeType(idx, nextType) {
    const cur = items[idx] || {}
    const wasBool = cur.type === 'boolean'
    const isBool = nextType === 'boolean'
    const value = isBool ? Boolean(cur.value) : wasBool ? '' : (cur.value ?? '')
    updateItem(idx, { type: nextType, value })
  }

  function addItem() {
    onChange([...items, { name: '', type: 'text', value: '' }])
  }

  function removeItem(idx) {
    onChange(items.filter((_, i) => i !== idx))
  }

  return (
    <div className="dyn-cf-block">
      <div className="dyn-cf-head">
        <span className="dyn-cf-title">{title}</span>
        <button type="button" className="btn secondary small-btn" onClick={addItem}>
          {addLabel}
        </button>
      </div>
      {items.length > 0 && (
        <div className="dyn-cf-list">
          {items.map((item, idx) => {
            const nameErr = errors[`${errorPrefix}.${idx}.name`]
            const valErr = errors[`${errorPrefix}.${idx}.value`]
            const type = item?.type || 'text'
            const isWide = type === 'long_text'
            const valueField = (
              <div className={`field${isWide ? ' span-all' : ''}`}>
                <label htmlFor={`${uid}_${idx}_val`}>Value</label>
                <ScalarFieldInput
                  id={`${uid}_${idx}_val`}
                  field={{ type, options: [] }}
                  value={item?.value}
                  onChange={(val) => updateItem(idx, { value: val })}
                  invalid={Boolean(valErr)}
                  multiline
                />
                {valErr && <div className="field-error">{valErr}</div>}
              </div>
            )
            const removeBtn = (
              <div className="dyn-cf-remove">
                <button
                  type="button"
                  className="btn secondary small-btn danger-outline"
                  aria-label={`Remove custom field ${item?.name || idx + 1}`}
                  onClick={() => removeItem(idx)}
                >
                  Remove
                </button>
              </div>
            )
            return (
              <div key={idx} className={`dyn-cf-row${isWide ? ' is-wide' : ''}`}>
                <div className="field">
                  <label htmlFor={`${uid}_${idx}_name`}>Field name *</label>
                  <input
                    id={`${uid}_${idx}_name`}
                    className={nameErr ? 'invalid' : undefined}
                    maxLength={120}
                    placeholder="e.g. Canonical URL"
                    value={item?.name ?? ''}
                    onChange={(e) => updateItem(idx, { name: e.target.value })}
                  />
                  {nameErr && <div className="field-error">{nameErr}</div>}
                </div>
                <div className="field">
                  <label htmlFor={`${uid}_${idx}_type`}>Type</label>
                  <select
                    id={`${uid}_${idx}_type`}
                    value={type}
                    onChange={(e) => changeType(idx, e.target.value)}
                  >
                    {CUSTOM_FIELD_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                {isWide ? (
                  <>
                    {removeBtn}
                    {valueField}
                  </>
                ) : (
                  <>
                    {valueField}
                    {removeBtn}
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function CustomFieldsList({ items = [] }) {
  if (!Array.isArray(items) || !items.length) return null
  return (
    <div className="details-grid">
      {items.map((item, idx) => (
        <div key={`${item.name}-${idx}`}>
          <div className="detail-label">{item.name}</div>
          <div className="detail-value">
            <FormattedFieldValue field={{ type: item.type || 'text' }} value={item.value} />
          </div>
        </div>
      ))}
    </div>
  )
}

const SUGGESTED_ENTRY_TYPES = ['Technical', 'On-page', 'Content', 'Backlinks', 'Performance', 'General']

export function CustomEntriesEditor({
  items = [],
  onChange,
  errors = {},
  errorPrefix = 'custom_entries',
}) {
  const uid = useId()
  const listId = `${uid}_entry_types`

  function updateEntry(idx, patch) {
    onChange(items.map((entry, i) => (i === idx ? { ...entry, ...patch } : entry)))
  }

  function addEntry() {
    onChange([
      ...items,
      { entry_type: '', title: '', custom_fields: [{ name: '', type: 'text', value: '' }] },
    ])
  }

  function removeEntry(idx) {
    onChange(items.filter((_, i) => i !== idx))
  }

  return (
    <div className="dyn-entries-block">
      <datalist id={listId}>
        {SUGGESTED_ENTRY_TYPES.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <div className="dyn-cf-head">
        <span className="dyn-cf-title">Additional findings / entries</span>
        <button type="button" className="btn secondary small-btn" onClick={addEntry}>
          + Add entry
        </button>
      </div>
      {items.length > 0 && (
        <div className="dyn-entries-list">
          {items.map((entry, idx) => {
            const rowErr = errors[`${errorPrefix}.${idx}`]
            return (
              <div key={idx} className="dyn-entry-card">
                <div className="dyn-entry-head">
                  <span className="chip subtle">Entry #{idx + 1}</span>
                  <button
                    type="button"
                    className="link-btn danger"
                    onClick={() => removeEntry(idx)}
                  >
                    Remove entry
                  </button>
                </div>
                <div className="task-fields">
                  <div className="field">
                    <label htmlFor={`${uid}_${idx}_type`}>Category / type</label>
                    <input
                      id={`${uid}_${idx}_type`}
                      list={listId}
                      maxLength={120}
                      placeholder="e.g. Technical, On-page, Backlinks"
                      value={entry?.entry_type ?? ''}
                      onChange={(e) => updateEntry(idx, { entry_type: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`${uid}_${idx}_title`}>Title / summary</label>
                    <input
                      id={`${uid}_${idx}_title`}
                      maxLength={255}
                      placeholder="Short summary of this entry"
                      value={entry?.title ?? ''}
                      onChange={(e) => updateEntry(idx, { title: e.target.value })}
                    />
                  </div>
                </div>
                {rowErr && <div className="field-error" style={{ marginBottom: 8 }}>{rowErr}</div>}
                <CustomFieldsEditor
                  items={entry?.custom_fields || []}
                  onChange={(cf) => updateEntry(idx, { custom_fields: cf })}
                  errors={errors}
                  errorPrefix={`${errorPrefix}.${idx}.custom_fields`}
                  title="Fields in this entry"
                  addLabel="+ Add field"
                />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function CustomEntriesList({ items = [] }) {
  if (!Array.isArray(items) || !items.length) return null
  return (
    <div className="dyn-entries-view">
      {items.map((entry, idx) => (
        <div key={idx} className="dyn-entry-view-card">
          <div className="dyn-entry-view-head">
            {entry.entry_type && <span className="chip subtle">{entry.entry_type}</span>}
            <strong>{entry.title || `Entry #${idx + 1}`}</strong>
          </div>
          <CustomFieldsList items={entry.custom_fields} />
        </div>
      ))}
    </div>
  )
}
