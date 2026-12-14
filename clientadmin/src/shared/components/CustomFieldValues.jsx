import { CustomFieldsList, FormattedFieldValue } from '@/shared/components/DynamicFieldsEditors.jsx'
import { isEmpty, isShown, isSubFieldShown } from '@/shared/utils/customFields.js'

// A record's custom field values as label / value pairs, in the form's order. Fields without
// a value or hidden by `show_when` are left out; with none at all this shows nothing.
export default function CustomFieldValues({ fields, attributes, context = null }) {
  const filled = fields.filter(
    (field) => isShown(field, attributes, context) && !isEmpty(attributes?.[field.key])
  )
  if (!filled.length) return null
  const scalarFields = filled.filter((f) => f.type !== 'entries')
  const entriesFields = filled.filter((f) => f.type === 'entries')

  return (
    <>
      {scalarFields.length > 0 && (
        <div className="details-grid">
          {scalarFields.map((field) => {
            const wide = field.type === 'long_text' || field.type === 'multi_choice'
            return (
              <div key={field.key} className={wide ? 'span-all' : undefined}>
                <div className="detail-label">{field.label}</div>
                <div className="detail-value">
                  <FormattedFieldValue field={field} value={attributes[field.key]} />
                </div>
              </div>
            )
          })}
        </div>
      )}
      {entriesFields.map((field) => (
        <EntriesValues
          key={field.key}
          field={field}
          rows={attributes[field.key]}
          taskAttributes={attributes}
          context={context}
        />
      ))}
    </>
  )
}

function EntriesValues({ field, rows, taskAttributes, context }) {
  if (!Array.isArray(rows) || !rows.length) return null
  const subFields = field.fields || []
  const subKeys = new Set(subFields.map((sf) => sf.key))
  return (
    <div className="dyn-entries-view">
      <div className="detail-label" style={{ marginBottom: 6 }}>
        {field.label} ({rows.length})
      </div>
      {rows.map((row, idx) => {
        const visibleSubs = subFields.filter(
          (sf) => isSubFieldShown(sf, row, subKeys, taskAttributes, context) && !isEmpty(row?.[sf.key])
        )
        const extraCF = Array.isArray(row?.custom_fields) ? row.custom_fields : []
        return (
          <div key={idx} className="dyn-entry-view-card">
            <div className="dyn-entry-view-head">
              <span className="chip subtle">Item #{idx + 1}</span>
            </div>
            {visibleSubs.length > 0 && (
              <div className="details-grid">
                {visibleSubs.map((sf) => {
                  const wide = sf.type === 'long_text' || sf.type === 'multi_choice'
                  return (
                    <div key={sf.key} className={wide ? 'span-all' : undefined}>
                      <div className="detail-label">{sf.label}</div>
                      <div className="detail-value">
                        <FormattedFieldValue field={sf} value={row[sf.key]} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {extraCF.length > 0 && (
              <div style={{ marginTop: visibleSubs.length ? 10 : 0 }}>
                <CustomFieldsList items={extraCF} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
