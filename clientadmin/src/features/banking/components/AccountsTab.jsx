import { useState } from 'react'
import { bankingApi } from '@/features/banking/api.js'
import { MONEY_KIND_LABELS, isValidIfsc, isValidLast4 } from '@/features/banking/banking.js'
import StatementImport from '@/features/banking/components/StatementImport.jsx'
import { invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const EMPTY_FORM = {
  kind: 'bank',
  name: '',
  bank_name: '',
  account_number_last4: '',
  ifsc: '',
  holder_name: '',
  opened_on: '',
  notes: '',
}

export default function AccountsTab({ canWrite, onViewTransactions, onReconcile }) {
  const { orgId } = useActiveOrg()
  const accountsQuery = useQuery(
    ['banking-accounts', orgId],
    ({ signal }) => bankingApi.accounts(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )

  const [editing, setEditing] = useState(null) // null | 'new' | account object
  const [importingFor, setImportingFor] = useState(null) // account object | null
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const accounts = accountsQuery.data?.data ?? []

  function openNew() {
    setError(null)
    setForm(EMPTY_FORM)
    setEditing('new')
  }

  function openEdit(account) {
    setError(null)
    setForm({
      kind: account.kind,
      name: account.name || '',
      bank_name: account.bank_name || '',
      account_number_last4: account.account_number_last4 || '',
      ifsc: account.ifsc || '',
      holder_name: account.holder_name || '',
      opened_on: account.opened_on || '',
      notes: account.notes || '',
    })
    setEditing(account)
  }

  async function save(e) {
    e.preventDefault()
    setError(null)
    if (!form.name.trim()) {
      setError(new Error('Account name is required.'))
      return
    }
    if (!isValidLast4(form.account_number_last4)) {
      setError(new Error('Enter only the last 4 digits of the account number.'))
      return
    }
    if (!isValidIfsc(form.ifsc)) {
      setError(new Error('IFSC must be 11 characters (for example HDFC0001234).'))
      return
    }
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        bank_name: form.bank_name.trim() || null,
        account_number_last4: form.account_number_last4.trim() || null,
        ifsc: form.ifsc.trim() ? form.ifsc.trim().toUpperCase() : null,
        holder_name: form.holder_name.trim() || null,
        opened_on: form.opened_on || null,
        notes: form.notes.trim() || null,
      }
      if (editing === 'new') {
        await bankingApi.createAccount(orgId, { kind: form.kind, ...payload })
      } else {
        await bankingApi.updateAccount(orgId, editing.id, payload, editing.version)
      }
      invalidate(['banking-accounts', orgId])
      invalidateBooks(orgId)
      setEditing(null)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(account) {
    const next = !account.is_active
    const promptText = next
      ? `Turn ${account.name} back on?`
      : `Switch off ${account.name}? Only accounts with a zero balance and no unreviewed lines can be switched off.`
    if (!window.confirm(promptText)) return
    setError(null)
    try {
      await bankingApi.updateAccount(orgId, account.id, { is_active: next }, account.version)
      invalidate(['banking-accounts', orgId])
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    }
  }

  if (accountsQuery.loading && !accountsQuery.data) return <PanelSkeleton />
  if (accountsQuery.error && !accountsQuery.data) {
    return <ErrorBanner error={accountsQuery.error} onRetry={accountsQuery.reload} />
  }

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 12 }}>
        <p className="muted small" style={{ margin: 0 }}>
          {accounts.length} money account{accounts.length === 1 ? '' : 's'}
        </p>
        {canWrite && !editing && (
          <button type="button" className="btn" onClick={openNew}>+ Add account</button>
        )}
      </div>

      <ErrorBanner error={error || accountsQuery.error} onRetry={accountsQuery.error ? accountsQuery.reload : undefined} />

      {importingFor && (
        <div style={{ marginBottom: 16 }}>
          <StatementImport
            account={importingFor}
            onImported={() => {
              accountsQuery.reload()
              invalidate(['banking-transactions', orgId])
            }}
            onCancel={() => setImportingFor(null)}
          />
        </div>
      )}

      {editing && (
        <form className="panel" onSubmit={save} style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>{editing === 'new' ? 'Add money account' : `Edit ${editing.name}`}</h3>
          <div className="details-grid" style={{ gap: 12 }}>
            {editing === 'new' && (
              <div className="field">
                <label htmlFor="ma-kind">Account kind</label>
                <select id="ma-kind" value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}>
                  <option value="bank">Bank account</option>
                  <option value="cash">Cash</option>
                  <option value="card">Credit card</option>
                  <option value="gateway">Payment gateway (e.g. Razorpay)</option>
                </select>
              </div>
            )}
            <div className="field">
              <label htmlFor="ma-name">Name *</label>
              <input id="ma-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="HDFC Current Account" />
            </div>
            <div className="field">
              <label htmlFor="ma-bank">Bank / provider</label>
              <input id="ma-bank" value={form.bank_name} onChange={(e) => setForm((f) => ({ ...f, bank_name: e.target.value }))}
                placeholder="HDFC Bank" />
            </div>
            <div className="field">
              <label htmlFor="ma-last4">Last 4 digits only</label>
              <input id="ma-last4" maxLength={4} value={form.account_number_last4}
                onChange={(e) => setForm((f) => ({ ...f, account_number_last4: e.target.value }))} placeholder="4321" />
            </div>
            <div className="field">
              <label htmlFor="ma-ifsc">IFSC</label>
              <input id="ma-ifsc" maxLength={11} value={form.ifsc}
                onChange={(e) => setForm((f) => ({ ...f, ifsc: e.target.value }))} placeholder="HDFC0001234" />
            </div>
            <div className="field">
              <label htmlFor="ma-holder">Account holder</label>
              <input id="ma-holder" value={form.holder_name} onChange={(e) => setForm((f) => ({ ...f, holder_name: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="ma-opened">Opened on</label>
              <input id="ma-opened" type="date" value={form.opened_on} onChange={(e) => setForm((f) => ({ ...f, opened_on: e.target.value }))} />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="ma-notes">Notes</label>
              <input id="ma-notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
              {saving ? 'Saving…' : 'Save account'}
            </button>
            <button type="button" className="btn secondary" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
          </div>
        </form>
      )}

      {accounts.length === 0 ? (
        <div className="panel muted">No money accounts yet. Add a bank, cash, card or Razorpay account to begin.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 14 }}>
          {accounts.map((account) => (
            <div key={account.id} className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row-between">
                <div>
                  <div style={{ fontWeight: 650, fontSize: 15 }}>
                    {account.name}{' '}
                    {!account.is_active && <StatusBadge status="closed" label="Switched off" />}
                  </div>
                  <div className="muted small">
                    <span className="mono">{account.code}</span> · {MONEY_KIND_LABELS[account.kind] || account.kind}
                    {account.bank_name ? ` · ${account.bank_name}` : ''}
                    {account.account_number_last4 ? ` · •••• ${account.account_number_last4}` : ''}
                  </div>
                </div>
                {account.unreviewed_count > 0 && (
                  <StatusBadge status="pending" label={`${account.unreviewed_count} to review`} />
                )}
              </div>

              <div className="details-grid" style={{ gap: 8 }}>
                <div>
                  <div className="detail-label">Balance in books</div>
                  <div className="detail-value mono"><strong>{money(account.books_balance)}</strong></div>
                </div>
                <div>
                  <div className="detail-label">Last statement</div>
                  <div className="detail-value small">
                    {account.last_statement_balance != null ? (
                      <>
                        <span className="mono">{money(account.last_statement_balance)}</span>
                        {account.last_statement_date && <div className="muted">{formatDate(account.last_statement_date)}</div>}
                      </>
                    ) : <span className="muted">None imported</span>}
                  </div>
                </div>
                <div>
                  <div className="detail-label">Last reconciled</div>
                  <div className="detail-value small">
                    {account.last_reconciled_date ? (
                      <>
                        {formatDate(account.last_reconciled_date)}
                        <div className="muted mono">{money(account.last_reconciled_balance)}</div>
                      </>
                    ) : <span className="muted">Not reconciled yet</span>}
                  </div>
                </div>
              </div>

              <div className="row-actions" style={{ marginTop: 'auto', flexWrap: 'wrap', gap: 6 }}>
                <button type="button" className="btn secondary small-btn" onClick={() => onViewTransactions(account.id)}>
                  Transactions
                </button>
                {canWrite && account.is_active && (
                  <button type="button" className="btn small-btn" onClick={() => setImportingFor(account)}>
                    Import statement
                  </button>
                )}
                <button type="button" className="btn secondary small-btn" onClick={() => onReconcile(account.id)}>
                  Reconcile
                </button>
                {canWrite && (
                  <button type="button" className="link-btn small" onClick={() => openEdit(account)}>
                    Edit
                  </button>
                )}
                {canWrite && !account.is_system && (
                  <button type="button" className="link-btn small" onClick={() => toggleActive(account)}>
                    {account.is_active ? 'Switch off' : 'Turn on'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
