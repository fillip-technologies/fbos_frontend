import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import AccountsTab from '@/features/banking/components/AccountsTab.jsx'
import { bankingApi } from '@/features/banking/api.js'
import ReconcileTab from '@/features/banking/components/ReconcileTab.jsx'
import RulesTab from '@/features/banking/components/RulesTab.jsx'
import TransactionsTab from '@/features/banking/components/TransactionsTab.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import { invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'

const TABS = [
  { key: 'accounts', label: 'Accounts' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'reconcile', label: 'Reconcile' },
  { key: 'rules', label: 'Rules' },
]

function TransferDialog({ orgId, onClose }) {
  const moneyAcctsQ = useQuery(
    ['finance-money-accounts', orgId],
    ({ signal }) => ledgerApi.moneyAccounts(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const accounts = moneyAcctsQ.data?.data ?? []
  const [form, setForm] = useState({
    from_account_id: '',
    to_account_id: '',
    transfer_date: todayIso(),
    amount: '',
    reference: '',
    memo: '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setError(null)
    if (!form.from_account_id || !form.to_account_id) {
      setError(new Error('Choose both a source and destination account.'))
      return
    }
    if (form.from_account_id === form.to_account_id) {
      setError(new Error('Source and destination accounts must be different.'))
      return
    }
    setSaving(true)
    try {
      await bankingApi.createTransfer(orgId, {
        from_account_id: form.from_account_id,
        to_account_id: form.to_account_id,
        transfer_date: form.transfer_date,
        amount: form.amount,
        reference: form.reference.trim() || null,
        memo: form.memo.trim() || null,
      })
      invalidate('banking-accounts')
      invalidateBooks(orgId)
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog title="New transfer" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ErrorBanner error={error || moneyAcctsQ.error} />
        <label className="field">
          <span>From account</span>
          <select value={form.from_account_id} onChange={(e) => setForm((f) => ({ ...f, from_account_id: e.target.value }))} required>
            <option value="">Choose account…</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>To account</span>
          <select value={form.to_account_id} onChange={(e) => setForm((f) => ({ ...f, to_account_id: e.target.value }))} required>
            <option value="">Choose account…</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label className="field">
            <span>Date</span>
            <input type="date" value={form.transfer_date} onChange={(e) => setForm((f) => ({ ...f, transfer_date: e.target.value }))} required />
          </label>
          <label className="field">
            <span>Amount</span>
            <input type="number" step="0.01" min="0.01" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} required />
          </label>
        </div>
        <label className="field">
          <span>Reference</span>
          <input type="text" value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} placeholder="UTR / cheque / note" />
        </label>
        <label className="field">
          <span>Description</span>
          <input type="text" value={form.memo} onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))} placeholder="Transfer between accounts" />
        </label>
        <div className="row-actions" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn" disabled={saving}>{saving ? 'Saving…' : 'Save transfer'}</button>
        </div>
      </form>
    </Dialog>
  )
}

// The company's bank, cash, card and payment gateway accounts: import statements, explain each line and reconcile.
export default function Banking() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'accounts'
  const accountIdParam = params.get('account_id') || ''
  const [rulePrefill, setRulePrefill] = useState(null)

  const canWrite = hasAccess(user, ACCESS.writeBanking)
  const canReconcile = hasAccess(user, ACCESS.reconcileBanking)
  const showTransfer = canWrite && params.get('new') === 'transfer'

  function closeTransfer() {
    const next = new URLSearchParams(params)
    next.delete('new')
    setParams(next, { replace: true })
  }

  function goTab(nextTab, extra = {}) {
    const next = nextTab === 'accounts' ? {} : { tab: nextTab, ...extra }
    setParams(next, { replace: true })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Banking</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            The company’s bank, cash, card and Razorpay accounts: import statements, explain each line and reconcile to the bank.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <div className="segmented" role="tablist" style={{ marginBottom: 12 }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={tab === t.key ? 'active' : ''}
            onClick={() => goTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'accounts' && (
        <AccountsTab
          canWrite={canWrite}
          onViewTransactions={(id) => goTab('transactions', { account_id: id })}
          onReconcile={(id) => goTab('reconcile', { account_id: id })}
        />
      )}
      {tab === 'transactions' && (
        <TransactionsTab
          key={accountIdParam || 'all'}
          initialAccountId={accountIdParam}
          canWrite={canWrite}
          onMakeRule={(prefill) => {
            setRulePrefill(prefill)
            goTab('rules')
          }}
        />
      )}
      {tab === 'reconcile' && (
        <ReconcileTab
          key={accountIdParam || 'default'}
          initialAccountId={accountIdParam}
          canReconcile={canReconcile}
        />
      )}
      {tab === 'rules' && (
        <RulesTab
          canWrite={canWrite}
          prefill={rulePrefill}
          onPrefillConsumed={() => setRulePrefill(null)}
        />
      )}
      {showTransfer && <TransferDialog orgId={orgId} onClose={closeTransfer} />}
    </div>
  )
}
