import { quotationAmcHint } from '@/features/amc/utils.js'
import { formatMoney } from '@/features/customers/utils.js'
import { estimateRowsSubtotal } from '@/features/sales/utils.js'
import TaxCategorySelect from '@/features/tax/components/TaxCategorySelect.jsx'
import { useTaxCategories } from '@/features/tax/useTaxConfig.js'

export const newItem = () => ({ offering_id: '', description: '', quantity: '1', unit_price: '', discount_pct: '0', tax_category_code: '' })

export const itemToRow = (i) => ({
  offering_id: i.offering_id,
  description: i.description || '',
  quantity: String(i.quantity),
  unit_price: String(Number(i.unit_price.amount)),
  discount_pct: String(i.discount_pct ?? 0),
  tax_category_code: i.tax_category_code || '',
})

// Request items. A blank unit price means the offering's list price; a blank tax, the offering's
// default tax, else the company default. A proposal's have no discount and no tax.
export function rowsToItems(rows, offerings, { forProposal = false } = {}) {
  return rows.map((r) => {
    const offering = offerings.find((o) => o.id === r.offering_id)
    const item = { offering_id: r.offering_id, quantity: Number(r.quantity) }
    if (!forProposal) item.discount_pct = Number(r.discount_pct || 0)
    if (!forProposal && r.tax_category_code) item.tax_category_code = r.tax_category_code
    if (r.description.trim()) item.description = r.description.trim()
    if (r.unit_price !== '') item.unit_price = { amount: Number(r.unit_price), currency: offering?.list_price.currency || 'INR' }
    return item
  })
}

// Line items of a draft quotation: offering, quantity, price and discount per line.
// Taxes and totals are worked out by the backend when saved. A proposal's services
// (`forProposal`) have no discount, and need not have any line at all.
export default function QuotationItemsEditor({ rows, setRows, offerings, orgId, forProposal = false }) {
  const showDiscount = !forProposal
  const showTax = !forProposal
  const { categories } = useTaxCategories(orgId, { enabled: showTax })
  const update = (index, k, v) => setRows(rows.map((r, i) => (i === index ? { ...r, [k]: v } : r)))
  const active = offerings.filter((o) => o.status === 'active')
  const estimate = estimateRowsSubtotal(rows, offerings, { forProposal })

  if (!offerings.length) {
    return <p className="muted">There are no offerings to quote yet. Add them on the Offerings page first.</p>
  }

  if (rows.length === 0) {
    return (
      <div className="empty-note">
        <p style={{ margin: '0 0 10px' }}>No service lines added yet.</p>
        <button type="button" className="btn secondary small-btn" onClick={() => setRows([newItem()])}>
          + Add service line
        </button>
      </div>
    )
  }

  return (
    <div className="line-editor">
      <table>
        <thead>
          <tr>
            <th>Offering</th>
            <th>Description</th>
            <th style={{ width: 90 }}>Qty</th>
            <th style={{ width: 135 }}>Unit price</th>
            {showDiscount && <th style={{ width: 90 }}>Disc. %</th>}
            {showTax && <th style={{ width: 165 }}>Tax</th>}
            <th style={{ width: 115, textAlign: 'right' }}>Line total</th>
            <th style={{ width: 44 }} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, index) => {
            const offering = offerings.find((o) => o.id === r.offering_id)
            const lineEstimate = estimate.lines[index]
            return (
              <tr key={index} style={{ cursor: 'default' }}>
                <td>
                  <select
                    required
                    aria-label="Offering"
                    value={r.offering_id}
                    onChange={(e) => update(index, 'offering_id', e.target.value)}
                  >
                    <option value="">Select offering…</option>
                    {(offering && offering.status !== 'active' ? [offering, ...active] : active).map((o) => (
                      <option key={o.id} value={o.id}>{o.name} ({o.code})</option>
                    ))}
                  </select>
                  {offering && (
                    <div className="muted small" style={{ marginTop: 4 }}>
                      {formatMoney(offering.list_price)} / {offering.billing_model === 'recurring' ? offering.billing_period || 'month' : offering.unit}
                      {offering.billing_model === 'recurring' && offering.minimum_term_periods ? `, min ${offering.minimum_term_periods} × ${offering.billing_period || 'month'}` : ''}
                      {offering.gst_rate != null && `, default GST ${offering.gst_rate}%`}
                    </div>
                  )}
                  {quotationAmcHint(offering) && (
                    <div className="muted small" style={{ marginTop: 2 }}>{quotationAmcHint(offering)}</div>
                  )}
                </td>
                <td>
                  <input
                    aria-label="Description"
                    placeholder="Optional line note"
                    value={r.description}
                    onChange={(e) => update(index, 'description', e.target.value)}
                  />
                </td>
                <td>
                  <input
                    aria-label="Quantity"
                    type="number"
                    required
                    min="0.0001"
                    step="any"
                    value={r.quantity}
                    onChange={(e) => update(index, 'quantity', e.target.value)}
                  />
                </td>
                <td>
                  <input
                    aria-label="Unit price"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder={offering ? String(Number(offering.list_price.amount)) : 'List price'}
                    value={r.unit_price}
                    onChange={(e) => update(index, 'unit_price', e.target.value)}
                  />
                </td>
                {showDiscount && <td>
                  <input
                    aria-label="Discount percent"
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={r.discount_pct}
                    onChange={(e) => update(index, 'discount_pct', e.target.value)}
                  />
                </td>}
                {showTax && <td>
                  <TaxCategorySelect
                    aria-label="Tax"
                    blankLabel={offering?.tax_category_code ? "Offering's default" : 'Company default'}
                    categories={categories}
                    value={r.tax_category_code || ''}
                    onChange={(v) => update(index, 'tax_category_code', v)}
                  />
                </td>}
                <td className="line-editor-amount">
                  {lineEstimate ? formatMoney(lineEstimate) : <span className="muted">—</span>}
                </td>
                <td>
                  {(rows.length > 1 || forProposal) && (
                    <button
                      type="button"
                      className="btn secondary small-btn line-editor-remove"
                      aria-label="Remove line"
                      title="Remove line"
                      onClick={() => setRows(rows.filter((_, i) => i !== index))}
                    >
                      ✕
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="line-editor-foot">
        <button type="button" className="btn secondary small-btn" onClick={() => setRows([...rows, newItem()])}>
          + Add line
        </button>
        {estimate.lineCount > 0 && (
          <div className="line-editor-total">
            Estimated subtotal (before tax):
            <strong>{formatMoney({ amount: estimate.total, currency: estimate.currency })}</strong>
          </div>
        )}
      </div>
      {showDiscount && <p className="muted small" style={{ marginBottom: 0 }}>Discounts above 20% of the subtotal need approval before the quotation can be sent.</p>}
    </div>
  )
}
