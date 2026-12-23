import { METHODS } from '@/features/money/filing.js'

/** The method, life or rate and salvage value; shared with "make fixed asset" on a bill. */
export default function AssetTermsFields({ form, set, fields }) {
  const byLife = form.method === 'slm' && form.basis !== 'rate'
  return (
    <div className="grid-2">
      <div className="field">
        <label htmlFor="fa-method">Method</label>
        <select id="fa-method" value={form.method} onChange={set('method')}>
          {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </div>
      {form.method === 'slm' && (
        <div className="field">
          <label htmlFor="fa-basis">Set by</label>
          <select id="fa-basis" value={form.basis} onChange={set('basis')}>
            <option value="life">Useful life</option>
            <option value="rate">Rate a year</option>
          </select>
        </div>
      )}
      {byLife ? (
        <div className="field">
          <label htmlFor="fa-life">Life in months</label>
          <input id="fa-life" type="number" min="1" max="1200" value={form.life} onChange={set('life')} required />
          {fields.life_months && <div className="field-error">{fields.life_months}</div>}
        </div>
      ) : (
        <div className="field">
          <label htmlFor="fa-rate">Rate a year (%)</label>
          <input id="fa-rate" type="number" min="0.01" max="100" step="0.01" value={form.rate} onChange={set('rate')} required />
          {fields.rate_percent && <div className="field-error">{fields.rate_percent}</div>}
        </div>
      )}
      <div className="field">
        <label htmlFor="fa-salvage">Value left at the end (optional)</label>
        <input id="fa-salvage" type="number" min="0" step="0.01" value={form.salvage} onChange={set('salvage')} placeholder="0" />
        {fields.salvage_value && <div className="field-error">{fields.salvage_value}</div>}
      </div>
    </div>
  )
}
