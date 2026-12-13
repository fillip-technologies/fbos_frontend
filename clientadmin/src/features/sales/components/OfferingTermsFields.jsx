import { journeyApi } from '@/features/journey/api.js'
import { BILL_TIMING_LABELS, FEE_TYPE_LABELS, PERIOD_LABELS, publishedVersion, repeatingTasksOf } from '@/features/sales/sellingTerms.js'
import { useLookup } from '@/shared/api/useQuery.js'

// How an ongoing (recurring) offering is sold: billing period and timing, part months, minimum
// term, notice, the kind of fee, and what one period includes. Quotations copy these when a line
// is added; changing them later changes no quotation already made.
// An inclusion can be counted by one of the template's repeating tasks ("9 of 12 posts done").
export default function OfferingTermsFields({ orgId, terms, setTerms, templateCode, fieldErrors = {} }) {
  const set = (k, v) => setTerms({ ...terms, [k]: v })
  const setInclusion = (index, changes) => set('inclusions', terms.inclusions.map((row, i) => (i === index ? { ...row, ...changes } : row)))
  const { data: versions } = useLookup(
    ['project-template-versions', orgId, templateCode],
    ({ signal }) => journeyApi.projectTemplateVersions(orgId, templateCode, { signal }),
    { enabled: Boolean(orgId && templateCode) }
  )
  const tasks = templateCode ? repeatingTasksOf(publishedVersion(versions)?.structure) : []
  const period = PERIOD_LABELS[terms.billing_period] || 'month'

  return (
    <fieldset className="inline-panel" style={{ margin: '0 0 12px' }}>
      <legend>Ongoing work</legend>
      <div className="grid-3">
        <div className="field">
          <label htmlFor="off-period">Billed every</label>
          <select id="off-period" value={terms.billing_period} onChange={(e) => set('billing_period', e.target.value)}>
            {Object.entries(PERIOD_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="off-timing">Billed</label>
          <select id="off-timing" value={terms.bill_timing} onChange={(e) => set('bill_timing', e.target.value)}>
            {Object.entries(BILL_TIMING_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="inline-check" style={{ marginTop: 24 }}>
            <input type="checkbox" checked={terms.prorate_first_period} onChange={(e) => set('prorate_first_period', e.target.checked)} />
            Bill a part first {period} for its days
          </label>
        </div>
        <div className="field">
          <label htmlFor="off-minimum">Minimum term ({period}s)</label>
          <input id="off-minimum" inputMode="numeric" value={terms.minimum_term_periods} onChange={(e) => set('minimum_term_periods', e.target.value)} placeholder="None" />
          <div className="hint">Shown on the quotation; the deal’s value counts the fee this many times.</div>
          {fieldErrors.minimum_term_periods && <div className="field-error">{fieldErrors.minimum_term_periods}</div>}
        </div>
        <div className="field">
          <label htmlFor="off-notice">Notice to end (days)</label>
          <input id="off-notice" inputMode="numeric" value={terms.notice_days} onChange={(e) => set('notice_days', e.target.value)} placeholder="None" />
        </div>
        <div className="field">
          <label htmlFor="off-fee-type">Fee</label>
          <select id="off-fee-type" value={terms.fee_type} onChange={(e) => set('fee_type', e.target.value)}>
            {Object.entries(FEE_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {terms.fee_type === 'spend_rebill' && <div className="hint">The client’s ad spend we pay, billed on as spent. Give it its own tax category.</div>}
        </div>
        {terms.fee_type === 'percent_of_spend' && (
          <>
            <div className="field">
              <label htmlFor="off-fee-percent">Percentage of ad spend *</label>
              <input id="off-fee-percent" inputMode="decimal" value={terms.fee_percent} onChange={(e) => set('fee_percent', e.target.value)} />
              {fieldErrors.fee_percent && <div className="field-error">{fieldErrors.fee_percent}</div>}
            </div>
            <div className="field">
              <label htmlFor="off-minimum-fee">At least (per {period})</label>
              <input id="off-minimum-fee" inputMode="decimal" value={terms.minimum_fee} onChange={(e) => set('minimum_fee', e.target.value)} placeholder="No minimum" />
            </div>
          </>
        )}
      </div>

      <div className="field" style={{ marginBottom: 0 }}>
        <label>Each {period} includes</label>
        {terms.inclusions.map((row, index) => (
          <div key={index} className="row-actions" style={{ marginBottom: 6, flexWrap: 'wrap' }}>
            <input aria-label="How many" inputMode="numeric" style={{ width: 70 }} placeholder="Qty" value={row.quantity} onChange={(e) => setInclusion(index, { quantity: e.target.value })} />
            <input aria-label="What" maxLength={120} style={{ flex: '1 1 200px' }} placeholder="e.g. Instagram posts" value={row.label} onChange={(e) => setInclusion(index, { label: e.target.value })} />
            <select aria-label={`Counted by (${row.label || 'inclusion'})`} value={row.task_key} onChange={(e) => setInclusion(index, { task_key: e.target.value })}>
              <option value="">Only printed</option>
              {row.task_key && !tasks.some((t) => t.key === row.task_key) && <option value={row.task_key}>Task “{row.task_key}”</option>}
              {tasks.map((t) => <option key={t.key} value={t.key}>Counted by: {t.label}</option>)}
            </select>
            <button type="button" className="btn secondary small-btn" onClick={() => set('inclusions', terms.inclusions.filter((_, i) => i !== index))}>Remove</button>
          </div>
        ))}
        <button type="button" className="btn secondary small-btn" onClick={() => set('inclusions', [...terms.inclusions, { label: '', quantity: '', task_key: '' }])}>
          + Add what it includes
        </button>
        <div className="hint">
          {templateCode
            ? tasks.length
              ? 'Link an inclusion to a repeating task of the project template to count it each month on the project.'
              : 'The project template has no repeating tasks, so inclusions are only printed. Add repeating tasks in Project templates to count them.'
            : 'Choose a project template to count inclusions by its repeating tasks; otherwise they are only printed.'}
        </div>
      </div>
    </fieldset>
  )
}
