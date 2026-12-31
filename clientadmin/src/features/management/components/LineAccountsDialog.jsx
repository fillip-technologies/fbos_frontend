import { useState } from 'react'
import { budgetsApi } from '@/features/management/api.js'
import { pickableAccounts, toggleAccount } from '@/features/management/budgetLines.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// Choose the ledger accounts whose movements are a budget line's actual. Allowed in any state:
// it says where the actual comes from, not what was planned.
export default function LineAccountsDialog({ orgId, line, accounts, onClose, onSaved }) {
  const [chosen, setChosen] = useState(line.ledger_account_ids ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const options = pickableAccounts(accounts)

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await budgetsApi.updateLine(orgId, line.id, { ledger_account_ids: chosen })
      onSaved()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title={`Where "${line.category}" is spent`} onClose={onClose}>
      <form onSubmit={save}>
        <p className="muted small" style={{ marginTop: 0 }}>
          The line's Spent figure is what these accounts moved for this budget's project, unit or vertical (or the whole
          company) in its fiscal year. Pick expense accounts for a cost line, income accounts for a revenue line.
        </p>
        <ErrorBanner error={error} />
        <div style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--border, #ddd)', borderRadius: 'var(--r)', padding: 8 }}>
          {options.length === 0 ? (
            <p className="muted small">No income or expense accounts in the chart yet.</p>
          ) : options.map((a) => (
            <label key={a.id} className="checkbox-field" style={{ display: 'flex', gap: 8, padding: '2px 0' }}>
              <input type="checkbox" checked={chosen.includes(a.id)} onChange={() => setChosen((ids) => toggleAccount(ids, a.id))} />
              <span><span className="mono">{a.code}</span> {a.name} <span className="muted small">({a.account_type})</span></span>
            </label>
          ))}
        </div>
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy} aria-busy={busy}>{chosen.length ? 'Save' : 'Save with no accounts'}</button>
        </div>
      </form>
    </Dialog>
  )
}
