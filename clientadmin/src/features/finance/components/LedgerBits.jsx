import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import { invalidate, useLookup } from '@/shared/api/useQuery.js'

// After anything that posts to the books (expenses, investments, income, manual entries): refresh its screens.
export function invalidateBooks(orgId) {
  for (const key of ['finance-ledger-accounts', 'finance-money-accounts', 'finance-journal', 'finance-journal-entry', 'finance-trial-balance', 'finance-opening', 'finance-account-ledger', 'finance-periods']) {
    invalidate([key, orgId])
  }
}

// The bank, cash and card accounts money is paid from or received into (shared cache key).
export function useMoneyAccounts(orgId) {
  return useLookup(['finance-money-accounts', orgId], ({ signal }) => ledgerApi.moneyAccounts(orgId, { signal }), { enabled: Boolean(orgId) })
}

// "Paid from" / "Received in": a bank or cash account; empty means the company's default one.
export function MoneyAccountSelect({ orgId, id, label, value, onChange, error }) {
  const accounts = useMoneyAccounts(orgId)
  const rows = accounts.data?.data ?? []
  if (!accounts.data && !value) return null // not loaded, or no access: the default account is used
  const fallback = rows.find((a) => a.id === accounts.data?.default_account_id)
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value ?? ''} onChange={onChange}>
        <option value="">{fallback ? `Default: ${fallback.name}` : 'The default account'}</option>
        {rows.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
      </select>
      {error && <div className="field-error">{error}</div>}
    </div>
  )
}

// The journal entries a record posted, linked to the books for people who may read them.
export function LedgerEntriesLink({ entries }) {
  const { user } = useAuth()
  const list = entries ?? []
  if (list.length === 0) return <span className="muted">Not in the accounts yet</span>
  const canOpen = hasAccess(user, ACCESS.books)
  return (
    <span>
      {list.map((e, i) => (
        <span key={e.id}>
          {i > 0 && ', '}
          {canOpen ? <Link to={`/books/entries/${e.id}`}>{e.entry_no}</Link> : e.entry_no}
        </span>
      ))}
    </span>
  )
}
