import { useState } from 'react'
import { vendorsApi } from '@/features/payables/api.js'
import { TDS_SECTIONS } from '@/features/payables/payables.js'
import '@/features/payables/payables.css'
import { getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

const toForm = (v) => ({
  code: v?.code ?? '',
  name: v?.name ?? '',
  vendor_type: v?.vendor_type ?? 'supplier',
  gstin: v?.gstin ?? '',
  state_code: v?.state_code ?? '',
  pan: v?.pan ?? '',
  has_pan: v?.has_pan ?? true,
  default_tds_section: v?.default_tds_section ?? '',
  deductee_type: v?.deductee_type ?? '',
  is_msme: Boolean(v?.is_msme),
  udyam_no: v?.udyam_no ?? '',
  payment_terms_days: v?.payment_terms_days ?? '',
  contact_name: v?.contact_name ?? '',
  email: v?.email ?? '',
  phone: v?.phone ?? '',
  address: v?.address ?? '',
  website: v?.website ?? '',
  account_holder_name: v?.account_holder_name ?? '',
  bank_name: v?.bank_name ?? '',
  account_number: '',
  remove_account_number: false,
  ifsc: v?.ifsc ?? '',
  notes: v?.notes ?? '',
  status: v?.status ?? 'active',
})

function toBody(form, { editing, hasSavedDigits }) {
  const body = {
    code: form.code.trim() || null,
    name: form.name.trim(),
    vendor_type: form.vendor_type.trim() || 'supplier',
    gstin: form.gstin.trim() || null,
    state_code: form.state_code.trim() || null,
    pan: form.pan.trim() || null,
    has_pan: Boolean(form.has_pan),
    default_tds_section: form.default_tds_section || null,
    deductee_type: form.deductee_type || null,
    is_msme: Boolean(form.is_msme),
    udyam_no: form.is_msme ? form.udyam_no.trim() || null : null,
    payment_terms_days: form.payment_terms_days === '' ? null : Number(form.payment_terms_days),
    contact_name: form.contact_name.trim() || null,
    email: form.email.trim() || null,
    phone: form.phone.trim() || null,
    address: form.address.trim() || null,
    website: form.website.trim() || null,
    account_holder_name: form.account_holder_name.trim() || null,
    bank_name: form.bank_name.trim() || null,
    ifsc: form.ifsc.trim() || null,
    notes: form.notes.trim() || null,
  }
  if (editing && hasSavedDigits && form.remove_account_number) {
    body.account_number = null
  } else if (form.account_number.trim() !== '') {
    body.account_number = form.account_number.trim()
  }
  return body
}

export default function VendorFormDialog({ orgId, vendor, onClose, onSaved }) {
  const editing = Boolean(vendor)
  const hasSavedDigits = editing && Boolean(vendor.has_account_number || vendor.account_last4)
  const [form, setForm] = useState(() => toForm(vendor))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fields = getFieldErrors(error)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const body = toBody(form, { editing, hasSavedDigits })
      if (editing) body.status = form.status
      const saved = editing
        ? await vendorsApi.update(orgId, vendor.id, body, vendor.version)
        : await vendorsApi.create(orgId, body)
      onSaved(saved)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={editing ? `Edit ${vendor.name}` : 'New vendor'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="v-name">Name</label>
            <input id="v-name" value={form.name} onChange={set('name')} required maxLength={255} />
            {fields.name && <div className="field-error">{fields.name}</div>}
          </div>
          <div className="field">
            <label htmlFor="v-code">Code</label>
            <input id="v-code" value={form.code} onChange={set('code')} placeholder="Auto (VND-0001)" maxLength={100} />
          </div>
          <div className="field">
            <label htmlFor="v-type">Type</label>
            <select id="v-type" value={form.vendor_type} onChange={set('vendor_type')}>
              <option value="supplier">Supplier</option>
              <option value="service_provider">Service provider</option>
              <option value="saas">SaaS / Cloud</option>
              <option value="oem">Hardware / OEM</option>
              <option value="telecom">Telecom</option>
              <option value="contractor">Contractor</option>
              <option value="maintenance">Maintenance</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="v-terms">Payment terms (days)</label>
            <input id="v-terms" type="number" min="0" max="365" value={form.payment_terms_days} onChange={set('payment_terms_days')} placeholder="Company default" />
          </div>
          <div className="field">
            <label htmlFor="v-gstin">GSTIN</label>
            <input id="v-gstin" value={form.gstin} onChange={set('gstin')} maxLength={20} placeholder="Optional" />
          </div>
          <div className="field">
            <label htmlFor="v-state">State code (2 digits)</label>
            <input id="v-state" value={form.state_code} onChange={set('state_code')} maxLength={2} placeholder="From GSTIN" />
          </div>
          <div className="field">
            <label htmlFor="v-pan">PAN</label>
            <input id="v-pan" value={form.pan} onChange={set('pan')} maxLength={20} disabled={!form.has_pan} />
          </div>
          <div className="field">
            <label className="pb-check-label pb-check-offset">
              <input type="checkbox" checked={form.has_pan} onChange={set('has_pan')} />
              Vendor has PAN (unchecked applies 20% TDS)
            </label>
          </div>
          <div className="field">
            <label htmlFor="v-tds">Default TDS section</label>
            <select id="v-tds" value={form.default_tds_section} onChange={set('default_tds_section')}>
              <option value="">None</option>
              {TDS_SECTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="v-deductee">Deductee type</label>
            <select id="v-deductee" value={form.deductee_type} onChange={set('deductee_type')}>
              <option value="">Default</option>
              <option value="company">Company</option>
              <option value="individual">Individual</option>
              <option value="huf">HUF</option>
              <option value="firm">Firm</option>
              <option value="llp">LLP</option>
              <option value="trust">Trust</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="field">
            <label className="pb-check-label pb-check-offset">
              <input type="checkbox" checked={form.is_msme} onChange={set('is_msme')} />
              MSME vendor (45-day payment warning)
            </label>
          </div>
          {form.is_msme && (
            <div className="field">
              <label htmlFor="v-udyam">Udyam number</label>
              <input id="v-udyam" value={form.udyam_no} onChange={set('udyam_no')} maxLength={40} />
            </div>
          )}
          <div className="field">
            <label htmlFor="v-contact">Contact name</label>
            <input id="v-contact" value={form.contact_name} onChange={set('contact_name')} />
          </div>
          <div className="field">
            <label htmlFor="v-email">Email</label>
            <input id="v-email" type="email" value={form.email} onChange={set('email')} />
          </div>
          <div className="field">
            <label htmlFor="v-phone">Phone</label>
            <input id="v-phone" value={form.phone} onChange={set('phone')} />
          </div>
          <div className="field">
            <label htmlFor="v-website">Website</label>
            <input id="v-website" value={form.website} onChange={set('website')} />
          </div>
          <div className="field">
            <label htmlFor="v-account-holder">Account holder name</label>
            <input id="v-account-holder" value={form.account_holder_name} onChange={set('account_holder_name')} maxLength={255} />
          </div>
          <div className="field">
            <label htmlFor="v-bank-name">Bank name</label>
            <input id="v-bank-name" value={form.bank_name} onChange={set('bank_name')} maxLength={255} />
          </div>
          <div className="field">
            <label htmlFor="v-account-number">Account number</label>
            <input
              id="v-account-number"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={30}
              disabled={hasSavedDigits && form.remove_account_number}
              value={form.account_number}
              onChange={set('account_number')}
              placeholder={
                hasSavedDigits
                  ? (vendor.account_last4 ? `•••• ${vendor.account_last4} (leave blank to keep)` : 'Leave blank to keep')
                  : '9 to 18 digits'
              }
            />
            {fields.account_number && <div className="field-error">{fields.account_number}</div>}
            {hasSavedDigits && !vendor.has_account_number && (
              <div className="muted small">Only the last 4 digits are saved. Enter the full number to replace them.</div>
            )}
            {hasSavedDigits && (
              <label className="pb-check-label">
                <input type="checkbox" checked={form.remove_account_number} onChange={set('remove_account_number')} />
                Remove saved account number
              </label>
            )}
          </div>
          <div className="field">
            <label htmlFor="v-ifsc">Bank IFSC</label>
            <input id="v-ifsc" value={form.ifsc} onChange={set('ifsc')} maxLength={20} />
            {fields.ifsc && <div className="field-error">{fields.ifsc}</div>}
          </div>
          {editing && (
            <div className="field">
              <label htmlFor="v-status">Status</label>
              <select id="v-status" value={form.status} onChange={set('status')}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}
          <div className="field pb-span-2">
            <label htmlFor="v-address">Address</label>
            <textarea id="v-address" rows={2} value={form.address} onChange={set('address')} />
          </div>
          <div className="field pb-span-2">
            <label htmlFor="v-notes">Notes</label>
            <textarea id="v-notes" rows={2} value={form.notes} onChange={set('notes')} />
          </div>
        </div>
        <div className="pb-dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>{editing ? 'Save vendor' : 'Add vendor'}</button>
        </div>
      </form>
    </Dialog>
  )
}
