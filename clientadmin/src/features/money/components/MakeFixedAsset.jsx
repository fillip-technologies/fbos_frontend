import { useState } from 'react'
import { fixedAssetsApi } from '@/features/money/accountingApi.js'
import AssetTermsFields from '@/features/money/components/AssetTermsFields.jsx'
import { assetTerms } from '@/features/money/filing.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'

// A bill line into the asset register: its cost and date come from the bill.
export default function MakeFixedAsset({ orgId, line, billDate, onClose, onDone }) {
  const [form, setForm] = useState({ name: line.description.slice(0, 200), method: 'slm', basis: 'life', life: '36', rate: '', salvage: '', usedOn: billDate })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await fixedAssetsApi.fromBillLine(orgId, { ...assetTerms(form), bill_line_id: line.id, put_to_use_on: form.usedOn })
      onDone()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title="Make fixed asset" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted small">The line’s cost moves to Fixed assets and is written down over time.</p>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="mfa-name">Name</label>
            <input id="mfa-name" value={form.name} onChange={set('name')} maxLength={200} required />
          </div>
          <div className="field">
            <label htmlFor="mfa-used">Put to use on</label>
            <input id="mfa-used" type="date" value={form.usedOn} min={billDate} max={todayIso()} onChange={set('usedOn')} required />
          </div>
        </div>
        <AssetTermsFields form={form} set={set} fields={getFieldErrors(error)} />
        <div className="row-actions"><button className="btn" disabled={busy} aria-busy={busy}>Add to the register</button></div>
      </form>
    </Dialog>
  )
}
